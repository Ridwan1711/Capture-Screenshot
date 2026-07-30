/** Shared vocabulary for every extension context. Keep this file dependency-free. */

/** Screenshot modes required by SOT §3.1. */
export type CaptureMode = 'visible' | 'fullpage' | 'region' | 'element';

/** SOT §4.1 — "semua opsi". `screen` covers desktop, window and other-tab picking. */
export type RecordingSource = 'tab' | 'screen';

export type RecordingStatus = 'idle' | 'starting' | 'recording' | 'paused' | 'processing';

/** SOT §3.3 — WebP by default to keep the user's disk small, PNG on demand. */
export type ImageFormat = 'webp' | 'png';

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface DraftBase {
  id: string;
  createdAt: number;
  sourceUrl: string;
  sourceTitle: string;
}

export interface ImageDraft extends DraftBase {
  kind: 'image';
  blob: Blob;
  width: number;
  height: number;
  mode: CaptureMode;
}

export interface VideoDraft extends DraftBase {
  kind: 'video';
  blob: Blob;
  mimeType: string;
  /**
   * Measured by the recorder with a wall clock. MediaRecorder's WebM output
   * routinely reports `Infinity` for `video.duration`, so we never trust the
   * container for this.
   */
  durationMs: number;
  source: RecordingSource;
  hasAudio: boolean;
}

export type Draft = ImageDraft | VideoDraft;

/**
 * Mirrored into chrome.storage.session so a service worker restart mid-recording
 * cannot lose track of what is running (ADR-0003 §1).
 */
export interface RecordingState {
  status: RecordingStatus;
  source: RecordingSource | null;
  /** Epoch ms when the recording began, or null when idle. */
  startedAt: number | null;
  /** Accumulated time spent paused, so elapsed time stays accurate across pauses. */
  pausedTotalMs: number;
  /** Epoch ms of the current pause, or null when not paused. */
  pausedAt: number | null;
  micEnabled: boolean;
  systemAudioEnabled: boolean;
  /** Set when the recording ended badly; surfaced in the popup, cleared on next start. */
  error: string | null;
}

export const IDLE_RECORDING_STATE: RecordingState = {
  status: 'idle',
  source: null,
  startedAt: null,
  pausedTotalMs: 0,
  pausedAt: null,
  micEnabled: false,
  systemAudioEnabled: false,
  error: null,
};

/** Wall-clock milliseconds recorded so far, excluding paused stretches. */
export function elapsedMs(state: RecordingState, now: number = Date.now()): number {
  if (state.startedAt == null) return 0;
  const pausedNow = state.pausedAt == null ? 0 : now - state.pausedAt;
  return Math.max(0, now - state.startedAt - state.pausedTotalMs - pausedNow);
}

export interface StartRecordingOptions {
  source: RecordingSource;
  mic: boolean;
  systemAudio: boolean;
}

export type Result<T> = { ok: true; value: T } | { ok: false; error: string };

export const ok = <T,>(value: T): Result<T> => ({ ok: true, value });
export const err = <T = never,>(error: string): Result<T> => ({ ok: false, error });

/** Normalises anything thrown into a displayable string. */
export function errorMessage(cause: unknown): string {
  if (cause instanceof Error) return cause.message;
  if (typeof cause === 'string') return cause;
  return String(cause);
}
