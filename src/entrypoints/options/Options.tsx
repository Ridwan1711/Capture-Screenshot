import { useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import type { MessageKey } from '@/lib/i18n';
import { resetSettings } from '@/lib/settings';
import { Button, Field, Panel, Select, Slider, Toast, Toggle, cx, useToast } from '@/ui/components';
import { useSettings } from '@/ui/hooks';
import { useI18n } from '@/ui/i18n';
import { IconExternal, IconShield } from '@/ui/icons';

const SECTIONS = ['capture', 'recording', 'general', 'privacy'] as const;
type Section = (typeof SECTIONS)[number];

const SECTION_LABELS: Record<Section, MessageKey> = {
  capture: 'settingsCapture',
  recording: 'settingsRecording',
  general: 'settingsGeneral',
  privacy: 'settingsPrivacy',
};

const REPOSITORY_URL = 'https://github.com/Ridwan1711/Capture-Screenshot';

export function Options() {
  const { t } = useI18n();
  const { toast, show } = useToast();
  const [settings, patch] = useSettings();

  const [section, setSection] = useState<Section>(() => {
    const hash = window.location.hash.replace('#', '') as Section;
    return SECTIONS.includes(hash) ? hash : 'capture';
  });

  useEffect(() => {
    window.location.hash = section;
  }, [section]);

  const version = browser.runtime.getManifest().version;

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 p-6">
      <header className="flex items-center gap-3">
        <img src="/icon/48.png" alt="" width={32} height={32} className="rounded-lg" />
        <div>
          <h1 className="text-lg font-semibold text-text">{t('settingsTitle')}</h1>
          <p className="text-xs text-muted">{t('aboutVersion', version)}</p>
        </div>
      </header>

      <nav className="flex flex-wrap gap-1 border-b border-border">
        {SECTIONS.map((id) => (
          <button
            key={id}
            type="button"
            onClick={() => setSection(id)}
            className={cx(
              '-mb-px border-b-2 px-3 py-2 text-sm font-medium transition-colors',
              section === id
                ? 'border-accent text-text'
                : 'border-transparent text-muted hover:text-text',
            )}
          >
            {t(SECTION_LABELS[id])}
          </button>
        ))}
      </nav>

      {!settings ? (
        <p className="text-sm text-muted">{t('loading')}</p>
      ) : (
        <>
          {section === 'capture' ? (
            <Panel>
              <Field label={t('settingImageFormat')} hint={t('settingImageFormatHint')} htmlFor="format">
                <Select
                  id="format"
                  value={settings.imageFormat}
                  onChange={(imageFormat) => void patch({ imageFormat })}
                  options={[
                    { value: 'webp', label: 'WebP' },
                    { value: 'png', label: 'PNG' },
                  ]}
                />
              </Field>

              {settings.imageFormat === 'webp' ? (
                <Field label={t('settingWebpQuality')} htmlFor="quality">
                  <div className="flex w-52 items-center gap-3">
                    <Slider
                      id="quality"
                      value={Math.round(settings.webpQuality * 100)}
                      min={50}
                      max={100}
                      onChange={(value) => void patch({ webpQuality: value / 100 })}
                    />
                    <span className="w-10 text-right text-sm tabular-nums text-muted">
                      {Math.round(settings.webpQuality * 100)}%
                    </span>
                  </div>
                </Field>
              ) : null}

              <Field label={t('settingDestination')} htmlFor="destination">
                <Select
                  id="destination"
                  value={settings.captureDestination}
                  onChange={(captureDestination) => void patch({ captureDestination })}
                  options={[
                    { value: 'editor', label: t('destinationEditor') },
                    { value: 'download', label: t('destinationDownload') },
                    { value: 'clipboard', label: t('destinationClipboard') },
                  ]}
                />
              </Field>

              <Field label={t('settingFilenamePrefix')} htmlFor="prefix">
                <input
                  id="prefix"
                  value={settings.filenamePrefix}
                  maxLength={40}
                  onChange={(event) => void patch({ filenamePrefix: event.target.value })}
                  className="h-9 w-52 rounded-lg border border-border bg-surface px-2.5 text-sm text-text"
                />
              </Field>

              <Field label={t('settingHideSticky')} hint={t('settingHideStickyHint')}>
                <div className="w-44">
                  <Toggle
                    label=""
                    checked={settings.hideStickyOnFullPage}
                    onChange={(hideStickyOnFullPage) => void patch({ hideStickyOnFullPage })}
                  />
                </div>
              </Field>
            </Panel>
          ) : null}

          {section === 'recording' ? (
            <Panel>
              <Field label={t('settingRecordingSource')} htmlFor="source">
                <Select
                  id="source"
                  value={settings.defaultRecordingSource}
                  onChange={(defaultRecordingSource) => void patch({ defaultRecordingSource })}
                  options={[
                    { value: 'tab', label: t('sourceTab') },
                    { value: 'screen', label: t('sourceScreen') },
                  ]}
                />
              </Field>

              <Field label={t('optionMic')}>
                <div className="w-44">
                  <Toggle
                    label=""
                    checked={settings.micEnabled}
                    onChange={(micEnabled) => void patch({ micEnabled })}
                  />
                </div>
              </Field>

              <Field label={t('optionSystemAudio')}>
                <div className="w-44">
                  <Toggle
                    label=""
                    checked={settings.systemAudioEnabled}
                    onChange={(systemAudioEnabled) => void patch({ systemAudioEnabled })}
                  />
                </div>
              </Field>

              <Field
                label={t('settingCountdown')}
                hint={t('settingCountdownHint')}
                htmlFor="countdown"
              >
                <div className="flex w-52 items-center gap-3">
                  <Slider
                    id="countdown"
                    value={settings.countdownSeconds}
                    min={0}
                    max={10}
                    onChange={(countdownSeconds) => void patch({ countdownSeconds })}
                  />
                  <span className="w-12 text-right text-sm tabular-nums text-muted">
                    {settings.countdownSeconds === 0
                      ? t('countdownOff')
                      : t('seconds', settings.countdownSeconds)}
                  </span>
                </div>
              </Field>
            </Panel>
          ) : null}

          {section === 'general' ? (
            <Panel>
              <Field label={t('settingLanguage')} htmlFor="language">
                <Select
                  id="language"
                  value={settings.locale}
                  onChange={(locale) => void patch({ locale })}
                  options={[
                    { value: 'auto', label: t('languageAuto') },
                    { value: 'en', label: t('languageEn') },
                    { value: 'id', label: t('languageId') },
                  ]}
                />
              </Field>

              <Field label={t('settingShortcuts')} hint={t('settingShortcutsHint')}>
                <Button
                  onClick={() =>
                    void browser.tabs.create({ url: 'chrome://extensions/shortcuts' })
                  }
                >
                  <IconExternal /> {t('openShortcutSettings')}
                </Button>
              </Field>

              <Field label={t('aboutSource')} hint={t('aboutLicense')}>
                <Button onClick={() => void browser.tabs.create({ url: REPOSITORY_URL })}>
                  <IconExternal /> GitHub
                </Button>
              </Field>

              <Field label={t('resetSettings')}>
                <Button
                  variant="danger"
                  onClick={() =>
                    void resetSettings().then(() => show(t('settingsSaved')))
                  }
                >
                  {t('resetSettings')}
                </Button>
              </Field>
            </Panel>
          ) : null}

          {section === 'privacy' ? <PrivacyPolicy /> : null}
        </>
      )}

      {toast ? <Toast message={toast.message} tone={toast.tone} /> : null}
    </div>
  );
}

/**
 * The privacy disclosure required by SOT §5.3. It lives in the extension, not
 * on a website, because the extension has no website — and because a policy the
 * user can read offline matches a product that never goes online.
 */
function PrivacyPolicy() {
  const { t } = useI18n();

  const sections: { title: MessageKey; body: MessageKey }[] = [
    { title: 'privacyLocalTitle', body: 'privacyLocalBody' },
    { title: 'privacyStorageTitle', body: 'privacyStorageBody' },
    { title: 'privacySensitiveTitle', body: 'privacySensitiveBody' },
    { title: 'privacyNetworkTitle', body: 'privacyNetworkBody' },
  ];

  const permissions: MessageKey[] = [
    'privacyPermissionActiveTab',
    'privacyPermissionCapture',
    'privacyPermissionOffscreen',
    'privacyPermissionDownloads',
    'privacyPermissionStorage',
    'privacyPermissionClipboard',
  ];

  return (
    <Panel className="flex flex-col gap-5">
      <div className="flex items-start gap-3">
        <IconShield className="mt-0.5 shrink-0 text-xl text-accent" />
        <div>
          <h2 className="text-base font-semibold text-text">{t('privacyHeading')}</h2>
          <p className="mt-1 text-sm leading-relaxed text-muted">{t('privacyIntro')}</p>
        </div>
      </div>

      {sections.map(({ title, body }) => (
        <section key={title}>
          <h3 className="text-sm font-medium text-text">{t(title)}</h3>
          <p className="mt-1 max-w-prose text-sm leading-relaxed text-muted">{t(body)}</p>
        </section>
      ))}

      <section>
        <h3 className="text-sm font-medium text-text">{t('privacyPermissionsTitle')}</h3>
        <ul className="mt-2 flex flex-col gap-2">
          {permissions.map((key) => (
            <li key={key} className="max-w-prose text-sm leading-relaxed text-muted">
              {t(key)}
            </li>
          ))}
        </ul>
      </section>
    </Panel>
  );
}
