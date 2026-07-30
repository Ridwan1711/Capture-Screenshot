/**
 * Pages the browser puts off limits to extensions. `captureVisibleTab` and
 * `scripting.executeScript` both fail on these no matter what permissions are
 * granted, so the UI checks up front and explains it instead of failing later.
 */
const RESTRICTED_SCHEME =
  /^(chrome|edge|brave|opera|vivaldi|about|devtools|view-source|chrome-extension|moz-extension|resource|file):/i;

const RESTRICTED_HOST =
  /^https:\/\/(chromewebstore\.google\.com|chrome\.google\.com\/webstore|addons\.mozilla\.org|microsoftedge\.microsoft\.com)/i;

export function isRestrictedUrl(url: string | undefined): boolean {
  if (!url) return true;
  return RESTRICTED_SCHEME.test(url) || RESTRICTED_HOST.test(url);
}
