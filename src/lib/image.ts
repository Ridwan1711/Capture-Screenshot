import type { ImageFormat, Rect } from './types';

/**
 * Image helpers that work in **both** the service worker and page contexts.
 *
 * The service worker constrains what is available: there is no `document`, no
 * `Image`, no `FileReader` and — importantly — no `URL.createObjectURL`. So
 * everything here is built on `createImageBitmap`, `OffscreenCanvas` and
 * `fetch`, all of which the worker does have.
 */

export const MIME: Record<ImageFormat, string> = {
  webp: 'image/webp',
  png: 'image/png',
};

export const EXTENSION: Record<ImageFormat, string> = {
  webp: 'webp',
  png: 'png',
};

/** Decodes a `data:` URL — the shape `chrome.tabs.captureVisibleTab` returns. */
export async function dataUrlToBitmap(dataUrl: string): Promise<ImageBitmap> {
  const response = await fetch(dataUrl);
  return createImageBitmap(await response.blob());
}

export async function blobToBitmap(blob: Blob): Promise<ImageBitmap> {
  return createImageBitmap(blob);
}

/**
 * Encodes a canvas. Quality is ignored for PNG (it is lossless), which is why
 * the clipboard path can always ask for PNG without thinking about settings.
 */
export function encodeCanvas(
  canvas: OffscreenCanvas,
  format: ImageFormat,
  quality: number,
): Promise<Blob> {
  return canvas.convertToBlob(
    format === 'png' ? { type: MIME.png } : { type: MIME.webp, quality },
  );
}

function context2d(canvas: OffscreenCanvas): OffscreenCanvasRenderingContext2D {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas context is unavailable');
  return ctx;
}

/**
 * Copies `rect` (in bitmap pixels) out of `bitmap`.
 * The rect is clamped to the bitmap, so a selection dragged past the edge of
 * the viewport still produces a valid image instead of transparent padding.
 */
export function cropBitmap(bitmap: ImageBitmap, rect: Rect): OffscreenCanvas {
  const x = Math.max(0, Math.min(bitmap.width, Math.round(rect.x)));
  const y = Math.max(0, Math.min(bitmap.height, Math.round(rect.y)));
  const width = Math.max(1, Math.min(bitmap.width - x, Math.round(rect.width)));
  const height = Math.max(1, Math.min(bitmap.height - y, Math.round(rect.height)));

  const canvas = new OffscreenCanvas(width, height);
  context2d(canvas).drawImage(bitmap, x, y, width, height, 0, 0, width, height);
  return canvas;
}

export function bitmapToCanvas(bitmap: ImageBitmap): OffscreenCanvas {
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  context2d(canvas).drawImage(bitmap, 0, 0);
  return canvas;
}

/**
 * Chrome refuses to allocate canvases past a per-side and total-area limit.
 * Long pages hit this easily: a 40 000 px tall article at a device pixel ratio
 * of 2 would need an 80 000 px canvas. We scale the whole stitch down to fit
 * rather than truncating the page, so the user still gets the entire content.
 */
const MAX_CANVAS_SIDE = 16_384;
const MAX_CANVAS_AREA = 268_435_456; // 16384^2

export function canvasScaleFor(width: number, height: number): number {
  const sideScale = Math.min(1, MAX_CANVAS_SIDE / Math.max(width, height));
  const areaScale = Math.min(1, Math.sqrt(MAX_CANVAS_AREA / (width * height)));
  return Math.min(sideScale, areaScale);
}

/** Base64 in chunks — `String.fromCharCode(...bytes)` blows the stack on big images. */
function base64(bytes: Uint8Array): string {
  const CHUNK = 0x8000;
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + CHUNK));
  }
  return btoa(binary);
}

/**
 * Service-worker-safe `Blob` -> `data:` URL.
 *
 * Only used where a blob has to cross a boundary that rejects binary — runtime
 * messages are JSON, and `URL.createObjectURL` does not exist in MV3 service
 * workers. Everywhere else, blobs move through IndexedDB instead.
 */
export async function blobToDataUrl(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return `data:${blob.type || 'application/octet-stream'};base64,${base64(bytes)}`;
}
