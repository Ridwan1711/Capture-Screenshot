import { browser } from 'wxt/browser';
import type { CaptureMode, RecordingState, Rect, Result, StartRecordingOptions } from './types';
import { errorMessage } from './types';

/**
 * A thin, typed layer over `chrome.runtime.sendMessage`.
 *
 * Every extension context shares one `onMessage` bus, so a message broadcast
 * with `runtime.sendMessage` is delivered to the popup, the editor tabs, the
 * offscreen document and the service worker alike. The dispatcher below only
 * answers message types this context actually registered a handler for, and
 * stays silent otherwise, which lets the right context claim each type without
 * the others replying `undefined` and winning the race.
 */

/** Geometry of the page under capture, measured by the content script. */
export interface PageMetrics {
  /** Full scrollable size, in CSS pixels. */
  docWidth: number;
  docHeight: number;
  /** Visible viewport, in CSS pixels, excluding scrollbars. */
  viewportWidth: number;
  viewportHeight: number;
  scrollX: number;
  scrollY: number;
  devicePixelRatio: number;
}

/** A selection returned by the overlay, in document coordinates (CSS pixels). */
export interface CaptureSelection {
  rect: Rect;
  metrics: PageMetrics;
}

export interface OffscreenStartRequest extends StartRecordingOptions {
  /**
   * A stream id from `tabCapture`, or `null` to mean "ask the user" — the
   * offscreen document then prompts with `getDisplayMedia()` itself.
   *
   * Screen and window capture cannot be brokered from the service worker:
   * `desktopCapture.chooseDesktopMedia` rejects a service worker caller unless
   * it is given a `targetTab`, and supplying one scopes the resulting stream to
   * that tab's origin, which locks the offscreen document out of using it.
   */
  streamId: string | null;
  sourceUrl: string;
  sourceTitle: string;
}

/** The user dismissed the screen picker. Not a failure — nothing to report. */
export const ERR_CANCELLED = 'ERR_CANCELLED';

/**
 * Request/response shape for every message in the extension.
 * `null` means "no payload" — it keeps call sites uniform.
 */
export interface Protocol {
  // ── UI ➜ service worker ───────────────────────────────────────────────────
  /** `draftId` is null when the user dismissed the selection overlay. */
  'capture:run': { req: { mode: CaptureMode }; res: Result<{ draftId: string | null }> };
  'recording:start': { req: StartRecordingOptions; res: Result<null> };
  'recording:stop': { req: null; res: Result<null> };
  'recording:pause': { req: null; res: Result<null> };
  'recording:resume': { req: null; res: Result<null> };
  'recording:query': { req: null; res: RecordingState };

  // ── service worker ➜ offscreen document ───────────────────────────────────
  'offscreen:start': { req: OffscreenStartRequest; res: Result<null> };
  'offscreen:stop': { req: null; res: Result<null> };
  'offscreen:pause': { req: null; res: Result<null> };
  'offscreen:resume': { req: null; res: Result<null> };
  /**
   * Writes a draft to disk. Downloads need `URL.createObjectURL`, which MV3
   * service workers do not have — the offscreen document does.
   */
  'offscreen:download': { req: { draftId: string; filename: string }; res: Result<null> };

  // ── offscreen document ➜ service worker ───────────────────────────────────
  /** The recording finished cleanly and the draft is already in IndexedDB. */
  'recording:finished': { req: { draftId: string }; res: null };
  /** The recording could not start, or died mid-way. */
  'recording:failed': { req: { error: string }; res: null };
  /** The user pressed Chrome's own "Stop sharing" button. */
  'recording:ended-externally': { req: null; res: null };

  // ── service worker ➜ content script (always tab-targeted) ─────────────────
  'overlay:select': { req: { mode: 'region' | 'element' }; res: Result<CaptureSelection | null> };
  'overlay:measure': { req: null; res: Result<PageMetrics> };
  /**
   * Prepares the page for stitching: disables smooth scrolling and neutralises
   * floating chrome. Nothing the extension draws may be on screen while this is
   * active — every pixel gets photographed.
   */
  'overlay:freeze': { req: { hideSticky: boolean }; res: Result<PageMetrics> };
  'overlay:scrollTo': { req: { x: number; y: number }; res: Result<{ scrollX: number; scrollY: number }> };
  'overlay:thaw': { req: null; res: Result<null> };

  // ── any context ➜ UI ──────────────────────────────────────────────────────
  /** Broadcast whenever recording state changes, so open UI can re-render. */
  'recording:changed': { req: RecordingState; res: null };
}

export type MessageType = keyof Protocol;

type Payload<K extends MessageType> = Protocol[K]['req'];
type Reply<K extends MessageType> = Protocol[K]['res'];

type Handler<K extends MessageType> = (
  payload: Payload<K>,
  sender: chrome.runtime.MessageSender,
) => Reply<K> | Promise<Reply<K>>;

const ENVELOPE = '@capture/v1';

interface Envelope {
  __channel: typeof ENVELOPE;
  type: MessageType;
  payload: unknown;
}

/** Handler threw — carried back so the caller's promise can reject in kind. */
interface Thrown {
  __thrown: true;
  error: string;
}

function isEnvelope(value: unknown): value is Envelope {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as Envelope).__channel === ENVELOPE
  );
}

function isThrown(value: unknown): value is Thrown {
  return typeof value === 'object' && value !== null && (value as Thrown).__thrown === true;
}

/**
 * Handlers are stored with their generics erased. `Handler<K>` is invariant in
 * `K`, so there is no single parameterisation that a heterogeneous map can hold
 * — the type safety lives at the `onMessage`/`sendMessage` boundary instead.
 */
type ErasedHandler = (payload: never, sender: chrome.runtime.MessageSender) => unknown;

const handlers = new Map<MessageType, ErasedHandler>();
let listenerAttached = false;

function attachListener(): void {
  if (listenerAttached) return;
  listenerAttached = true;

  browser.runtime.onMessage.addListener(
    (message: unknown, sender: chrome.runtime.MessageSender, sendResponse: (r: unknown) => void) => {
      if (!isEnvelope(message)) return false;
      const handler = handlers.get(message.type);
      // Not ours. Returning false leaves the message for whichever context did
      // register this type.
      if (!handler) return false;

      Promise.resolve()
        .then(() => handler(message.payload as never, sender))
        .then(
          (result) => sendResponse(result ?? null),
          (cause: unknown) => sendResponse({ __thrown: true, error: errorMessage(cause) } satisfies Thrown),
        );

      // Keeps the message channel open for the async `sendResponse` above.
      return true;
    },
  );
}

/**
 * Registers the handler for `type` in the current context — one per type.
 * Returns a disposer, which React components must call on unmount so a stale
 * closure does not keep answering after the component is gone.
 */
export function onMessage<K extends MessageType>(type: K, handler: Handler<K>): () => void {
  attachListener();
  const erased = handler as ErasedHandler;
  handlers.set(type, erased);
  return () => {
    // Only remove our own handler; a later registration must survive.
    if (handlers.get(type) === erased) handlers.delete(type);
  };
}

function unwrap<K extends MessageType>(response: unknown): Reply<K> {
  if (isThrown(response)) throw new Error(response.error);
  return response as Reply<K>;
}

/** Sends to every extension context; whichever registered `type` answers. */
export async function sendMessage<K extends MessageType>(
  type: K,
  payload: Payload<K>,
): Promise<Reply<K>> {
  const envelope: Envelope = { __channel: ENVELOPE, type, payload };
  return unwrap<K>(await browser.runtime.sendMessage(envelope));
}

/** Sends to the content script running in a specific tab. */
export async function sendToTab<K extends MessageType>(
  tabId: number,
  type: K,
  payload: Payload<K>,
): Promise<Reply<K>> {
  const envelope: Envelope = { __channel: ENVELOPE, type, payload };
  return unwrap<K>(await browser.tabs.sendMessage(tabId, envelope));
}

/**
 * Broadcast where nobody may be listening — the popup is usually closed, and
 * `runtime.sendMessage` rejects with "Receiving end does not exist" when no
 * context has a matching handler. That is expected here, so swallow it.
 */
export async function broadcast<K extends MessageType>(
  type: K,
  payload: Payload<K>,
): Promise<void> {
  try {
    await sendMessage(type, payload);
  } catch {
    // No listener attached; nothing to update.
  }
}
