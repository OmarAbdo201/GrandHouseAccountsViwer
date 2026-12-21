import { AR_TRANSLATIONS } from './translations';

export type Lang = 'ar' | 'en';
export type Theme = 'dark' | 'light';

export const LANG_STORAGE_KEY = 'grand-house-lang';
export const THEME_STORAGE_KEY = 'grand-house-theme';

// Pre-rename keys (Update 11: PlayVault -> Grand House). Read once as a
// fallback and migrated to the new keys so saved preferences survive.
const LEGACY_LANG_STORAGE_KEY = 'playvault-lang';
const LEGACY_THEME_STORAGE_KEY = 'playvault-theme';

function readStoredPreference(key: string, legacyKey: string): string | null {
  const current = localStorage.getItem(key);
  if (current !== null) return current;
  const legacy = localStorage.getItem(legacyKey);
  if (legacy !== null) {
    localStorage.setItem(key, legacy);
    localStorage.removeItem(legacyKey);
  }
  return legacy;
}

export function getStoredLang(): Lang {
  try {
    return readStoredPreference(LANG_STORAGE_KEY, LEGACY_LANG_STORAGE_KEY) === 'en' ? 'en' : 'ar';
  } catch {
    return 'ar';
  }
}

export function getStoredTheme(): Theme {
  try {
    return readStoredPreference(THEME_STORAGE_KEY, LEGACY_THEME_STORAGE_KEY) === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

export type TranslateVars = Record<string, string | number>;

/**
 * Translate an English UI string. Arabic is looked up in AR_TRANSLATIONS;
 * English (and any missing key) returns the source string. {name}
 * placeholders are replaced from vars in both languages.
 */
export function translate(lang: Lang, key: string, vars?: TranslateVars): string {
  let text = lang === 'ar' ? (AR_TRANSLATIONS[key] ?? key) : key;
  if (vars) {
    for (const [name, value] of Object.entries(vars)) {
      text = text.split(`{${name}}`).join(String(value));
    }
  }
  return text;
}

/** For non-React code (services, validators): uses the stored language. */
export function translateStored(key: string, vars?: TranslateVars): string {
  return translate(getStoredLang(), key, vars);
}
