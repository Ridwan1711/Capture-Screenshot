import { browser } from 'wxt/browser';
import type { ImageFormat, RecordingSource } from './types';

/** Where a finished screenshot goes by default (SOT §3.4). */
export type CaptureDestination = 'editor' | 'download' | 'clipboard';

export type LocalePreference = 'auto' | 'en' | 'id';

export interface Settings {
  /** WebP by default to keep the user's disk small (SOT §3.3). */
  imageFormat: ImageFormat;
  /** 0.5–1.0, only meaningful for WebP. */
  webpQuality: number;
  captureDestination: CaptureDestination;
  filenamePrefix: string;
  /** Hides `position: fixed` chrome while stitching a full-page capture. */
  hideStickyOnFullPage: boolean;

  defaultRecordingSource: RecordingSource;
  micEnabled: boolean;
  systemAudioEnabled: boolean;
  /** Seconds of countdown before recording starts. 0 disables it. */
  countdownSeconds: number;

  locale: LocalePreference;
}

export const DEFAULT_SETTINGS: Settings = {
  imageFormat: 'webp',
  webpQuality: 0.92,
  captureDestination: 'editor',
  filenamePrefix: 'Capture',
  hideStickyOnFullPage: true,

  defaultRecordingSource: 'tab',
  micEnabled: false,
  systemAudioEnabled: true,
  countdownSeconds: 3,

  locale: 'auto',
};

const KEY = 'settings';

/** Drops unknown keys and clamps numbers, so a stale stored blob can't break the UI. */
function coerce(stored: unknown): Settings {
  if (typeof stored !== 'object' || stored === null) return { ...DEFAULT_SETTINGS };
  const raw = stored as Partial<Settings>;
  const pick = <K extends keyof Settings>(key: K, allowed: readonly Settings[K][]): Settings[K] =>
    allowed.includes(raw[key] as Settings[K]) ? (raw[key] as Settings[K]) : DEFAULT_SETTINGS[key];

  const clamp = (value: unknown, min: number, max: number, fallback: number): number =>
    typeof value === 'number' && Number.isFinite(value)
      ? Math.min(max, Math.max(min, value))
      : fallback;

  return {
    imageFormat: pick('imageFormat', ['webp', 'png']),
    webpQuality: clamp(raw.webpQuality, 0.5, 1, DEFAULT_SETTINGS.webpQuality),
    captureDestination: pick('captureDestination', ['editor', 'download', 'clipboard']),
    filenamePrefix:
      typeof raw.filenamePrefix === 'string' && raw.filenamePrefix.trim()
        ? raw.filenamePrefix.slice(0, 40)
        : DEFAULT_SETTINGS.filenamePrefix,
    hideStickyOnFullPage: raw.hideStickyOnFullPage ?? DEFAULT_SETTINGS.hideStickyOnFullPage,

    defaultRecordingSource: pick('defaultRecordingSource', ['tab', 'screen']),
    micEnabled: raw.micEnabled ?? DEFAULT_SETTINGS.micEnabled,
    systemAudioEnabled: raw.systemAudioEnabled ?? DEFAULT_SETTINGS.systemAudioEnabled,
    countdownSeconds: Math.round(clamp(raw.countdownSeconds, 0, 10, DEFAULT_SETTINGS.countdownSeconds)),

    locale: pick('locale', ['auto', 'en', 'id']),
  };
}

export async function getSettings(): Promise<Settings> {
  const stored = await browser.storage.local.get(KEY);
  return coerce(stored[KEY]);
}

export async function updateSettings(patch: Partial<Settings>): Promise<Settings> {
  const next = coerce({ ...(await getSettings()), ...patch });
  await browser.storage.local.set({ [KEY]: next });
  return next;
}

export async function resetSettings(): Promise<Settings> {
  await browser.storage.local.set({ [KEY]: DEFAULT_SETTINGS });
  return { ...DEFAULT_SETTINGS };
}

/** Calls `listener` whenever settings change in any context. Returns an unsubscribe. */
export function watchSettings(listener: (settings: Settings) => void): () => void {
  const onChanged = (
    changes: Record<string, chrome.storage.StorageChange>,
    area: string,
  ): void => {
    if (area !== 'local' || !(KEY in changes)) return;
    listener(coerce(changes[KEY]?.newValue));
  };
  browser.storage.onChanged.addListener(onChanged);
  return () => browser.storage.onChanged.removeListener(onChanged);
}
