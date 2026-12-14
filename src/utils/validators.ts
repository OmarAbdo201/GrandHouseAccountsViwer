import { GamingAccount } from '../types';

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export function normalizeGameName(name: string): string {
  return name.trim().replace(/\s+/g, ' ');
}

export function toGameSlug(name: string): string {
  const clean = normalizeGameName(name).toLowerCase();
  if (!clean) return '';

  const ascii = clean.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  if (ascii) return ascii;

  const bytes = new TextEncoder().encode(clean);
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `g-${hex}`;
}

export function validateGameName(name: string): string | null {
  const trimmed = normalizeGameName(name);
  if (trimmed.length < 2) return 'Game name must be at least 2 characters.';
  if (trimmed.length > 60) return 'Game name must be 60 characters or fewer.';
  return null;
}

export function validateCustomerName(name: string): string | null {
  const trimmed = (name ?? '').trim().replace(/\s+/g, ' ');
  if (trimmed.length < 2) return 'Customer name must be at least 2 characters.';
  if (trimmed.length > 80) return 'Customer name must be 80 characters or fewer.';
  return null;
}

const ARABIC_DIGIT_MAP: Record<string, string> = {
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
  '۰': '0',
  '۱': '1',
  '۲': '2',
  '۳': '3',
  '۴': '4',
  '۵': '5',
  '۶': '6',
  '۷': '7',
  '۸': '8',
  '۹': '9',
};

const INVISIBLE_FORMAT_CHARS_RE = /[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]+/g;

/**
 * Normalizes valid Egyptian mobile numbers (+20 / 0020 / 20 / 01x, including
 * Arabic-Indic digits and formatting separators) into canonical 11-digit `01[0125]xxxxxxxx`.
 */
export function normalizeEgyptianPhoneNumber(raw: string): string {
  const converted = (raw ?? '')
    .replace(INVISIBLE_FORMAT_CHARS_RE, '')
    .trim()
    .replace(/[٠-٩۰-۹]/g, (ch) => ARABIC_DIGIT_MAP[ch] ?? ch)
    .replace(/[\s\-.()]+/g, '');

  if (/^\+201[0125]\d{8}$/.test(converted)) {
    return `0${converted.slice(3)}`;
  }
  if (/^00201[0125]\d{8}$/.test(converted)) {
    return `0${converted.slice(4)}`;
  }
  if (/^201[0125]\d{8}$/.test(converted)) {
    return `0${converted.slice(2)}`;
  }

  return converted;
}

export function isValidEgyptianPhoneNumber(raw: string): boolean {
  const normalized = normalizeEgyptianPhoneNumber(raw);
  return /^01[0125]\d{8}$/.test(normalized);
}

export function validateEgyptianPhoneNumber(
  raw: string,
  options: { required?: boolean } = { required: true }
): string | null {
  const cleaned = (raw ?? '').replace(INVISIBLE_FORMAT_CHARS_RE, '').trim();
  if (!cleaned) {
    return options.required
      ? 'Customer number is required (e.g. 01xxxxxxxxx).'
      : null;
  }

  const normalized = normalizeEgyptianPhoneNumber(cleaned);
  if (!/^01[0125]\d{8}$/.test(normalized)) {
    return 'Enter a valid Egyptian mobile number (11 digits starting with 010, 011, 012, or 015).';
  }

  return null;
}

export function validateAccountCreateInput(
  input: {
    gameId: string;
    email: string;
    password: string;
    backup_codes: string;
  },
  sameGameAccounts: GamingAccount[]
): string | null {
  if (!input.gameId) return 'Please select a game.';

  const email = input.email.trim().toLowerCase();
  if (!email) return 'Account email is required.';
  if (!isValidEmail(email)) return 'Please enter a valid email address.';

  if (sameGameAccounts.some((a) => a.email.trim().toLowerCase() === email)) {
    return 'An account with this email already exists in the selected game.';
  }

  if (!input.password.trim()) return 'Password is required.';
  if (input.password.trim().length < 6) {
    return 'Password must be at least 6 characters.';
  }

  if (!input.backup_codes.trim()) return 'Backup codes are required.';
  return null;
}

export function validateAccountUpdateInput(
  accountId: string,
  input: {
    email: string;
    password?: string;
    backup_codes?: string;
  },
  sameGameAccounts: GamingAccount[]
): string | null {
  const email = input.email.trim().toLowerCase();
  if (!email) return 'Account email is required.';
  if (!isValidEmail(email)) return 'Please enter a valid email address.';

  if (
    sameGameAccounts.some(
      (a) => a.id !== accountId && a.email.trim().toLowerCase() === email
    )
  ) {
    return 'Another account with this email already exists in the selected game.';
  }

  if (
    input.password &&
    input.password.trim().length > 0 &&
    input.password.trim().length < 6
  ) {
    return 'New password must be at least 6 characters.';
  }

  return null;
}
