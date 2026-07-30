import { useCallback, useEffect, useRef, useState } from 'react';
import { deleteDraft, getDraft } from '@/lib/drafts';
import { buildFilename, formatBytes, formatDuration, formatDurationPrecise } from '@/lib/format';
import { saveBlob } from '@/lib/save';
import { getSettings, type Settings } from '@/lib/settings';
import type { VideoDraft } from '@/lib/types';
import {
  createAudioBridge,
  exportTrimmed,
  pickExportMimeType,
  resolveDuration,
  type AudioBridge,
} from '@/lib/video';
import { Button, Notice, Spinner, Toast, cx, useToast } from '@/ui/components';
import { useI18n } from '@/ui/i18n';
import { IconDownload, IconPause, IconPlay, IconScissors } from '@/ui/icons';

type Handle = 'start' | 'end' | 'playhead';

export function Studio() {
  const { t } = useI18n();
  const { toast, show } = useToast();

  const videoRef = useRef<HTMLVideoElement>(null);
  const bridgeRef = useRef<AudioBridge | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [draft, setDraft] = useState<VideoDraft | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [missing, setMissing] = useState(false);
  const [objectUrl, setObjectUrl] = useState<string | null>(null);

  const [duration, setDuration] = useState(0);
  const [current, setCurrent] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [trim, setTrim] = useState({ start: 0, end: 0 });
  /** False for recordings the browser cannot seek — trimming is impossible then. */
  const [seekable, setSeekable] = useState(true);

  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // ── Load ──────────────────────────────────────────────────────────────────
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('draft');
    if (!id) {
      setMissing(true);
      return;
    }

    let cancelled = false;
    let url: string | null = null;

    void (async () => {
      const [stored, loadedSettings] = await Promise.all([getDraft(id), getSettings()]);
      if (cancelled) return;
      if (!stored || stored.kind !== 'video') {
        setMissing(true);
        return;
      }
      url = URL.createObjectURL(stored.blob);
      setDraft(stored);
      setSettings(loadedSettings);
      setObjectUrl(url);
    })();

    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, []);

  useEffect(() => {
    return () => {
      bridgeRef.current?.close();
      abortRef.current?.abort();
    };
  }, []);

  // ── Video wiring ──────────────────────────────────────────────────────────
  const onLoadedMetadata = useCallback(async () => {
    const video = videoRef.current;
    if (!video || !draft) return;
    // WebM from MediaRecorder reports Infinity until it has been scanned.
    const info = await resolveDuration(video, draft.durationMs);
    setDuration(info.seconds);
    setSeekable(info.seekable);
    setTrim({ start: 0, end: info.seconds });
  }, [draft]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const onTimeUpdate = () => setCurrent(video.currentTime);
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);

    video.addEventListener('timeupdate', onTimeUpdate);
    video.addEventListener('play', onPlay);
    video.addEventListener('pause', onPause);
    return () => {
      video.removeEventListener('timeupdate', onTimeUpdate);
      video.removeEventListener('play', onPlay);
      video.removeEventListener('pause', onPause);
    };
  }, [objectUrl]);

  // Stop at the trim out-point during preview, so what you hear is what you get.
  useEffect(() => {
    const video = videoRef.current;
    if (!video || exporting) return;
    if (playing && current >= trim.end && trim.end > 0) video.pause();
  }, [current, playing, trim.end, exporting]);

  const ensureBridge = (): AudioBridge | null => {
    if (!draft?.hasAudio) return null;
    const video = videoRef.current;
    if (!video) return null;
    bridgeRef.current ??= createAudioBridge(video);
    return bridgeRef.current;
  };

  const togglePlay = () => {
    const video = videoRef.current;
    if (!video) return;
    if (playing) {
      video.pause();
      return;
    }
    ensureBridge()?.setMonitoring(true);
    if (video.currentTime < trim.start || video.currentTime >= trim.end) {
      video.currentTime = trim.start;
    }
    void video.play();
  };

  const seek = (seconds: number) => {
    const video = videoRef.current;
    if (!video) return;
    const clamped = Math.min(Math.max(seconds, 0), duration || 0);
    video.currentTime = clamped;
    setCurrent(clamped);
  };

  // ── Saving ────────────────────────────────────────────────────────────────
  const filenameFor = (suffix: string): string =>
    buildFilename({
      prefix: `${settings?.filenamePrefix ?? 'Capture'}${suffix}`,
      title: draft?.sourceTitle,
      url: draft?.sourceUrl,
      extension: 'webm',
    });

  const saveOriginal = async () => {
    if (!draft) return;
    setSaving(true);
    setError(null);
    try {
      await saveBlob(draft.blob, filenameFor(''));
      await deleteDraft(draft.id);
      show(t('saved'));
    } catch {
      show(t('saveFailed'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const saveTrimmed = async () => {
    const video = videoRef.current;
    if (!video || !draft) return;

    const controller = new AbortController();
    abortRef.current = controller;
    setExporting(true);
    setProgress(0);
    setError(null);

    const bridge = ensureBridge();
    // Mute playback during the export without muting what gets recorded.
    bridge?.setMonitoring(false);

    try {
      const blob = await exportTrimmed({
        video,
        startSeconds: trim.start,
        endSeconds: trim.end,
        mimeType: pickExportMimeType(draft.mimeType),
        audioTrack: bridge?.track ?? null,
        onProgress: setProgress,
        signal: controller.signal,
      });
      await saveBlob(blob, filenameFor('_trimmed'));
      show(t('saved'));
    } catch (cause) {
      if (!controller.signal.aborted) {
        setError(cause instanceof Error ? cause.message : String(cause));
        show(t('exportFailed'), 'error');
      }
    } finally {
      bridge?.setMonitoring(true);
      abortRef.current = null;
      setExporting(false);
      setProgress(0);
    }
  };

  if (missing) {
    return (
      <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-3 p-6 text-center">
        <h1 className="text-lg font-semibold text-text">{t('draftMissing')}</h1>
        <p className="text-sm text-muted">{t('draftMissingHint')}</p>
      </main>
    );
  }

  if (!draft || !objectUrl) {
    return (
      <main className="flex min-h-screen items-center justify-center gap-2 text-sm text-muted">
        <Spinner /> {t('loading')}
      </main>
    );
  }

  const trimmedMs = Math.max(0, (trim.end - trim.start) * 1000);
  const untouched = trim.start === 0 && Math.abs(trim.end - duration) < 0.05;

  return (
    <div className="mx-auto flex min-h-screen max-w-5xl flex-col gap-4 p-4">
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="flex items-center gap-2 text-sm font-semibold text-text">
          <img src="/icon/32.png" alt="" width={18} height={18} className="rounded" />
          {t('studioTitle')}
        </h1>
        <p className="flex-1 truncate text-xs text-muted">
          {formatDuration(draft.durationMs)} · {formatBytes(draft.blob.size)} ·{' '}
          {draft.hasAudio ? t('audioTrack') : t('noAudioTrack')}
        </p>
      </header>

      <div className="overflow-hidden rounded-xl border border-border bg-black">
        <video
          ref={videoRef}
          src={objectUrl}
          onLoadedMetadata={() => void onLoadedMetadata()}
          playsInline
          className="mx-auto block max-h-[55vh] w-full object-contain"
        />
      </div>

      <Timeline
        duration={duration}
        current={current}
        trim={trim}
        disabled={exporting || !seekable}
        onSeek={seek}
        onTrim={setTrim}
      />

      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={togglePlay} disabled={exporting || duration === 0 || !seekable}>
          {playing ? <IconPause /> : <IconPlay />} {t('playPause')}
        </Button>

        <div className="flex items-center gap-2 text-xs text-muted">
          <Button
            size="sm"
            onClick={() => setTrim((v) => ({ ...v, start: Math.min(current, v.end - 0.1) }))}
            disabled={exporting || !seekable}
          >
            {t('setTrimStart')}
          </Button>
          <Button
            size="sm"
            onClick={() => setTrim((v) => ({ ...v, end: Math.max(current, v.start + 0.1) }))}
            disabled={exporting || !seekable}
          >
            {t('setTrimEnd')}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setTrim({ start: 0, end: duration })}
            disabled={exporting || untouched || !seekable}
          >
            {t('resetTrim')}
          </Button>
        </div>

        <p className="ml-auto text-xs text-muted">
          {t('trimmedLength')}: <span className="tabular-nums text-text">{formatDurationPrecise(trimmedMs)}</span>
        </p>
      </div>

      {error ? <Notice tone="error">{error}</Notice> : null}

      {seekable ? (
        <Notice>{t('exportRealtimeNotice')}</Notice>
      ) : (
        <Notice tone="warning" title={t('trimUnavailable')}>
          {t('trimUnavailableHint')}
        </Notice>
      )}

      {exporting ? (
        <div className="flex items-center gap-3 rounded-lg border border-border bg-surface p-3">
          <Spinner className="text-accent" />
          <div className="flex-1">
            <p className="text-xs text-text">{t('exporting', Math.round(progress * 100))}</p>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-border">
              <div
                className="h-full rounded-full bg-accent transition-[width] duration-200"
                style={{ width: `${Math.round(progress * 100)}%` }}
              />
            </div>
          </div>
          <Button size="sm" onClick={() => abortRef.current?.abort()}>
            {t('exportCancel')}
          </Button>
        </div>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <Button onClick={() => void saveOriginal()} disabled={saving || exporting}>
          {saving ? <Spinner className="h-4 w-4" /> : <IconDownload />} {t('saveOriginal')}
        </Button>
        <Button
          variant="primary"
          onClick={() => void saveTrimmed()}
          disabled={exporting || saving || untouched || trimmedMs < 100 || !seekable}
        >
          <IconScissors /> {t('saveTrimmed')}
        </Button>
      </div>

      {toast ? <Toast message={toast.message} tone={toast.tone} /> : null}
    </div>
  );
}

/** Scrubber with draggable in/out points. */
function Timeline({
  duration,
  current,
  trim,
  disabled,
  onSeek,
  onTrim,
}: {
  duration: number;
  current: number;
  trim: { start: number; end: number };
  disabled: boolean;
  onSeek: (seconds: number) => void;
  onTrim: (next: { start: number; end: number }) => void;
}) {
  const { t } = useI18n();
  const trackRef = useRef<HTMLDivElement>(null);
  const dragging = useRef<Handle | null>(null);

  const secondsAt = (clientX: number): number => {
    const track = trackRef.current;
    if (!track || duration === 0) return 0;
    const box = track.getBoundingClientRect();
    return Math.min(Math.max((clientX - box.left) / box.width, 0), 1) * duration;
  };

  const apply = (handle: Handle, clientX: number) => {
    const seconds = secondsAt(clientX);
    if (handle === 'playhead') {
      onSeek(seconds);
      return;
    }
    // Handles may not cross; keep a tenth of a second between them.
    if (handle === 'start') onTrim({ ...trim, start: Math.min(seconds, trim.end - 0.1) });
    else onTrim({ ...trim, end: Math.max(seconds, trim.start + 0.1) });
  };

  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      if (!dragging.current) return;
      apply(dragging.current, event.clientX);
    };
    const onUp = () => {
      dragging.current = null;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  });

  const percent = (seconds: number): string =>
    `${duration === 0 ? 0 : (seconds / duration) * 100}%`;

  const grab = (handle: Handle) => (event: React.PointerEvent) => {
    if (disabled) return;
    event.preventDefault();
    // The handles sit inside the track, which also listens for a pointer down
    // to scrub. Without this, grabbing a handle would bubble up and be
    // reinterpreted as a seek, and the handle would never move.
    event.stopPropagation();
    dragging.current = handle;
    apply(handle, event.clientX);
  };

  return (
    <div className={cx('select-none', disabled && 'pointer-events-none opacity-60')}>
      <div
        ref={trackRef}
        onPointerDown={grab('playhead')}
        className="relative h-12 cursor-pointer rounded-lg border border-border bg-surface-2"
      >
        {/* Everything outside the trim range is dimmed. */}
        <div
          className="absolute inset-y-0 left-0 rounded-l-lg bg-bg/70"
          style={{ width: percent(trim.start) }}
        />
        <div
          className="absolute inset-y-0 right-0 rounded-r-lg bg-bg/70"
          style={{ left: percent(trim.end) }}
        />
        <div
          className="absolute inset-y-0 border-x-2 border-accent bg-accent/10"
          style={{ left: percent(trim.start), width: percent(trim.end - trim.start) }}
        />

        <div
          className="absolute inset-y-0 w-0.5 bg-text"
          style={{ left: percent(current) }}
          aria-hidden
        />

        <button
          type="button"
          aria-label={t('trimStart')}
          onPointerDown={grab('start')}
          className="absolute top-1/2 h-7 w-3 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize rounded bg-accent"
          style={{ left: percent(trim.start) }}
        />
        <button
          type="button"
          aria-label={t('trimEnd')}
          onPointerDown={grab('end')}
          className="absolute top-1/2 h-7 w-3 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize rounded bg-accent"
          style={{ left: percent(trim.end) }}
        />
      </div>

      <div className="mt-1 flex justify-between text-[11px] tabular-nums text-muted">
        <span>
          {t('trimStart')} {formatDurationPrecise(trim.start * 1000)}
        </span>
        <span>{formatDurationPrecise(current * 1000)}</span>
        <span>
          {t('trimEnd')} {formatDurationPrecise(trim.end * 1000)}
        </span>
      </div>
    </div>
  );
}
