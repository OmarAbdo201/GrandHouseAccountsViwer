import { isSupabaseConfigured, supabase } from '../lib/supabase';

export type CredentialField = 'password' | 'backup_codes';

export interface DecryptedCredentials {
  password: string;
  backup_codes: string;
}

export interface EncryptedCredentialsPayload {
  password_encrypted: string | null;
  backup_codes_encrypted: string | null;
}

/**
 * In-memory preview secrets used ONLY when Supabase env vars are not configured.
 * Kept strictly isolated inside credentialService (never stored in React Context,
 * localStorage, or sessionStorage).
 */
const OFFLINE_DEMO_BACKUP_CODES: Record<string, string> = {
  'acc-fc27-01': 'DEMO-1101; DEMO-1102; DEMO-1103; DEMO-1104',
  'acc-fc27-02': 'DEMO-2101; DEMO-2102; DEMO-2103; DEMO-2104',
  'acc-fc27-03': 'DEMO-3101; DEMO-3102; DEMO-3103; DEMO-3104',
  'acc-fc27-04': 'DEMO-4101; DEMO-4102; DEMO-4103; DEMO-4104',
  'acc-gtavi-01': 'DEMO-5101; DEMO-5102; DEMO-5103; DEMO-5104',
  'acc-gtavi-02': 'DEMO-6101; DEMO-6102; DEMO-6103; DEMO-6104',
  'acc-gtavi-03': 'DEMO-7101; DEMO-7102; DEMO-7103; DEMO-7104',
  'acc-gtavi-04': 'DEMO-8101; DEMO-8102; DEMO-8103; DEMO-8104',
  'acc-pes19-01': 'DEMO-9101; DEMO-9102; DEMO-9103; DEMO-9104',
  'acc-pes19-02': 'DEMO-9201; DEMO-9202; DEMO-9203; DEMO-9204',
  'acc-pes19-03': 'DEMO-9301; DEMO-9302; DEMO-9303; DEMO-9304',
  'acc-pes19-04': 'DEMO-9401; DEMO-9402; DEMO-9403; DEMO-9404',
};

const offlinePreviewSecrets = new Map<string, DecryptedCredentials>();
const inFlightFieldRequests = new Map<string, Promise<string>>();

function getOfflineDefaults(accountId: string): DecryptedCredentials {
  const suffix = accountId.slice(-2).toUpperCase();
  return {
    password: `DemoVault#${suffix}99!`,
    backup_codes:
      OFFLINE_DEMO_BACKUP_CODES[accountId] ?? 'DEMO-0001; DEMO-0002; DEMO-0003',
  };
}

export function setOfflinePreviewSecrets(
  accountId: string,
  secrets: Partial<DecryptedCredentials>
): void {
  if (isSupabaseConfigured) return;
  const current = offlinePreviewSecrets.get(accountId) ?? getOfflineDefaults(accountId);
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
 * Fetches a single decrypted credential field ('password' OR 'backup_codes')
 * independently from the server-side Edge Function with in-flight deduplication.
 */
export async function decryptAccountCredentialField(
  accountId: string,
  field: CredentialField
): Promise<string> {
  if (!accountId) {
    throw new Error('Missing account identifier.');
  }

  if (!isSupabaseConfigured || !supabase) {
    const stored = offlinePreviewSecrets.get(accountId) ?? getOfflineDefaults(accountId);
    return field === 'password' ? stored.password : stored.backup_codes;
  }

  const cacheKey = `${accountId}:${field}`;
  const existingPromise = inFlightFieldRequests.get(cacheKey);
  if (existingPromise) {
    return existingPromise;
  }

  const requestPromise = (async () => {
    const { data, error } = await supabase.functions.invoke<Partial<DecryptedCredentials>>(
      'credentials-crypto',
      {
        body: {
          action: 'decrypt',
          accountId,
          field,
        },
      }
    );

    if (error) {
      throw new Error(error.message || 'Failed to authorize credential reveal.');
    }

    const value = data?.[field];
    if (typeof value !== 'string' || value.length === 0) {
      throw new Error('Credential payload unavailable from server.');
    }

    return value;
  })().finally(() => {
    inFlightFieldRequests.delete(cacheKey);
  });

  inFlightFieldRequests.set(cacheKey, requestPromise);
  return requestPromise;
}

/**
 * Fetches decrypted credentials exclusively from the server-side Edge Function
 * when Supabase is configured.
 */
export async function decryptAccountCredentials(
  accountId: string
): Promise<DecryptedCredentials> {
  if (!isSupabaseConfigured || !supabase) {
    return offlinePreviewSecrets.get(accountId) ?? getOfflineDefaults(accountId);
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

  if (!data || typeof data.password !== 'string' || typeof data.backup_codes !== 'string') {
    throw new Error('Invalid credential payload returned from server.');
  }

  return data;
}
