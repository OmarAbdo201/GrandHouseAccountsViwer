export function maskSecret(value: string, visibleEndChars = 0): string {
  if (!value) return '••••••••••••';
  if (visibleEndChars <= 0 || value.length <= visibleEndChars) {
    return '••••••••••••';
  }
  return `••••••••${value.slice(-visibleEndChars)}`;
}

export function parseBackupCodes(raw: string): string[] {
  if (!raw.trim()) return [];
  return raw
    .split(/[;,\n|]+/)
    .map((code) => code.trim())
    .filter(Boolean);
}
