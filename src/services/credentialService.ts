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

const inFlightFieldRequests = new Map<string, Promise<string>>();

function assertSupabaseReady(): NonNullable<typeof supabase> {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error(
      'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.'
    );
  }
  return supabase;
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

  const client = assertSupabaseReady();
  const { data, error } = await client.functions.invoke<EncryptedCredentialsPayload>(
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

  const client = assertSupabaseReady();
  const cacheKey = `${accountId}:${field}`;
  const existingPromise = inFlightFieldRequests.get(cacheKey);
  if (existingPromise) {
    return existingPromise;
  }

  const requestPromise = (async () => {
    const { data, error } = await client.functions.invoke<Partial<DecryptedCredentials>>(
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
 * Fetches decrypted credentials exclusively from the server-side Edge Function.
 */
export async function decryptAccountCredentials(
  accountId: string
): Promise<DecryptedCredentials> {
  const client = assertSupabaseReady();

  const { data, error } = await client.functions.invoke<DecryptedCredentials>(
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

  if (
    !data ||
    typeof data.password !== 'string' ||
    typeof data.backup_codes !== 'string'
  ) {
    throw new Error('Invalid credential payload returned from server.');
  }

  return data;
}
