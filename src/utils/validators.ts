export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export function toGameSlug(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function validateGameName(name: string): string | null {
  const trimmed = name.trim();
  if (trimmed.length < 2) return 'Game name must be at least 2 characters.';
  if (trimmed.length > 60) return 'Game name must be 60 characters or fewer.';
  return null;
}
