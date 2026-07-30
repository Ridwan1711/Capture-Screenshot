import { useState } from 'react';
import { browser } from 'wxt/browser';
import { formatDuration } from '@/lib/format';
import { sendMessage } from '@/lib/messaging';
import { elapsedMs, type CaptureMode, type RecordingSource } from '@/lib/types';
import { isRestrictedUrl } from '@/lib/urls';
import {
  Button,
  IconButton,
  ActionCard,
  Notice,
  Segmented,
  Spinner,
  Toggle,
  cx,
} from '@/ui/components';
import { useActiveTab, useRecordingState, useSettings, useTicker } from '@/ui/hooks';
import { useI18n } from '@/ui/i18n';
import type { MessageKey } from '@/lib/i18n';
import {
  IconElement,
  IconFullPage,
  IconMic,
  IconMonitor,
  IconPause,
  IconPlay,
  IconRecord,
  IconRegion,
  IconSettings,
  IconShield,
  IconSpeaker,
  IconStop,
  IconTab,
  IconVisible,
} from '@/ui/icons';

/** Recordings live in memory until stopped; nudge the user before it hurts (SOT §4.4). */
const LONG_RECORDING_MS = 30 * 60 * 1000;

/** Error codes the service worker returns, mapped to localised copy. */
const ERROR_MESSAGES: Record<string, MessageKey> = {
  ERR_RESTRICTED: 'restrictedPage',
  ERR_NO_TAB: 'captureFailed',
  ERR_BUSY: 'recordingFailed',
};

export function Popup() {
  const { t } = useI18n();
  const [settings, patchSettings] = useSettings();
  const recording = useRecordingState();
  const tab = useActiveTab();

  const [panel, setPanel] = useState<'screenshot' | 'record'>('screenshot');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Drives the running clock without the service worker having to stay awake.
  useTicker(recording.status === 'recording');

  const restricted = tab !== null && isRestrictedUrl(tab.url);
  const idle = recording.status === 'idle';

  // Narrowed once so the recording panel can be typed to the states it handles.
  const liveStatus =
    recording.status === 'recording' ||
    recording.status === 'paused' ||
    recording.status === 'processing'
      ? recording.status
      : null;

  const describe = (code: string): string => {
    const key = ERROR_MESSAGES[code];
    return key ? t(key) : code;
  };

  const capture = async (mode: CaptureMode) => {
    setBusy(true);
    setError(null);
    try {
      const result = await sendMessage('capture:run', { mode });
      if (!result.ok) {
        setError(describe(result.error));
        return;
      }
      // A cancelled selection returns no draft; leave the popup open.
      if (result.value.draftId) window.close();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  const startRecording = async () => {
    if (!settings) return;
    setBusy(true);
    setError(null);
    try {
      const result = await sendMessage('recording:start', {
        source: settings.defaultRecordingSource,
        mic: settings.micEnabled,
        systemAudio: settings.systemAudioEnabled,
      });
      if (!result.ok) setError(describe(result.error));
      else window.close();
    } finally {
      setBusy(false);
    }
  };

  const openOptions = (hash: '' | '#privacy' = '') => {
    void browser.tabs.create({ url: browser.runtime.getURL(`/options.html${hash}`) });
    window.close();
  };

  const elapsed = elapsedMs(recording);
  const tooLong = elapsed > LONG_RECORDING_MS;

  return (
    <div className="flex w-[340px] flex-col bg-bg">
      <header className="flex items-center gap-2 border-b border-border px-3 py-2.5">
        <img src="/icon/32.png" alt="" width={20} height={20} className="rounded" />
        <h1 className="flex-1 text-sm font-semibold text-text">Capture</h1>
        <IconButton label={t('openPrivacy')} onClick={() => openOptions('#privacy')}>
          <IconShield />
        </IconButton>
        <IconButton label={t('openSettings')} onClick={() => openOptions()}>
          <IconSettings />
        </IconButton>
      </header>

      {liveStatus ? (
        <RecordingPanel
          status={liveStatus}
          elapsed={elapsed}
          tooLong={tooLong}
          onStop={() => void sendMessage('recording:stop', null)}
          onPause={() => void sendMessage('recording:pause', null)}
          onResume={() => void sendMessage('recording:resume', null)}
        />
      ) : (
        <>
          <div className="px-3 pt-3">
            <Segmented
              className="w-full [&>button]:flex-1"
              value={panel}
              onChange={setPanel}
              options={[
                { value: 'screenshot', label: t('tabScreenshot') },
                { value: 'record', label: t('tabRecord') },
              ]}
            />
          </div>

          <div className="flex flex-col gap-2 p-3">
            {restricted ? (
              <Notice tone="warning" title={t('restrictedPage')}>
                {t('restrictedPageHint')}
              </Notice>
            ) : null}

            {error ? <Notice tone="error">{error}</Notice> : null}
            {recording.error ? <Notice tone="error">{recording.error}</Notice> : null}

            {panel === 'screenshot' ? (
              <ScreenshotPanel disabled={restricted || busy} onCapture={capture} />
            ) : (
              <RecordPanel
                disabled={busy || !settings}
                restricted={restricted}
                source={settings?.defaultRecordingSource ?? 'tab'}
                mic={settings?.micEnabled ?? false}
                systemAudio={settings?.systemAudioEnabled ?? true}
                onSourceChange={(source) => void patchSettings({ defaultRecordingSource: source })}
                onMicChange={(micEnabled) => void patchSettings({ micEnabled })}
                onSystemAudioChange={(systemAudioEnabled) =>
                  void patchSettings({ systemAudioEnabled })
                }
                onStart={startRecording}
                starting={recording.status === 'starting'}
              />
            )}

            {busy && idle ? (
              <p className="flex items-center justify-center gap-2 py-1 text-xs text-muted">
                <Spinner className="h-3 w-3" />
                {t('capturing')}
              </p>
            ) : null}
          </div>
        </>
      )}
    </div>
  );
}

function ScreenshotPanel({
  disabled,
  onCapture,
}: {
  disabled: boolean;
  onCapture: (mode: CaptureMode) => void;
}) {
  const { t } = useI18n();

  const modes: { mode: CaptureMode; icon: React.ReactNode; title: MessageKey; hint: MessageKey }[] =
    [
      { mode: 'visible', icon: <IconVisible />, title: 'modeVisible', hint: 'modeVisibleHint' },
      { mode: 'fullpage', icon: <IconFullPage />, title: 'modeFullPage', hint: 'modeFullPageHint' },
      { mode: 'region', icon: <IconRegion />, title: 'modeRegion', hint: 'modeRegionHint' },
      { mode: 'element', icon: <IconElement />, title: 'modeElement', hint: 'modeElementHint' },
    ];

  return (
    <div className="flex flex-col gap-2">
      {modes.map(({ mode, icon, title, hint }) => (
        <ActionCard
          key={mode}
          icon={icon}
          title={t(title)}
          hint={t(hint)}
          disabled={disabled}
          onClick={() => onCapture(mode)}
        />
      ))}
    </div>
  );
}

function RecordPanel({
  disabled,
  restricted,
  source,
  mic,
  systemAudio,
  onSourceChange,
  onMicChange,
  onSystemAudioChange,
  onStart,
  starting,
}: {
  disabled: boolean;
  restricted: boolean;
  source: RecordingSource;
  mic: boolean;
  systemAudio: boolean;
  onSourceChange: (source: RecordingSource) => void;
  onMicChange: (value: boolean) => void;
  onSystemAudioChange: (value: boolean) => void;
  onStart: () => void;
  starting: boolean;
}) {
  const { t } = useI18n();

  // Recording a tab needs a capturable tab; recording a screen does not.
  const blocked = restricted && source === 'tab';

  return (
    <div className="flex flex-col gap-2">
      <div role="radiogroup" className="flex flex-col gap-2">
        <ActionCard
          icon={<IconTab />}
          title={t('sourceTab')}
          hint={t('sourceTabHint')}
          selected={source === 'tab'}
          onClick={() => onSourceChange('tab')}
        />
        <ActionCard
          icon={<IconMonitor />}
          title={t('sourceScreen')}
          hint={t('sourceScreenHint')}
          selected={source === 'screen'}
          onClick={() => onSourceChange('screen')}
        />
      </div>

      <div className="rounded-xl border border-border bg-surface p-1">
        <Toggle
          label={t('optionMic')}
          icon={<IconMic />}
          checked={mic}
          onChange={onMicChange}
        />
        <Toggle
          label={t('optionSystemAudio')}
          icon={<IconSpeaker />}
          checked={systemAudio}
          onChange={onSystemAudioChange}
        />
      </div>

      <Button
        variant="primary"
        className="w-full"
        disabled={disabled || blocked || starting}
        onClick={onStart}
      >
        {starting ? <Spinner className="h-4 w-4" /> : <IconRecord className="text-[15px]" />}
        {starting ? t('statusStarting') : t('startRecording')}
      </Button>
    </div>
  );
}

function RecordingPanel({
  status,
  elapsed,
  tooLong,
  onStop,
  onPause,
  onResume,
}: {
  status: 'recording' | 'paused' | 'processing';
  elapsed: number;
  tooLong: boolean;
  onStop: () => void;
  onPause: () => void;
  onResume: () => void;
}) {
  const { t } = useI18n();
  const processing = status === 'processing';

  return (
    <div className="flex flex-col gap-3 p-4">
      <div className="flex items-center gap-3">
        <span
          className={cx(
            'h-2.5 w-2.5 rounded-full',
            status === 'recording' ? 'animate-pulse bg-danger' : 'bg-muted',
          )}
        />
        <span className="flex-1 text-sm font-medium text-text">
          {processing
            ? t('statusProcessing')
            : status === 'paused'
              ? t('statusPaused')
              : t('statusRecording')}
        </span>
        <span className="font-mono text-lg tabular-nums text-text">{formatDuration(elapsed)}</span>
      </div>

      {tooLong && !processing ? <Notice tone="warning">{t('longRecordingWarning')}</Notice> : null}

      <div className="flex gap-2">
        {status === 'paused' ? (
          <Button className="flex-1" onClick={onResume} disabled={processing}>
            <IconPlay /> {t('resumeRecording')}
          </Button>
        ) : (
          <Button className="flex-1" onClick={onPause} disabled={processing}>
            <IconPause /> {t('pauseRecording')}
          </Button>
        )}
        <Button variant="danger" className="flex-1" onClick={onStop} disabled={processing}>
          {processing ? <Spinner className="h-4 w-4" /> : <IconStop />} {t('stopRecording')}
        </Button>
      </div>
    </div>
  );
}
