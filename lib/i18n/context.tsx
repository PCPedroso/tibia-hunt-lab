'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
} from 'react';
import { DICTIONARIES } from './dictionaries';
import {
  LOCALE_OPTIONS,
  type LocaleId,
  type TranslationDictionary,
} from './types';

const LOCALE_STORAGE_KEY = 'thl-locale-v1';
const LOCALE_STORAGE_EVENT = 'thl-locale-storage';
const DEFAULT_LOCALE: LocaleId = 'pt-BR';

function subscribeLocale(onStoreChange: () => void) {
  window.addEventListener('storage', onStoreChange);
  window.addEventListener(LOCALE_STORAGE_EVENT, onStoreChange);
  return () => {
    window.removeEventListener('storage', onStoreChange);
    window.removeEventListener(LOCALE_STORAGE_EVENT, onStoreChange);
  };
}

function getLocaleSnapshot(): LocaleId {
  try {
    const raw = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    if (raw === 'pt-BR' || raw === 'en-US' || raw === 'es-ES') {
      return raw;
    }
  } catch {
    // Ignore storage read errors
  }
  return DEFAULT_LOCALE;
}

function getLocaleServerSnapshot(): LocaleId {
  return DEFAULT_LOCALE;
}

export function interpolate(
  template: string,
  params?: Record<string, string | number>,
): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_, key: string) =>
    params[key] !== undefined ? String(params[key]) : `{${key}}`,
  );
}

interface I18nContextValue {
  locale: LocaleId;
  setLocale: (next: LocaleId) => void;
  dict: TranslationDictionary;
  formatMsg: (
    template: string,
    params?: Record<string, string | number>,
  ) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const locale = useSyncExternalStore(
    subscribeLocale,
    getLocaleSnapshot,
    getLocaleServerSnapshot,
  );

  const setLocale = useCallback((next: LocaleId) => {
    try {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, next);
      window.dispatchEvent(new Event(LOCALE_STORAGE_EVENT));
    } catch {
      // Ignore quota errors
    }
  }, []);

  const dict = DICTIONARIES[locale];

  useEffect(() => {
    const opt = LOCALE_OPTIONS.find((o) => o.id === locale);
    document.documentElement.lang = opt?.htmlLang ?? 'pt-BR';
    document.title = dict.meta.title;
  }, [locale, dict.meta.title]);

  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      setLocale,
      dict,
      formatMsg: interpolate,
    }),
    [locale, setLocale, dict],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error('useI18n must be used within an I18nProvider');
  }
  return ctx;
}
