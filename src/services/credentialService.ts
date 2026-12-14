import { DEMO_ACCOUNTS } from '../config/games.config';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

export interface DecryptedCredentials {
  password: string;
  backup_codes: string;
}

export interface EncryptedCredentialsPayload {
  password_encrypted: string | null;
  backup_codes_encrypted: string | null;
}

/**
 * In-memory preview store used ONLY when Supabase env vars are not configured.
 * Never written to localStorage or sessionStorage.
 */
const offlinePreviewSecrets = new Map<string, DecryptedCredentials>();

export function setOfflinePreviewSecrets(
  accountId: string,
  secrets: Partial<DecryptedCredentials>
): void {
  if (isSupabaseConfigured) return;
  const current = offlinePreviewSecrets.get(accountId) ?? {
    password: `DemoVault#${accountId.slice(-2).toUpperCase()}99!`,
    backup_codes:
      DEMO_ACCOUNTS.find((a) => a.id === accountId)?.backup_codes ??
      'DEMO-0001; DEMO-0002; DEMO-0003',
  };
  offlinePreviewSecrets.set(accountId, {
    password: secrets.password?.trim() ? secrets.password : current.password,
    backup_codes: secrets.backup_codes?.trim()
      ? secrets.backup_codes
      : current.backup_codes,
  });
}

export function clearOfflinePreviewSecrets(accountId: string): void {
  offlinePreviewSecrets.delete(accountId);
}

/**
 * Encrypts sensitive gaming credentials strictly on the server via the
 * credentials-crypto Edge Function before writing to PostgreSQL.
 */
export async function encryptAccountCredentials(input: {
  password?: string;
  backup_codes?: string;
}): Promise<EncryptedCredentialsPayload> {
  const hasPassword = Boolean(input.password && input.password.trim().length > 0);
  const hasBackupCodes = Boolean(
    input.backup_codes && input.backup_codes.trim().length > 0
  );

  if (!hasPassword && !hasBackupCodes) {
    return { password_encrypted: null, backup_codes_encrypted: null };
  }

  if (!isSupabaseConfigured || !supabase) {
    return {
      password_encrypted: hasPassword ? 'OFFLINE_ENCRYPTED_PASSWORD' : null,
      backup_codes_encrypted: hasBackupCodes ? 'OFFLINE_ENCRYPTED_BACKUP_CODES' : null,
    };
  }

  const { data, error } = await supabase.functions.invoke<EncryptedCredentialsPayload>(
    'credentials-crypto',
    {
      body: {
        action: 'encrypt',
        password: hasPassword ? input.password : undefined,
        backup_codes: hasBackupCodes ? input.backup_codes : undefined,
      },
    }
  );

  if (error) {
    throw new Error(error.message || 'Server-side credential encryption failed.');
  }

  if (!data) {
    throw new Error('Empty response from credential encryption service.');
  }

  return data;
}

/**
 * Fetches decrypted credentials exclusively from the server-side Edge Function
 * when Supabase is configured.
 */
export async function decryptAccountCredentials(
  accountId: string
): Promise<DecryptedCredentials> {
  if (!isSupabaseConfigured || !supabase) {
    const stored = offlinePreviewSecrets.get(accountId);
    if (stored) return stored;

    const demoAccount = DEMO_ACCOUNTS.find((a) => a.id === accountId);
    const suffix = accountId.slice(-2).toUpperCase();
    return {
      password: `DemoVault#${suffix}99!`,
      backup_codes: demoAccount?.backup_codes ?? 'DEMO-0001; DEMO-0002; DEMO-0003',
    };
  }

  const { data, error } = await supabase.functions.invoke<DecryptedCredentials>(
    'credentials-crypto',
    {
      body: {
        action: 'decrypt',
        accountId,
      },
    }
  );

  if (error) {
    throw new Error(error.message || 'Failed to decrypt credentials on server.');
  }

  if (!data || typeof data.password !== 'string') {
    throw new Error('Invalid credential payload returned from server.');
  }

  return data;
}
