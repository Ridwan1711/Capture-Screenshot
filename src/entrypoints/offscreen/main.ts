import { browser } from 'wxt/browser';
import { getDraft, newDraftId, putDraft } from '@/lib/drafts';
import {
  ERR_CANCELLED,
  onMessage,
  sendMessage,
  type OffscreenStartRequest,
} from '@/lib/messaging';
import type { RecordingSource, Result, VideoDraft } from '@/lib/types';
import { err, errorMessage, ok } from '@/lib/types';

/**
 * The recorder.
 *
 * A Manifest V3 service worker cannot hold a `MediaRecorder` (it can be torn
 * down mid-recording) and has no `URL.createObjectURL`. This hidden document
 * owns both, and the service worker drives it by message (ADR-0003 §2).
 *
 * Everything here is client-side and stays on disk: WebM out, no upload, no
 * transcode server (SOT §4.5, ADR-0004).
 */

/** Best available WebM profile. VP9 is smaller; VP8 is the safety net. */
const MIME_CANDIDATES = [
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm',
];

function pickMimeType(): string {
  const supported = MIME_CANDIDATES.find((type) => MediaRecorder.isTypeSupported(type));
  if (!supported) throw new Error('This browser cannot record WebM video.');
  return supported;
}

/** Roughly 0.1 bits per pixel per frame at 30fps, floored so small screens stay sharp. */
function videoBitrateFor(track: MediaStreamTrack): number {
  const { width = 1280, height = 720 } = track.getSettings();
  const pixels = width * height;
  if (pixels >= 1920 * 1080) return 8_000_000;
  if (pixels >= 1280 * 720) return 5_000_000;
  return 2_500_000;
}

/**
 * Builds the Chrome-specific constraints that turn a stream id from
 * `tabCapture` or `desktopCapture` into a real MediaStream. The `mandatory`
 * block is non-standard, hence the cast.
 */
function streamConstraints(
  source: RecordingSource,
  streamId: string,
  withAudio: boolean,
): MediaStreamConstraints {
  const chromeMediaSource = source === 'tab' ? 'tab' : 'desktop';
  const mandatory = { chromeMediaSource, chromeMediaSourceId: streamId };
  return {
    audio: withAudio ? { mandatory } : false,
    video: { mandatory },
  } as unknown as MediaStreamConstraints;
}

interface Session {
  recorder: MediaRecorder;
  chunks: Blob[];
  mimeType: string;
  streams: MediaStream[];
  audioContext: AudioContext | null;
  source: RecordingSource;
  sourceUrl: string;
  sourceTitle: string;
  hasAudio: boolean;
  /** Wall-clock bookkeeping — WebM containers from MediaRecorder lie about duration. */
  startedAt: number;
  pausedTotalMs: number;
  pausedAt: number | null;
  finished: boolean;
}

let session: Session | null = null;

function elapsed(active: Session): number {
  const pausedNow = active.pausedAt == null ? 0 : Date.now() - active.pausedAt;
  return Math.max(0, Date.now() - active.startedAt - active.pausedTotalMs - pausedNow);
}

function teardown(active: Session): void {
  for (const stream of active.streams) {
    for (const track of stream.getTracks()) track.stop();
  }
  void active.audioContext?.close().catch(() => undefined);
}

/**
 * Mixes captured audio and microphone into one track.
 *
 * Tab audio is also routed to the speakers: `tabCapture` redirects the tab's
 * output into the stream, so without this the user goes deaf mid-recording.
 * Desktop audio is *not* replayed — that is a loopback and would feed back.
 */
function buildAudio(
  captureStream: MediaStream,
  micStream: MediaStream | null,
  source: RecordingSource,
): { tracks: MediaStreamTrack[]; audioContext: AudioContext | null } {
  const captureAudio = captureStream.getAudioTracks();
  const micAudio = micStream?.getAudioTracks() ?? [];

  if (captureAudio.length === 0 && micAudio.length === 0) {
    return { tracks: [], audioContext: null };
  }

  const audioContext = new AudioContext();
  const destination = audioContext.createMediaStreamDestination();

  if (captureAudio.length > 0) {
    const node = audioContext.createMediaStreamSource(new MediaStream(captureAudio));
    node.connect(destination);
    if (source === 'tab') node.connect(audioContext.destination);
  }

  if (micAudio.length > 0) {
    // Never connected to `audioContext.destination`: playing the microphone
    // back through the speakers is an echo loop.
    audioContext
      .createMediaStreamSource(new MediaStream(micAudio))
      .connect(destination);
  }

  return { tracks: destination.stream.getAudioTracks(), audioContext };
}

/**
 * Prompts for a screen, window or tab and returns the chosen stream.
 *
 * This runs here rather than in the service worker on purpose. The worker
 * cannot broker it: `desktopCapture.chooseDesktopMedia` refuses a service
 * worker caller without a `targetTab` ("A target tab is required when called
 * from a service worker context"), and passing one binds the stream to that
 * tab's origin, which is precisely the origin this document does not have.
 *
 * `getDisplayMedia` sidesteps the whole hand-off — and unlike the mandatory
 * desktop-audio constraint, asking it for audio a source cannot provide simply
 * yields a stream with no audio track instead of rejecting.
 */
async function promptForDisplayMedia(withAudio: boolean): Promise<MediaStream> {
  try {
    return await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: { ideal: 30 } },
      audio: withAudio,
    });
  } catch (cause) {
    // Dismissing the picker lands here too; the caller treats that as a no-op
    // rather than an error worth showing.
    if (cause instanceof DOMException && cause.name === 'NotAllowedError') {
      throw new Error(ERR_CANCELLED);
    }
    throw cause;
  }
}

/**
 * Opens the capture stream, retrying without audio if the source cannot
 * provide any.
 *
 * Tab audio is conditional in a way that is invisible beforehand, and a
 * mandatory audio constraint against a source that has none makes
 * `getUserMedia` reject outright instead of returning a video-only stream.
 */
async function openCaptureStream(request: OffscreenStartRequest): Promise<MediaStream> {
  const { streamId } = request;
  if (streamId === null) return promptForDisplayMedia(request.systemAudio);

  const open = (withAudio: boolean) =>
    navigator.mediaDevices.getUserMedia(
      streamConstraints(request.source, streamId, withAudio),
    );

  if (request.systemAudio) {
    try {
      return await open(true);
    } catch {
      // The source has no audio to give. Video alone beats failing outright.
    }
  }
  return open(false);
}

async function requestMicrophone(): Promise<MediaStream | null> {
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true },
    });
  } catch {
    // Permission not granted yet. The recording is more valuable than the
    // microphone, so carry on silently rather than aborting.
    return null;
  }
}

async function finalize(active: Session): Promise<void> {
  if (active.finished) return;
  active.finished = true;

  const durationMs = elapsed(active);
  teardown(active);
  session = null;

  try {
    const blob = new Blob(active.chunks, { type: active.mimeType });
    if (blob.size === 0) throw new Error('The recording came out empty.');

    const draft: VideoDraft = {
      id: newDraftId(),
      kind: 'video',
      createdAt: Date.now(),
      sourceUrl: active.sourceUrl,
      sourceTitle: active.sourceTitle,
      blob,
      mimeType: active.mimeType,
      durationMs,
      source: active.source,
      hasAudio: active.hasAudio,
    };

    await putDraft(draft);
    await sendMessage('recording:finished', { draftId: draft.id });
  } catch (cause) {
    await sendMessage('recording:failed', { error: errorMessage(cause) });
  }
}

async function start(request: OffscreenStartRequest): Promise<Result<null>> {
  if (session) return err('A recording is already running.');

  let captureStream: MediaStream | null = null;
  let micStream: MediaStream | null = null;

  try {
    captureStream = await openCaptureStream(request);

    if (request.mic) micStream = await requestMicrophone();

    const { tracks: audioTracks, audioContext } = buildAudio(
      captureStream,
      micStream,
      request.source,
    );

    const videoTracks = captureStream.getVideoTracks();
    const videoTrack = videoTracks[0];
    if (!videoTrack) throw new Error('The selected source provided no video.');

    const stream = new MediaStream([...videoTracks, ...audioTracks]);
    const mimeType = pickMimeType();
    const recorder = new MediaRecorder(stream, {
      mimeType,
      videoBitsPerSecond: videoBitrateFor(videoTrack),
      audioBitsPerSecond: 128_000,
    });

    const active: Session = {
      recorder,
      chunks: [],
      mimeType,
      streams: [captureStream, ...(micStream ? [micStream] : [])],
      audioContext,
      source: request.source,
      sourceUrl: request.sourceUrl,
      sourceTitle: request.sourceTitle,
      hasAudio: audioTracks.length > 0,
      startedAt: Date.now(),
      pausedTotalMs: 0,
      pausedAt: null,
      finished: false,
    };

    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) active.chunks.push(event.data);
    };
    recorder.onstop = () => void finalize(active);
    recorder.onerror = () => {
      void sendMessage('recording:failed', { error: 'The recorder stopped unexpectedly.' });
      teardown(active);
      session = null;
    };

    // Chrome's own "Stop sharing" button ends the track rather than telling us.
    videoTrack.addEventListener('ended', () => {
      void sendMessage('recording:ended-externally', null);
      if (active.recorder.state !== 'inactive') active.recorder.stop();
    });

    // A one-second timeslice keeps chunks flowing, so a crash loses at most a
    // second rather than the whole recording.
    recorder.start(1_000);
    session = active;
    return ok(null);
  } catch (cause) {
    for (const stream of [captureStream, micStream]) {
      stream?.getTracks().forEach((track) => track.stop());
    }
    return err(errorMessage(cause));
  }
}

// ── Downloads ───────────────────────────────────────────────────────────────

/**
 * Blob URLs die with this document, so it must stay alive until Chrome has
 * finished reading the file. Downloads in flight are counted here and the
 * document only closes itself once they are done.
 */
let pendingDownloads = 0;
let idleTimer: number | undefined;

function scheduleIdleClose(): void {
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    if (!session && pendingDownloads === 0) window.close();
  }, 15_000) as unknown as number;
}

async function download(draftId: string, filename: string): Promise<Result<null>> {
  const draft = await getDraft(draftId);
  if (!draft) return err('That capture is no longer available.');

  const url = URL.createObjectURL(draft.blob);
  pendingDownloads += 1;

  const release = (): void => {
    URL.revokeObjectURL(url);
    pendingDownloads = Math.max(0, pendingDownloads - 1);
    scheduleIdleClose();
  };

  try {
    const downloadId = await browser.downloads.download({ url, filename, saveAs: false });

    const onChanged = (delta: chrome.downloads.DownloadDelta): void => {
      if (delta.id !== downloadId || !delta.state) return;
      if (delta.state.current === 'in_progress') return;
      browser.downloads.onChanged.removeListener(onChanged);
      release();
    };
    browser.downloads.onChanged.addListener(onChanged);

    // Belt and braces: if the download never reports a terminal state, do not
    // leak the object URL forever.
    setTimeout(() => {
      browser.downloads.onChanged.removeListener(onChanged);
      release();
    }, 120_000);

    return ok(null);
  } catch (cause) {
    release();
    return err(errorMessage(cause));
  }
}

// ── Wiring ──────────────────────────────────────────────────────────────────

onMessage('offscreen:start', (request) => start(request));

onMessage('offscreen:stop', () => {
  if (!session) return err<null>('Nothing is being recorded.');
  // `finalize` runs from the recorder's `onstop`, once the last chunk lands.
  if (session.recorder.state !== 'inactive') session.recorder.stop();
  return ok(null);
});

onMessage('offscreen:pause', () => {
  if (!session || session.recorder.state !== 'recording') return err<null>('Not recording.');
  session.recorder.pause();
  session.pausedAt = Date.now();
  return ok(null);
});

onMessage('offscreen:resume', () => {
  if (!session || session.recorder.state !== 'paused') return err<null>('Not paused.');
  session.recorder.resume();
  session.pausedTotalMs += session.pausedAt ? Date.now() - session.pausedAt : 0;
  session.pausedAt = null;
  return ok(null);
});

onMessage('offscreen:download', ({ draftId, filename }) => download(draftId, filename));

scheduleIdleClose();
