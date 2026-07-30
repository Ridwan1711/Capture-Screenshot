import { browser } from 'wxt/browser';
import { IDLE_RECORDING_STATE, type RecordingState } from './types';

/**
 * Recording state lives in `storage.session`, not in a service worker variable.
 *
 * ADR-0003 §1 is explicit about why: an MV3 service worker is torn down
 * whenever it goes idle, and a recording routinely outlives it. The offscreen
 * document keeps the actual MediaRecorder alive; this is the bookkeeping the
 * worker re-reads every time it wakes up.
 *
 * `session` rather than `local` so a stale "recording" flag can never survive a
 * browser restart, which would leave the UI stuck with no recorder behind it.
 */

const KEY = 'recording';

export async function getRecordingState(): Promise<RecordingState> {
  const stored = await browser.storage.session.get(KEY);
  const value = stored[KEY] as RecordingState | undefined;
  return value ? { ...IDLE_RECORDING_STATE, ...value } : { ...IDLE_RECORDING_STATE };
}

export async function setRecordingState(
  patch: Partial<RecordingState>,
): Promise<RecordingState> {
  const next: RecordingState = { ...(await getRecordingState()), ...patch };
  await browser.storage.session.set({ [KEY]: next });
  return next;
}

export async function clearRecordingState(error: string | null = null): Promise<RecordingState> {
  const next: RecordingState = { ...IDLE_RECORDING_STATE, error };
  await browser.storage.session.set({ [KEY]: next });
  return next;
}
