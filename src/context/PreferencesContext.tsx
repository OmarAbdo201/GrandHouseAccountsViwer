import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  getStoredLang,
  getStoredTheme,
  LANG_STORAGE_KEY,
  THEME_STORAGE_KEY,
  translate,
  type Lang,
  type Theme,
  type TranslateVars,
} from '../i18n/language';

interface PreferencesContextValue {
  lang: Lang;
  setLang: (lang: Lang) => void;
  theme: Theme;
  setTheme: (theme: Theme) => void;
  t: (key: string, vars?: TranslateVars) => string;
}

const PreferencesContext = createContext<PreferencesContextValue | null>(null);

export function PreferencesProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Lang>(getStoredLang);
  const [theme, setThemeState] = useState<Theme>(getStoredTheme);

  useEffect(() => {
    const root = document.documentElement;
    root.lang = lang;
    root.dir = lang === 'ar' ? 'rtl' : 'ltr';
    try {
      localStorage.setItem(LANG_STORAGE_KEY, lang);
    } catch {
      // storage unavailable; language still applies for this session
    }
  }, [lang]);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    root.classList.toggle('light', theme === 'light');
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // storage unavailable; theme still applies for this session
    }
  }, [theme]);

  const setLang = useCallback((next: Lang) => setLangState(next), []);
  const setTheme = useCallback((next: Theme) => setThemeState(next), []);
  const t = useCallback(
    (key: string, vars?: TranslateVars) => translate(lang, key, vars),
    [lang],
  );

  return (
    <PreferencesContext.Provider value={{ lang, setLang, theme, setTheme, t }}>
      {children}
    </PreferencesContext.Provider>
  );
}

export function usePreferences(): PreferencesContextValue {
  const ctx = useContext(PreferencesContext);
  if (!ctx) throw new Error('usePreferences must be used within PreferencesProvider');
  return ctx;
}
