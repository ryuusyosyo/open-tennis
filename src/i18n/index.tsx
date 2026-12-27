import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { en } from './locales/en';
import { ja } from './locales/ja';
import { zh, type TranslationDict } from './locales/zh';

export type Locale = 'zh' | 'ja' | 'en';

const LOCALE_STORAGE_KEY = 'open-tennis:locale:v1';

const DICTIONARIES: Record<Locale, TranslationDict> = {
  zh,
  ja,
  en,
};

const HTML_LANG_MAP: Record<Locale, string> = {
  zh: 'zh-CN',
  ja: 'ja',
  en: 'en',
};

type SectionKey = keyof TranslationDict;
export type TranslationKey = {
  [S in SectionKey]: `${S}.${Extract<keyof TranslationDict[S], string>}`;
}[SectionKey];

function detectInitialLocale(): Locale {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const saved = window.localStorage.getItem(LOCALE_STORAGE_KEY);
      if (saved === 'zh' || saved === 'ja' || saved === 'en') {
        return saved;
      }
    }
    if (typeof navigator !== 'undefined' && navigator.language) {
      const lang = navigator.language.toLowerCase();
      if (lang.startsWith('ja')) return 'ja';
      if (lang.startsWith('zh')) return 'zh';
      if (lang.startsWith('en')) return 'en';
    }
  } catch {
    // ignore storage/navigator errors
  }
  return 'zh';
}

export function translate(
  locale: Locale,
  key: TranslationKey,
  vars?: Record<string, string | number>
): string {
  const [section, field] = key.split('.') as [SectionKey, string];
  const dict = DICTIONARIES[locale] ?? DICTIONARIES.zh;
  const sectionObj = dict[section] as Record<string, string> | undefined;
  let text = sectionObj?.[field] ?? key;

  if (vars) {
    for (const [varName, value] of Object.entries(vars)) {
      text = text.replaceAll(`{${varName}}`, String(value));
    }
  }
  return text;
}

interface I18nContextValue {
  locale: Locale;
  setLocale: (next: Locale) => void;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export const I18nProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [locale, setLocaleState] = useState<Locale>(detectInitialLocale);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(LOCALE_STORAGE_KEY, next);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = HTML_LANG_MAP[locale];
      document.title = translate(locale, 'app.pageTitle');
    }
  }, [locale]);

  const t = useCallback(
    (key: TranslationKey, vars?: Record<string, string | number>) =>
      translate(locale, key, vars),
    [locale]
  );

  const value = useMemo<I18nContextValue>(
    () => ({ locale, setLocale, t }),
    [locale, setLocale, t]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
};

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error('useI18n must be used within an I18nProvider');
  }
  return ctx;
}
