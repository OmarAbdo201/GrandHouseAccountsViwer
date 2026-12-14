// Supabase Edge Function: AES-256-GCM Server-Side Credential Encryption & Decryption
// Deploy via: supabase functions deploy credentials-crypto
// Required Edge Function Secrets:
//   CREDENTIAL_ENCRYPTION_KEY (64-char hex 256-bit key)
//   SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function hexToBytes(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.substring(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function bytesToBase64(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes));
}

function base64ToBytes(b64: string): Uint8Array {
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

async function getAesKey(): Promise<CryptoKey> {
  const hexKey = Deno.env.get('CREDENTIAL_ENCRYPTION_KEY') ?? '';
  if (!/^[0-9a-fA-F]{64}$/.test(hexKey)) {
    throw new Error('Server encryption key is not configured as a 64-char hex string.');
  }
  return crypto.subtle.importKey(
    'raw',
    hexToBytes(hexKey),
    { name: 'AES-GCM' },
    false,
    ['encrypt', 'decrypt']
  );
}

async function encryptText(plaintext: string, key: CryptoKey): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plaintext);
  const cipherBuffer = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoded);
  return `v1:${bytesToBase64(iv)}:${bytesToBase64(new Uint8Array(cipherBuffer))}`;
}

async function decryptText(payload: string, key: CryptoKey): Promise<string> {
  const parts = payload.split(':');
  if (parts.length !== 3 || parts[0] !== 'v1') {
    throw new Error('Unsupported ciphertext format');
  }
  const iv = base64ToBytes(parts[1]);
  const ciphertext = base64ToBytes(parts[2]);
  const plainBuffer = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ciphertext);
  return new TextDecoder().decode(plainBuffer);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Missing Authorization header' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    // Verify caller identity via user JWT
    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const {
      data: { user },
      error: authError,
    } = await userClient.auth.getUser();

    if (authError || !user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Verify admin allowlist via service role client
    const adminClient = createClient(supabaseUrl, serviceRoleKey);
    const { data: adminRow } = await adminClient
      .from('admin_users')
      .select('user_id')
      .eq('user_id', user.id)
      .maybeSingle();

    if (!adminRow) {
      return new Response(JSON.stringify({ error: 'Forbidden: admin access required' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const body = await req.json();
    const aesKey = await getAesKey();

    if (body.action === 'encrypt') {
      const rawPassword = typeof body.password === 'string' ? body.password : '';
      const rawBackupCodes = typeof body.backup_codes === 'string' ? body.backup_codes : '';

      if (!rawPassword.trim() && !rawBackupCodes.trim()) {
        return new Response(
          JSON.stringify({ error: 'At least one non-empty credential field is required.' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      const passwordEncrypted = rawPassword.trim()
        ? await encryptText(rawPassword, aesKey)
        : null;
      const backupCodesEncrypted = rawBackupCodes.trim()
        ? await encryptText(rawBackupCodes, aesKey)
        : null;

      return new Response(
        JSON.stringify({
          password_encrypted: passwordEncrypted,
          backup_codes_encrypted: backupCodesEncrypted,
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (body.action === 'decrypt' && typeof body.accountId === 'string' && body.accountId.trim()) {
      const requestedField = body.field;
      if (
        requestedField !== undefined &&
        requestedField !== 'password' &&
        requestedField !== 'backup_codes'
      ) {
        return new Response(JSON.stringify({ error: 'Invalid credential field' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const selectColumns =
        requestedField === 'password'
          ? 'password_encrypted'
          : requestedField === 'backup_codes'
          ? 'backup_codes_encrypted'
          : 'password_encrypted, backup_codes_encrypted';

      const { data: account, error: fetchError } = await adminClient
        .from('gaming_accounts')
        .select(selectColumns)
        .eq('id', body.accountId.trim())
        .single();

      if (fetchError || !account) {
        return new Response(JSON.stringify({ error: 'Account not found' }), {
          status: 404,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      if (requestedField === 'password') {
        const password = await decryptText(
          (account as { password_encrypted: string }).password_encrypted,
          aesKey
        );
        return new Response(JSON.stringify({ password }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      if (requestedField === 'backup_codes') {
        const backup_codes = await decryptText(
          (account as { backup_codes_encrypted: string }).backup_codes_encrypted,
          aesKey
        );
        return new Response(JSON.stringify({ backup_codes }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const fullRow = account as {
        password_encrypted: string;
        backup_codes_encrypted: string;
      };
      const password = await decryptText(fullRow.password_encrypted, aesKey);
      const backup_codes = await decryptText(fullRow.backup_codes_encrypted, aesKey);

      return new Response(JSON.stringify({ password, backup_codes }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ error: 'Invalid action' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : 'Internal server error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
