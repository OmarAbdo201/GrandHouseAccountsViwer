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
