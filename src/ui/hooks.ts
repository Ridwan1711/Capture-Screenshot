import { useCallback, useEffect, useRef, useState } from 'react';
import { browser } from 'wxt/browser';
import { onMessage, sendMessage } from '@/lib/messaging';
import { getSettings, updateSettings, watchSettings, type Settings } from '@/lib/settings';
import { IDLE_RECORDING_STATE, type RecordingState } from '@/lib/types';

/**
 * Live recording state.
 *
 * Seeded from the service worker (which reads `storage.session`, so it is
 * correct even after the worker restarted) and then kept in step by broadcast.
 */
export function useRecordingState(): RecordingState {
  const [state, setState] = useState<RecordingState>(IDLE_RECORDING_STATE);

  useEffect(() => {
    let active = true;
    void sendMessage('recording:query', null)
      .then((next) => {
        if (active) setState(next);
      })
      .catch(() => undefined);

    const dispose = onMessage('recording:changed', (next) => {
      setState(next);
      return null;
    });

    return () => {
      active = false;
      dispose();
    };
  }, []);

  return state;
}

/** Settings plus a setter that persists. `null` until the first read lands. */
export function useSettings(): [Settings | null, (patch: Partial<Settings>) => Promise<void>] {
  const [settings, setSettings] = useState<Settings | null>(null);

  useEffect(() => {
    let active = true;
    void getSettings().then((next) => {
      if (active) setSettings(next);
    });
    const unwatch = watchSettings(setSettings);
    return () => {
      active = false;
      unwatch();
    };
  }, []);

  const patch = useCallback(async (changes: Partial<Settings>) => {
    // Applied locally first so toggles feel instant; `watchSettings` reconciles.
    setSettings((current) => (current ? { ...current, ...changes } : current));
    await updateSettings(changes);
  }, []);

  return [settings, patch];
}

export interface ActiveTab {
  id?: number;
  url?: string;
  title?: string;
}

export function useActiveTab(): ActiveTab | null {
  const [tab, setTab] = useState<ActiveTab | null>(null);

  useEffect(() => {
    let active = true;
    void browser.tabs
      .query({ active: true, currentWindow: true })
      .then(([found]) => {
        if (active) setTab({ id: found?.id, url: found?.url, title: found?.title });
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  return tab;
}

/** Re-renders every `intervalMs` while `enabled`, for running clocks. */
export function useTicker(enabled: boolean, intervalMs = 500): number {
  const [tick, setTick] = useState(0);
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;

  useEffect(() => {
    if (!enabled) return;
    const timer = setInterval(() => setTick((value) => value + 1), intervalMs);
    return () => clearInterval(timer);
  }, [enabled, intervalMs]);

  return tick;
}
