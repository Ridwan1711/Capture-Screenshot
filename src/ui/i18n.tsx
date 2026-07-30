import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { resolveLocale, translate, type Locale, type MessageKey } from '@/lib/i18n';
import { getSettings, watchSettings } from '@/lib/settings';

export type Translate = (key: MessageKey, ...substitutions: (string | number)[]) => string;

interface I18nValue {
  locale: Locale;
  t: Translate;
}

const I18nContext = createContext<I18nValue>({
  locale: 'en',
  t: (key, ...substitutions) => translate('en', key, substitutions),
});

/**
 * Resolves the active locale from settings and re-renders when the user
 * changes it, including from another extension page that is open at the time.
 */
export function I18nProvider({ children }: { children: ReactNode }): ReactNode {
  const [locale, setLocale] = useState<Locale>('en');

  useEffect(() => {
    let active = true;
    void getSettings().then((settings) => {
      if (active) setLocale(resolveLocale(settings.locale));
    });
    const unwatch = watchSettings((settings) => setLocale(resolveLocale(settings.locale)));
    return () => {
      active = false;
      unwatch();
    };
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const value = useMemo<I18nValue>(
    () => ({ locale, t: (key, ...substitutions) => translate(locale, key, substitutions) }),
    [locale],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  return useContext(I18nContext);
}
