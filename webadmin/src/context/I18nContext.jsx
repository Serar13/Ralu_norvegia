import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  getTranslations,
  LANGUAGES,
  languageCode,
  translate,
  translateDay,
  translateCategory,
  translateOrderStatus,
  translateWeek,
} from '../lib/i18n.js';

const STORAGE_KEY = 'webadmin.language';
const I18nContext = createContext(null);

export function I18nProvider({ children }) {
  const [language, setLanguage] = useState(() => {
    if (typeof window === 'undefined') return 'no';
    const saved = window.localStorage.getItem(STORAGE_KEY);
    return LANGUAGES.some((item) => item.value === saved) ? saved : 'no';
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(STORAGE_KEY, language);
    document.documentElement.lang = language;
    document.title = translate(language, 'appTitle');
  }, [language]);

  const value = useMemo(
    () => ({
      language,
      setLanguage,
      languages: LANGUAGES,
      locale: languageCode(language),
      messages: getTranslations(language),
      t: (key, vars) => translate(language, key, vars),
      categoryLabel: (category) => translateCategory(language, category),
      orderStatusLabel: (status) => translateOrderStatus(language, status),
      weekLabel: (week) => translateWeek(language, week),
      dayLabel: (day) => translateDay(language, day),
    }),
    [language],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used within an I18nProvider');
  return ctx;
}
