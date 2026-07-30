import { browser } from 'wxt/browser';
import en from '@/locales/en.json';
import id from '@/locales/id.json';
import type { LocalePreference } from './settings';

/**
 * UI strings live in `src/locales/<lang>.json` and are bundled at build time,
 * so switching language is instant and works offline.
 *
 * `chrome.i18n` is still used for the few strings the *browser* renders for us
 * (extension name, description, shortcut labels). Those are generated into
 * `_locales/` from these same files by `scripts/generate-locales.mjs`, so there
 * is exactly one place to translate. Adding a language means adding one JSON
 * file and one line in `CATALOGS`.
 *
 * Why not `chrome.i18n` for everything, as SOT §10.4 suggested? Because it is
 * locked to the browser UI language with no way to override it in-app — and
 * plenty of Indonesian users run their browser in English. See ADR-0007.
 */

export type MessageKey = keyof typeof en;
export type Locale = 'en' | 'id';

export const LOCALES: readonly Locale[] = ['en', 'id'];

/**
 * Typing the catalogs as `Record<MessageKey, string>` makes a missing key in a
 * translation a compile error rather than a blank label at runtime.
 */
const CATALOGS: Record<Locale, Record<MessageKey, string>> = { en, id };

function isLocale(value: string): value is Locale {
  return (LOCALES as readonly string[]).includes(value);
}

/** Turns the stored preference into a concrete catalog to read from. */
export function resolveLocale(preference: LocalePreference): Locale {
  if (preference !== 'auto') return preference;

  const uiLanguage = browser.i18n.getUILanguage?.() ?? 'en';
  // Match on the primary subtag so `id-ID` resolves to `id`.
  const primary = uiLanguage.toLowerCase().split('-')[0] ?? 'en';
  return isLocale(primary) ? primary : 'en';
}

/**
 * Looks up `key`, substituting `$1`, `$2`, … with `substitutions`.
 * Falls back to English, then to the key itself, so a half-finished
 * translation degrades to readable text instead of an empty string.
 */
export function translate(
  locale: Locale,
  key: MessageKey,
  substitutions: readonly (string | number)[] = [],
): string {
  const template = CATALOGS[locale][key] || CATALOGS.en[key] || key;
  if (substitutions.length === 0) return template;

  return template.replace(/\$(\d)/g, (match, digit: string) => {
    const value = substitutions[Number(digit) - 1];
    return value === undefined ? match : String(value);
  });
}
