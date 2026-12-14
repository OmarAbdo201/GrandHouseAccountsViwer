import { DEMO_ACCOUNTS } from '../config/games.config';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

export interface DecryptedCredentials {
  password: string;
  backup_codes: string;
}

/**
 * Fetches decrypted credentials exclusively from the server-side Edge Function
 * when Supabase is configured. In offline preview mode, returns deterministic
 * fictional demo values without storing any secrets in browser storage.
 */
export async function decryptAccountCredentials(
  accountId: string
): Promise<DecryptedCredentials> {
  if (!isSupabaseConfigured || !supabase) {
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
