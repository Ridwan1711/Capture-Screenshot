import { browser } from 'wxt/browser';
import { MIME } from './image';

/**
 * Saving from an extension *page* (editor, studio). Unlike the service worker,
 * a page has `URL.createObjectURL`, so blobs go straight to disk with no
 * base64 round trip (ADR-0004: files land on the user's disk, nowhere else).
 */

/** Object URLs are revoked late; revoking while Chrome is still reading kills the download. */
const REVOKE_DELAY_MS = 60_000;

export async function saveBlob(blob: Blob, filename: string): Promise<void> {
  const url = URL.createObjectURL(blob);
  try {
    await browser.downloads.download({ url, filename, saveAs: false });
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS);
  }
}

/**
 * Clipboards only reliably accept PNG, which is why SOT §3.3 keeps copy on PNG
 * even when the user's save format is WebP.
 */
export async function copyImageToClipboard(pngBlob: Blob): Promise<void> {
  await navigator.clipboard.write([new ClipboardItem({ [MIME.png]: pngBlob })]);
}
