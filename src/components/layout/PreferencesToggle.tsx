import React from 'react';
import { Languages, Moon, Sun } from 'lucide-react';
import { usePreferences } from '../../context/PreferencesContext';

/**
 * Language (Arabic/English) and theme (night/day) switcher.
 * Labels name the language you switch TO, in that language itself.
 */
export function PreferencesToggle({ compact = false }: { compact?: boolean }) {
  const { lang, setLang, theme, setTheme, t } = usePreferences();

  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}
        className="inline-flex items-center gap-1.5 rounded-lg border border-[#222834] bg-[#11141A] px-2.5 py-2 text-sm font-medium text-slate-300 transition-colors hover:bg-[#181D27] hover:text-slate-100"
        aria-label={t('Switch language')}
        title={t('Switch language')}
      >
        <Languages className="h-4 w-4" />
        {!compact && <span>{lang === 'ar' ? 'English' : 'العربية'}</span>}
      </button>
      <button
        type="button"
        onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
        className="inline-flex items-center gap-1.5 rounded-lg border border-[#222834] bg-[#11141A] px-2.5 py-2 text-sm font-medium text-slate-300 transition-colors hover:bg-[#181D27] hover:text-slate-100"
        aria-label={theme === 'dark' ? t('Day mode') : t('Night mode')}
        title={theme === 'dark' ? t('Day mode') : t('Night mode')}
      >
        {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        {!compact && <span>{theme === 'dark' ? t('Day mode') : t('Night mode')}</span>}
      </button>
    </div>
  );
}
