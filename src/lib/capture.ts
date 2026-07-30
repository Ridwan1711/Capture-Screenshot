import { browser } from 'wxt/browser';
import { sendToTab, type CaptureSelection, type PageMetrics } from './messaging';
import { newDraftId, putDraft } from './drafts';
import { canvasScaleFor, cropBitmap, dataUrlToBitmap, encodeCanvas } from './image';
import type { Settings } from './settings';
import type { CaptureMode, ImageDraft, Rect, Result } from './types';
import { err, errorMessage, ok } from './types';

export { isRestrictedUrl } from './urls';

/**
 * Screenshot capture, driven from the service worker.
 *
 * `chrome.tabs.captureVisibleTab` is the only way to photograph a page, it
 * only exists in the service worker, and it only ever returns the *visible*
 * viewport. Everything richer than "visible area" is therefore built here out
 * of repeated viewport captures plus geometry reported by the content script.
 */

/**
 * `captureVisibleTab` is quota'd at two calls per second; going over throws
 * instead of queuing. Every capture funnels through here so a long page can
 * never trip it.
 */
const MIN_CAPTURE_INTERVAL_MS = 520;
let lastCaptureAt = 0;

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

async function captureViewport(windowId: number): Promise<ImageBitmap> {
  const since = Date.now() - lastCaptureAt;
  if (since < MIN_CAPTURE_INTERVAL_MS) await wait(MIN_CAPTURE_INTERVAL_MS - since);

  const take = async (): Promise<string> => {
    lastCaptureAt = Date.now();
    // PNG for the intermediate: stitching lossy strips would compound artefacts.
    return browser.tabs.captureVisibleTab(windowId, { format: 'png' });
  };

  try {
    return await dataUrlToBitmap(await take());
  } catch (cause) {
    // Another extension may have spent the quota in the same second.
    if (!/quota/i.test(errorMessage(cause))) throw cause;
    await wait(1_100);
    return dataUrlToBitmap(await take());
  }
}

/**
 * Bitmap pixels per CSS pixel for a viewport capture.
 *
 * Normally this is just the device pixel ratio, but Chrome downscales captures
 * on very high-DPI displays, so the bitmap is measured rather than assumed.
 */
function captureScale(bitmap: ImageBitmap, metrics: PageMetrics): number {
  const expected = metrics.viewportWidth * metrics.devicePixelRatio;
  // Allow for the capture including a scrollbar the viewport measurement excludes.
  if (bitmap.width >= expected * 0.98) return metrics.devicePixelRatio;
  return bitmap.width / metrics.viewportWidth;
}

/** The part of a viewport capture that holds page content, scrollbars excluded. */
function contentStrip(bitmap: ImageBitmap, metrics: PageMetrics, scale: number) {
  return {
    width: Math.min(bitmap.width, Math.round(metrics.viewportWidth * scale)),
    height: Math.min(bitmap.height, Math.round(metrics.viewportHeight * scale)),
  };
}

async function unwrap<T>(promise: Promise<Result<T>>): Promise<T> {
  const result = await promise;
  if (!result.ok) throw new Error(result.error);
  return result.value;
}

// ── Capture modes ───────────────────────────────────────────────────────────

async function captureVisibleArea(
  tabId: number,
  windowId: number,
): Promise<OffscreenCanvas> {
  const metrics = await unwrap(sendToTab(tabId, 'overlay:measure', null));
  const bitmap = await captureViewport(windowId);
  const scale = captureScale(bitmap, metrics);
  const strip = contentStrip(bitmap, metrics, scale);

  // Trim the scrollbar gutter rather than baking it into the screenshot.
  return cropBitmap(bitmap, { x: 0, y: 0, width: strip.width, height: strip.height });
}

/** Hard stop for pages that grow while being captured (infinite scroll). */
const MAX_STRIPS = 80;

async function captureFullPage(
  tabId: number,
  windowId: number,
  settings: Settings,
  onProgress: (done: number, total: number) => void,
): Promise<OffscreenCanvas> {
  const metrics = await unwrap(
    sendToTab(tabId, 'overlay:freeze', { hideSticky: settings.hideStickyOnFullPage }),
  );

  try {
    // Every scroll position to photograph, top-left to bottom-right.
    const positions: { x: number; y: number }[] = [];
    for (let y = 0; y < metrics.docHeight; y += metrics.viewportHeight) {
      for (let x = 0; x < metrics.docWidth; x += metrics.viewportWidth) {
        positions.push({ x, y });
      }
    }
    const total = Math.min(positions.length, MAX_STRIPS);

    let canvas: OffscreenCanvas | null = null;
    let ctx: OffscreenCanvasRenderingContext2D | null = null;
    let scale = metrics.devicePixelRatio;
    let strip = { width: 0, height: 0 };
    let fit = 1;

    for (let index = 0; index < total; index += 1) {
      const position = positions[index];
      if (!position) break;

      // Scroll first, then capture: the geometry of a strip is only known once
      // the page has actually moved.
      const at = await unwrap(sendToTab(tabId, 'overlay:scrollTo', position));
      const bitmap = await captureViewport(windowId);

      if (!canvas) {
        // The first real capture is what tells us the display's true scale.
        scale = captureScale(bitmap, metrics);
        strip = contentStrip(bitmap, metrics, scale);
        // Very long pages exceed Chrome's canvas limits; scale the whole stitch
        // down to fit rather than cutting the page short.
        fit = canvasScaleFor(metrics.docWidth * scale, metrics.docHeight * scale);
        canvas = new OffscreenCanvas(
          Math.max(1, Math.round(metrics.docWidth * scale * fit)),
          Math.max(1, Math.round(metrics.docHeight * scale * fit)),
        );
        ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('2D canvas context is unavailable');
      }

      // Drawn at the scroll position the page actually reached, not the one
      // requested — the last strip of a page always falls short of the request,
      // and letting it overlap the previous strip is exactly right.
      ctx!.drawImage(
        bitmap,
        0,
        0,
        strip.width,
        strip.height,
        at.scrollX * scale * fit,
        at.scrollY * scale * fit,
        strip.width * fit,
        strip.height * fit,
      );
      bitmap.close();
      onProgress(index + 1, total);
    }

    if (!canvas) throw new Error('Nothing was captured');
    return canvas;
  } finally {
    // Always give the page its scroll position and styling back, even if the
    // stitch failed halfway through.
    await sendToTab(tabId, 'overlay:thaw', null).catch(() => undefined);
  }
}

/**
 * Captures an arbitrary document-space rect.
 *
 * If it fits on screen we scroll to it and take one shot; if it is taller than
 * the viewport (a long article body, a tall table) we stitch the whole page and
 * cut the rect out of that.
 */
async function captureDocumentRect(
  tabId: number,
  windowId: number,
  rect: Rect,
  metrics: PageMetrics,
  settings: Settings,
  onProgress: (done: number, total: number) => void,
): Promise<OffscreenCanvas> {
  const fitsOnScreen =
    rect.width <= metrics.viewportWidth && rect.height <= metrics.viewportHeight;

  if (!fitsOnScreen) {
    const full = await captureFullPage(tabId, windowId, settings, onProgress);
    const scale = full.width / metrics.docWidth;
    return cropBitmap(full.transferToImageBitmap(), {
      x: rect.x * scale,
      y: rect.y * scale,
      width: rect.width * scale,
      height: rect.height * scale,
    });
  }

  // Centre the rect where possible so a selection near the page edge is not
  // clipped by the viewport.
  const targetX = Math.max(0, rect.x - (metrics.viewportWidth - rect.width) / 2);
  const targetY = Math.max(0, rect.y - (metrics.viewportHeight - rect.height) / 2);
  const at = await unwrap(sendToTab(tabId, 'overlay:scrollTo', { x: targetX, y: targetY }));

  const bitmap = await captureViewport(windowId);
  const scale = captureScale(bitmap, metrics);
  return cropBitmap(bitmap, {
    x: (rect.x - at.scrollX) * scale,
    y: (rect.y - at.scrollY) * scale,
    width: rect.width * scale,
    height: rect.height * scale,
  });
}

// ── Entry point ─────────────────────────────────────────────────────────────

/**
 * Injects the on-page half of capture. Safe to call repeatedly — the script
 * guards against installing its handlers twice.
 */
async function ensureOverlay(tabId: number): Promise<void> {
  await browser.scripting.executeScript({ target: { tabId }, files: ['/overlay.js'] });
}

export interface CaptureContext {
  tabId: number;
  windowId: number;
  url: string;
  title: string;
}

export interface CaptureOutcome {
  draft: ImageDraft;
}

/**
 * Runs `mode` against the given tab and returns a stored draft, or `null` when
 * the user cancelled a selection.
 */
export async function runCapture(
  context: CaptureContext,
  mode: CaptureMode,
  settings: Settings,
  onProgress: (done: number, total: number) => void = () => {},
): Promise<Result<CaptureOutcome | null>> {
  const { tabId, windowId, url, title } = context;

  try {
    await ensureOverlay(tabId);

    let canvas: OffscreenCanvas;

    if (mode === 'visible') {
      canvas = await captureVisibleArea(tabId, windowId);
    } else if (mode === 'fullpage') {
      canvas = await captureFullPage(tabId, windowId, settings, onProgress);
    } else {
      const selection: CaptureSelection | null = await unwrap(
        sendToTab(tabId, 'overlay:select', { mode }),
      );
      if (!selection) return ok(null); // user pressed Escape
      canvas = await captureDocumentRect(
        tabId,
        windowId,
        selection.rect,
        selection.metrics,
        settings,
        onProgress,
      );
    }

    const blob = await encodeCanvas(canvas, settings.imageFormat, settings.webpQuality);
    const draft: ImageDraft = {
      id: newDraftId(),
      kind: 'image',
      createdAt: Date.now(),
      sourceUrl: url,
      sourceTitle: title,
      mode,
      blob,
      width: canvas.width,
      height: canvas.height,
    };

    await putDraft(draft);
    return ok({ draft });
  } catch (cause) {
    return err(errorMessage(cause));
  }
}
