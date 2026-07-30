/**
 * Projects the manifest-facing strings out of `src/locales/<lang>.json` into
 * the `_locales/<lang>/messages.json` files Chrome reads for the extension
 * name, description and keyboard shortcut labels.
 *
 * Everything else in those catalogs is bundled and resolved at runtime by
 * src/lib/i18n.ts, so translators only ever edit one file per language.
 *
 * Run with: pnpm run gen:locales
 */
import { readFileSync, mkdirSync, writeFileSync, readdirSync } from 'node:fs';
import { dirname, resolve, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SRC_DIR = resolve(ROOT, 'src/locales');
const OUT_DIR = resolve(ROOT, 'src/public/_locales');

/** Only these reach the manifest; `default_locale` requires them to exist. */
const MANIFEST_KEYS = [
  'extName',
  'extDescription',
  'cmdCaptureVisible',
  'cmdCaptureFullPage',
  'cmdCaptureRegion',
  'cmdToggleRecording',
];

const locales = readdirSync(SRC_DIR)
  .filter((file) => file.endsWith('.json'))
  .map((file) => basename(file, '.json'));

if (!locales.includes('en')) {
  throw new Error('src/locales/en.json is required: it is the manifest default_locale.');
}

for (const locale of locales) {
  const catalog = JSON.parse(readFileSync(resolve(SRC_DIR, `${locale}.json`), 'utf8'));

  const missing = MANIFEST_KEYS.filter((key) => typeof catalog[key] !== 'string');
  if (missing.length > 0) {
    throw new Error(`src/locales/${locale}.json is missing manifest keys: ${missing.join(', ')}`);
  }

  const messages = Object.fromEntries(
    MANIFEST_KEYS.map((key) => [key, { message: catalog[key] }]),
  );

  const dir = resolve(OUT_DIR, locale);
  mkdirSync(dir, { recursive: true });
  writeFileSync(resolve(dir, 'messages.json'), `${JSON.stringify(messages, null, 2)}\n`);
  console.log(`wrote _locales/${locale}/messages.json`);
}
