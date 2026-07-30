import { browser } from 'wxt/browser';
import { isRestrictedUrl, runCapture } from '@/lib/capture';
import { DRAFT_TTL_MS, pruneDrafts } from '@/lib/drafts';
import { buildFilename } from '@/lib/format';
import { EXTENSION, MIME, blobToBitmap, blobToDataUrl, bitmapToCanvas, encodeCanvas } from '@/lib/image';
import { broadcast, onMessage, sendMessage } from '@/lib/messaging';
import { clearRecordingState, getRecordingState, setRecordingState } from '@/lib/recording-state';
import { getSettings, type Settings } from '@/lib/settings';
import type { CaptureMode, ImageDraft, Result, StartRecordingOptions } from '@/lib/types';
import { err, errorMessage, ok } from '@/lib/types';

/**
 * The coordinator. Everything that needs a privileged extension API happens
 * here, because the service worker is the only context that has them.
 *
 * It deliberately holds no long-lived state: MV3 can tear this worker down at
 * any moment, so recording progress lives in `storage.session` and media lives
 * in the offscreen document (ADR-0003 §1).
 */

/** Error codes the UI maps to localised copy; anything else is shown verbatim. */
export const ERR_RESTRICTED = 'ERR_RESTRICTED';
export const ERR_NO_TAB = 'ERR_NO_TAB';
export const ERR_BUSY = 'ERR_BUSY';

const OFFSCREEN_PATH = 'offscreen.html';

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

// ── Badge ───────────────────────────────────────────────────────────────────

async function setBadge(text: string, color: string): Promise<void> {
  await browser.action.setBadgeText({ text });
  await browser.action.setBadgeBackgroundColor({ color });
}

const clearBadge = (): Promise<void> => browser.action.setBadgeText({ text: '' });

/** Reflects the persisted recording state on the toolbar icon. */
async function syncBadge(): Promise<void> {
  const state = await getRecordingState();
  if (state.status === 'recording') return setBadge('REC', '#e11d48');
  if (state.status === 'paused') return setBadge('❚❚', '#f59e0b');
  if (state.status === 'processing' || state.status === 'starting') {
    return setBadge('···', '#4f46e5');
  }
  return clearBadge();
}

async function publishState(): Promise<void> {
  await syncBadge();
  await broadcast('recording:changed', await getRecordingState());
}

// ── Tabs ────────────────────────────────────────────────────────────────────

async function activeTab(): Promise<chrome.tabs.Tab | undefined> {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  return tab;
}

/**
 * WXT types `getURL` against the pages it actually built, so the path is typed
 * as a template literal rather than a bare string.
 */
type ExtensionPage = `/editor.html${string}` | `/studio.html${string}`;

async function openPage(path: ExtensionPage): Promise<void> {
  await browser.tabs.create({ url: browser.runtime.getURL(path) });
}

// ── Offscreen document ──────────────────────────────────────────────────────

/**
 * Guards against two concurrent callers both trying to create the document —
 * `createDocument` throws if one already exists.
 */
let offscreenPending: Promise<void> | null = null;

async function offscreenExists(): Promise<boolean> {
  const contexts = await browser.runtime.getContexts({
    contextTypes: ['OFFSCREEN_DOCUMENT' as chrome.runtime.ContextType],
  });
  return contexts.length > 0;
}

async function ensureOffscreen(): Promise<void> {
  if (await offscreenExists()) return;
  offscreenPending ??= browser.offscreen
    .createDocument({
      url: OFFSCREEN_PATH,
      reasons: [
        'USER_MEDIA' as chrome.offscreen.Reason,
        'DISPLAY_MEDIA' as chrome.offscreen.Reason,
        'BLOBS' as chrome.offscreen.Reason,
      ],
      justification:
        'Runs MediaRecorder for screen recording and creates blob URLs for saving files, neither of which a service worker can do.',
    })
    .finally(() => {
      offscreenPending = null;
    });
  await offscreenPending;
}

async function closeOffscreen(): Promise<void> {
  if (!(await offscreenExists())) return;
  await browser.offscreen.closeDocument().catch(() => undefined);
}

// ── Screenshot capture ──────────────────────────────────────────────────────

/** Re-encodes to PNG, which is the only image type clipboards reliably accept. */
async function toPngBlob(blob: Blob): Promise<Blob> {
  if (blob.type === MIME.png) return blob;
  const bitmap = await blobToBitmap(blob);
  try {
    return await encodeCanvas(bitmapToCanvas(bitmap), 'png', 1);
  } finally {
    bitmap.close();
  }
}

/**
 * Runs in the captured page. Must be fully self-contained — it is serialised
 * and injected, so it cannot close over anything from this module.
 */
async function writeImageToClipboard(dataUrl: string): Promise<boolean> {
  try {
    // `navigator.clipboard` refuses to write unless the document has focus, and
    // focus takes a moment to come back after the popup closes.
    const deadline = Date.now() + 2_000;
    while (!document.hasFocus() && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    if (!document.hasFocus()) return false;

    const blob = await (await fetch(dataUrl)).blob();
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    return true;
  } catch {
    return false;
  }
}

async function copyDraftInTab(tabId: number, draft: ImageDraft): Promise<boolean> {
  try {
    const dataUrl = await blobToDataUrl(await toPngBlob(draft.blob));
    const [injection] = await browser.scripting.executeScript({
      target: { tabId },
      func: writeImageToClipboard,
      args: [dataUrl],
    });
    return injection?.result === true;
  } catch {
    return false;
  }
}

async function downloadDraft(draftId: string, filename: string): Promise<Result<null>> {
  await ensureOffscreen();
  return sendMessage('offscreen:download', { draftId, filename });
}

/** Sends a finished screenshot wherever the user's settings point (SOT §3.4). */
async function deliverCapture(
  draft: ImageDraft,
  settings: Settings,
  tabId: number,
): Promise<void> {
  const editorPath: ExtensionPage = `/editor.html?draft=${draft.id}`;

  if (settings.captureDestination === 'download') {
    const filename = buildFilename({
      prefix: settings.filenamePrefix,
      title: draft.sourceTitle,
      url: draft.sourceUrl,
      extension: EXTENSION[settings.imageFormat],
    });
    const saved = await downloadDraft(draft.id, filename);
    if (!saved.ok) await openPage(editorPath);
    return;
  }

  if (settings.captureDestination === 'clipboard') {
    // Falls back to the editor, where copying is a single click and always
    // works, rather than silently losing the capture.
    if (!(await copyDraftInTab(tabId, draft))) await openPage(editorPath);
    return;
  }

  await openPage(editorPath);
}

async function performCapture(
  mode: CaptureMode,
  providedTab?: chrome.tabs.Tab,
): Promise<Result<{ draftId: string | null }>> {
  const tab = providedTab ?? (await activeTab());
  if (!tab?.id || tab.windowId === undefined) return err(ERR_NO_TAB);
  if (isRestrictedUrl(tab.url)) return err(ERR_RESTRICTED);

  const settings = await getSettings();
  await setBadge('···', '#4f46e5');

  try {
    const result = await runCapture(
      {
        tabId: tab.id,
        windowId: tab.windowId,
        url: tab.url ?? '',
        title: tab.title ?? '',
      },
      mode,
      settings,
      (done) => void setBadge(String(done), '#4f46e5'),
    );

    if (!result.ok) return err(result.error);
    if (!result.value) return ok({ draftId: null }); // selection cancelled

    await deliverCapture(result.value.draft, settings, tab.id);
    return ok({ draftId: result.value.draft.id });
  } finally {
    // Restores whatever the badge should say — usually nothing, but a
    // recording indicator if one was running while the capture happened.
    await syncBadge();
  }
}

// ── Screen recording ────────────────────────────────────────────────────────

/**
 * Opens Chrome's own screen/window/tab picker.
 * `targetTab` is deliberately omitted so the resulting stream belongs to the
 * extension and can be consumed by the offscreen document.
 */
function chooseDesktopMedia(withAudio: boolean): Promise<string> {
  const sources = (
    withAudio ? ['screen', 'window', 'tab', 'audio'] : ['screen', 'window', 'tab']
  ) as chrome.desktopCapture.DesktopCaptureSourceType[];

  return new Promise((resolve) => {
    browser.desktopCapture.chooseDesktopMedia(sources, (streamId) => {
      // An empty id means the user dismissed the picker.
      resolve(streamId ?? '');
    });
  });
}

async function countdown(seconds: number): Promise<void> {
  for (let remaining = seconds; remaining > 0; remaining -= 1) {
    await setBadge(String(remaining), '#4f46e5');
    await wait(1_000);
  }
}

async function startRecording(options: StartRecordingOptions): Promise<Result<null>> {
  const current = await getRecordingState();
  if (current.status !== 'idle') return err(ERR_BUSY);

  const tab = await activeTab();
  await setRecordingState({
    status: 'starting',
    source: options.source,
    micEnabled: options.mic,
    systemAudioEnabled: options.systemAudio,
    error: null,
  });
  await publishState();

  try {
    let streamId: string;

    if (options.source === 'tab') {
      if (!tab?.id) throw new Error(ERR_NO_TAB);
      if (isRestrictedUrl(tab.url)) throw new Error(ERR_RESTRICTED);
      streamId = await browser.tabCapture.getMediaStreamId({ targetTabId: tab.id });

      // Only tab recording gets a countdown. For a screen or window, Chrome's
      // own picker is already the deliberate "get ready, then confirm" step,
      // and every other screen-sharing flow starts the moment you confirm.
      const settings = await getSettings();
      await countdown(settings.countdownSeconds);
      await ensureOffscreen();
    } else {
      // Warm the recorder *before* opening the picker. A desktop stream id is
      // issued with a short lifetime, so nothing slow should sit between the
      // user confirming their choice and the recorder consuming it.
      await ensureOffscreen();

      streamId = await chooseDesktopMedia(options.systemAudio);
      if (!streamId) {
        // Cancelled at the picker — not an error, just nothing to do.
        await closeOffscreen();
        await clearRecordingState();
        await publishState();
        return ok(null);
      }
    }

    const started = await sendMessage('offscreen:start', {
      ...options,
      streamId,
      sourceUrl: tab?.url ?? '',
      sourceTitle: tab?.title ?? '',
    });
    if (!started.ok) throw new Error(started.error);

    await setRecordingState({
      status: 'recording',
      startedAt: Date.now(),
      pausedTotalMs: 0,
      pausedAt: null,
    });
    await publishState();
    return ok(null);
  } catch (cause) {
    await closeOffscreen();
    await clearRecordingState(errorMessage(cause));
    await publishState();
    return err(errorMessage(cause));
  }
}

async function stopRecording(): Promise<Result<null>> {
  const state = await getRecordingState();
  if (state.status === 'idle') return ok(null);

  await setRecordingState({ status: 'processing' });
  await publishState();

  const stopped = await sendMessage('offscreen:stop', null).catch((cause: unknown) =>
    err<null>(errorMessage(cause)),
  );

  // On failure nothing else will report back, so settle the state here.
  if (!stopped.ok) {
    await closeOffscreen();
    await clearRecordingState(stopped.error);
    await publishState();
  }
  return stopped;
}

async function toggleRecording(): Promise<Result<null>> {
  const state = await getRecordingState();
  if (state.status === 'idle') {
    const settings = await getSettings();
    return startRecording({
      source: settings.defaultRecordingSource,
      mic: settings.micEnabled,
      systemAudio: settings.systemAudioEnabled,
    });
  }
  return stopRecording();
}

// ── Wiring ──────────────────────────────────────────────────────────────────

export default defineBackground(() => {
  onMessage('capture:run', ({ mode }) => performCapture(mode));

  onMessage('recording:start', (options) => startRecording(options));
  onMessage('recording:stop', () => stopRecording());
  onMessage('recording:query', () => getRecordingState());

  onMessage('recording:pause', async () => {
    const state = await getRecordingState();
    if (state.status !== 'recording') return ok(null);
    const paused = await sendMessage('offscreen:pause', null);
    if (!paused.ok) return paused;
    await setRecordingState({ status: 'paused', pausedAt: Date.now() });
    await publishState();
    return ok(null);
  });

  onMessage('recording:resume', async () => {
    const state = await getRecordingState();
    if (state.status !== 'paused') return ok(null);
    const resumed = await sendMessage('offscreen:resume', null);
    if (!resumed.ok) return resumed;
    await setRecordingState({
      status: 'recording',
      // Fold this pause into the running total so elapsed time stays honest.
      pausedTotalMs: state.pausedTotalMs + (state.pausedAt ? Date.now() - state.pausedAt : 0),
      pausedAt: null,
    });
    await publishState();
    return ok(null);
  });

  onMessage('recording:finished', async ({ draftId }) => {
    await clearRecordingState();
    await closeOffscreen();
    await publishState();
    await openPage(`/studio.html?draft=${draftId}`);
    return null;
  });

  onMessage('recording:failed', async ({ error }) => {
    await closeOffscreen();
    await clearRecordingState(error);
    await publishState();
    return null;
  });

  // Chrome's own "Stop sharing" bar. The offscreen document still finishes the
  // file and reports back; this only keeps the UI honest in the meantime.
  onMessage('recording:ended-externally', async () => {
    const state = await getRecordingState();
    if (state.status !== 'idle') {
      await setRecordingState({ status: 'processing' });
      await publishState();
    }
    return null;
  });

  browser.commands.onCommand.addListener((command, tab) => {
    switch (command) {
      case 'capture-visible':
        void performCapture('visible', tab);
        break;
      case 'capture-fullpage':
        void performCapture('fullpage', tab);
        break;
      case 'capture-region':
        void performCapture('region', tab);
        break;
      case 'toggle-recording':
        void toggleRecording();
        break;
    }
  });

  browser.runtime.onInstalled.addListener(() => {
    void pruneDrafts(DRAFT_TTL_MS);
  });

  browser.runtime.onStartup.addListener(() => {
    void pruneDrafts(DRAFT_TTL_MS);
    // A recording cannot survive a browser restart; make sure the flag doesn't.
    void clearRecordingState().then(syncBadge);
  });

  // Runs on every worker start, including a restart mid-recording, so the
  // toolbar icon always matches reality.
  void syncBadge();
});
