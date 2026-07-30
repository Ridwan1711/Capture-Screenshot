/**
 * Client-side video helpers for the trim editor.
 *
 * SOT §4.5 pins recording to WebM processed entirely in the browser, and
 * ADR-0004 rules out a server, so trimming has to happen here. ADR-0007
 * explains why that is done by re-encoding in real time rather than by
 * rewriting the container.
 */

/**
 * MediaRecorder writes WebM files with no duration in the header, so
 * `video.duration` comes back `Infinity` and seeking silently fails.
 *
 * The fix is the well-known one: seek far past the end, which forces Chrome to
 * scan the file and work out the real duration, then seek back.
 */
export interface DurationInfo {
  seconds: number;
  /**
   * False when the browser could not work out a real duration for the file.
   * Such a recording cannot be seeked or trimmed — it can only be saved whole —
   * so the UI has to know the difference rather than failing at `play()`.
   */
  seekable: boolean;
}

export async function resolveDuration(
  video: HTMLVideoElement,
  fallbackMs: number,
): Promise<DurationInfo> {
  const known = video.duration;
  if (Number.isFinite(known) && known > 0) return { seconds: known, seekable: true };

  const measured = await new Promise<number>((resolve) => {
    const settle = () => {
      video.removeEventListener('timeupdate', onTimeUpdate);
      clearTimeout(timer);
      resolve(video.duration);
    };
    const onTimeUpdate = () => settle();
    video.addEventListener('timeupdate', onTimeUpdate);

    // If the scan never reports back, fall back to the recorder's own wall-clock
    // measurement rather than hanging the editor.
    const timer = setTimeout(settle, 4_000);

    video.currentTime = 1e101;
  });

  // A file the browser refuses to measure is also one it refuses to seek, so
  // the recorder's own wall-clock figure is only good enough to *display*.
  if (!Number.isFinite(measured) || measured <= 0) {
    return { seconds: fallbackMs / 1000, seekable: false };
  }

  // The scan left the element parked at the end of the media. Put it back at
  // the start and *wait* for that seek to land: leaving it in flight means a
  // later `play()` starts against a stale position and the browser aborts it
  // with "play() request was interrupted by end of playback".
  await seekTo(video, 0);

  return { seconds: measured, seekable: true };
}

const MIME_CANDIDATES = [
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
];

export function pickExportMimeType(preferred: string): string {
  if (MediaRecorder.isTypeSupported(preferred)) return preferred;
  const supported = MIME_CANDIDATES.find((type) => MediaRecorder.isTypeSupported(type));
  if (!supported) throw new Error('This browser cannot export WebM video.');
  return supported;
}

function once(target: EventTarget, event: string): Promise<void> {
  return new Promise((resolve) => target.addEventListener(event, () => resolve(), { once: true }));
}

const delay = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Seeks and waits for it to land.
 *
 * Assigning `currentTime` does not start the seek synchronously, so testing
 * `video.seeking` on the next line is a coin flip. Getting this wrong is not
 * subtle: exporting a second time would call `play()` while the element was
 * still parked at the end of the previous run, and the browser rejects that
 * with "play() request was interrupted by end of playback".
 *
 * The listener is therefore attached *before* the assignment, and raced against
 * a timeout so a media element that never reports back cannot hang the export.
 */
async function seekTo(video: HTMLVideoElement, seconds: number): Promise<void> {
  if (!video.ended && Math.abs(video.currentTime - seconds) < 0.01) return;
  const seeked = once(video, 'seeked');
  video.currentTime = seconds;
  await Promise.race([seeked, delay(3_000)]);
}

/**
 * `captureStream` is implemented in Chrome but still missing from the DOM
 * typings, so it is reached through a narrow local declaration rather than a
 * blanket `any`.
 */
interface CapturableMedia {
  captureStream?: () => MediaStream;
}

function captureStreamOf(video: HTMLVideoElement): MediaStream {
  const capture = (video as HTMLVideoElement & CapturableMedia).captureStream;
  if (typeof capture !== 'function') {
    throw new Error('This browser cannot re-encode video in the page.');
  }
  return capture.call(video);
}

/**
 * Wires the video element's audio into an AudioContext once, and hands back a
 * recordable audio track plus a monitor switch.
 *
 * Creating a `MediaElementAudioSourceNode` permanently reroutes the element's
 * audio away from the speakers, so monitoring has to be re-established through
 * a gain node — which conveniently is also how playback is muted during an
 * export without muting what gets recorded.
 */
export interface AudioBridge {
  track: MediaStreamTrack | null;
  setMonitoring: (on: boolean) => void;
  close: () => void;
}

export function createAudioBridge(video: HTMLVideoElement): AudioBridge {
  const context = new AudioContext();
  const source = context.createMediaElementSource(video);
  const destination = context.createMediaStreamDestination();
  const monitor = context.createGain();

  source.connect(destination);
  source.connect(monitor);
  monitor.connect(context.destination);

  return {
    track: destination.stream.getAudioTracks()[0] ?? null,
    setMonitoring: (on) => {
      monitor.gain.value = on ? 1 : 0;
    },
    close: () => void context.close().catch(() => undefined),
  };
}

export interface TrimOptions {
  video: HTMLVideoElement;
  startSeconds: number;
  endSeconds: number;
  mimeType: string;
  audioTrack: MediaStreamTrack | null;
  onProgress: (fraction: number) => void;
  signal: AbortSignal;
}

/**
 * Exports `[startSeconds, endSeconds)` by playing that stretch and recording
 * the element's own output. It therefore takes about as long as the clip lasts
 * — the UI says so up front, and offers an instant lossless "save the whole
 * recording" alongside it.
 */
export async function exportTrimmed({
  video,
  startSeconds,
  endSeconds,
  mimeType,
  audioTrack,
  onProgress,
  signal,
}: TrimOptions): Promise<Blob> {
  const span = Math.max(0.05, endSeconds - startSeconds);

  video.pause();
  await seekTo(video, startSeconds);

  const captured = captureStreamOf(video);
  const videoTracks = captured.getVideoTracks();
  if (videoTracks.length === 0) throw new Error('The recording has no video track to export.');

  const stream = new MediaStream([...videoTracks, ...(audioTrack ? [audioTrack] : [])]);
  const recorder = new MediaRecorder(stream, { mimeType });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (event) => {
    if (event.data.size > 0) chunks.push(event.data);
  };

  const finished = new Promise<void>((resolve, reject) => {
    recorder.onstop = () => resolve();
    recorder.onerror = () => reject(new Error('The exporter stopped unexpectedly.'));
  });

  let frame = 0;
  const stop = (): void => {
    cancelAnimationFrame(frame);
    video.pause();
    if (recorder.state !== 'inactive') recorder.stop();
  };

  const onAbort = (): void => stop();
  signal.addEventListener('abort', onAbort, { once: true });

  recorder.start(500);
  await video.play();

  // Polling on a frame loop rather than `timeupdate`, which only fires ~4x a
  // second and would overshoot the end point noticeably on short clips.
  const watch = (): void => {
    if (signal.aborted) return;
    onProgress(Math.min(1, (video.currentTime - startSeconds) / span));
    if (video.currentTime >= endSeconds || video.ended) {
      stop();
      return;
    }
    frame = requestAnimationFrame(watch);
  };
  frame = requestAnimationFrame(watch);

  try {
    await finished;
  } finally {
    signal.removeEventListener('abort', onAbort);
    cancelAnimationFrame(frame);
    for (const track of videoTracks) track.stop();
  }

  if (signal.aborted) throw new Error('Export cancelled');
  onProgress(1);
  return new Blob(chunks, { type: mimeType });
}
