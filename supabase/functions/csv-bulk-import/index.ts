// Supabase Edge Function: Server-Side CSV Bulk Import with AES-256-GCM Encryption
// Supports automatic normalized game detection/creation via gameName or explicit gameId.
// Deploy via: supabase functions deploy csv-bulk-import
// Required Edge Function Secrets:
//   CREDENTIAL_ENCRYPTION_KEY (64-char hex 256-bit key)
//   SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface IncomingCsvImportRow {
  row_number: number;
  email: string;
  password: string;
  backup_codes: string;
  slots: {
    ps5_primary_account_name: string;
    ps5_secondary_account_name: string;
    ps5_offline_account_name: string;
    ps4_primary_account_name: string;
    ps4_secondary_account_name: string;
    ps4_offline_account_name: string;
  };
}

interface ResolvedGamePayload {
  id: string;
  name: string;
  slug: string;
  created_at: string;
  created: boolean;
}

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> {
  const buffer = new ArrayBuffer(hex.length / 2);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.substring(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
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
    ['encrypt']
  );
}

async function encryptText(plaintext: string, key: CryptoKey): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(12)));
  const encoded = new TextEncoder().encode(plaintext);
  const cipherBuffer = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoded);
  return `v1:${bytesToBase64(iv)}:${bytesToBase64(new Uint8Array(cipherBuffer))}`;
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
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

    // Verify caller JWT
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
    let gameId = typeof body.gameId === 'string' ? body.gameId.trim() : '';
    const gameName = typeof body.gameName === 'string' ? body.gameName.trim() : '';
    const duplicatePolicy = body.duplicatePolicy;
    const allowSlotOverwrite = Boolean(body.allowSlotOverwrite);
    const rows = Array.isArray(body.rows) ? (body.rows as IncomingCsvImportRow[]) : [];

    let resolvedGame: ResolvedGamePayload | null = null;

    if (!gameId && gameName) {
      const { data: gameData, error: gameError } = await userClient.rpc(
        'resolve_or_create_game',
        { p_name: gameName }
      );
      if (gameError || !gameData) {
        return new Response(
          JSON.stringify({
            error: gameError?.message || 'Unable to resolve or create target game.',
          }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
      resolvedGame = gameData as ResolvedGamePayload;
      gameId = resolvedGame.id;
    }

    if (!gameId) {
      return new Response(
        JSON.stringify({ error: 'Target gameId or gameName is required.' }),
        {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      );
    }

    if (!['skip', 'update', 'error'].includes(duplicatePolicy)) {
      return new Response(JSON.stringify({ error: 'Invalid duplicatePolicy' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (rows.length === 0 || rows.length > 250) {
      return new Response(
        JSON.stringify({ error: 'Batch must contain between 1 and 250 rows.' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const aesKey = await getAesKey();
    const preRejectedResults: Array<Record<string, unknown>> = [];
    const encryptedBatch: Array<Record<string, unknown>> = [];

    for (const row of rows) {
      const email = String(row.email ?? '').trim().toLowerCase();
      const password = String(row.password ?? '');
      const backupCodes = String(row.backup_codes ?? '');

      if (!email || !isValidEmail(email)) {
        preRejectedResults.push({
          row_number: row.row_number,
          email,
          status: 'rejected',
          reason: 'Invalid or empty email address',
          assignments_created: 0,
          slot_conflicts: [],
        });
        continue;
      }

      if (!password.trim() || !backupCodes.trim()) {
        preRejectedResults.push({
          row_number: row.row_number,
          email,
          status: 'rejected',
          reason: 'Password and backup codes are required',
          assignments_created: 0,
          slot_conflicts: [],
        });
        continue;
      }

      const passwordEncrypted = await encryptText(password, aesKey);
      const backupCodesEncrypted = await encryptText(backupCodes, aesKey);

      encryptedBatch.push({
        row_number: row.row_number,
        email,
        password_encrypted: passwordEncrypted,
        backup_codes_encrypted: backupCodesEncrypted,
        slots: {
          ps5_primary_account_name: String(row.slots?.ps5_primary_account_name ?? ''),
          ps5_secondary_account_name: String(row.slots?.ps5_secondary_account_name ?? ''),
          ps5_offline_account_name: String(row.slots?.ps5_offline_account_name ?? ''),
          ps4_primary_account_name: String(row.slots?.ps4_primary_account_name ?? ''),
          ps4_secondary_account_name: String(row.slots?.ps4_secondary_account_name ?? ''),
          ps4_offline_account_name: String(row.slots?.ps4_offline_account_name ?? ''),
        },
      });
    }

    let rpcSummary = {
      imported_count: 0,
      updated_count: 0,
      skipped_count: 0,
      rejected_count: 0,
      failed_count: 0,
      created_customers_count: 0,
      assignments_created_count: 0,
      slot_conflicts: [] as Array<Record<string, unknown>>,
      results: [] as Array<Record<string, unknown>>,
    };

    if (encryptedBatch.length > 0) {
      const { data, error: rpcError } = await userClient.rpc(
        'bulk_import_gaming_accounts',
        {
          p_game_id: gameId,
          p_duplicate_policy: duplicatePolicy,
          p_allow_slot_overwrite: allowSlotOverwrite,
          p_rows: encryptedBatch,
        }
      );

      if (rpcError) {
        return new Response(JSON.stringify({ error: rpcError.message }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      rpcSummary = data as typeof rpcSummary;
    }

    const combinedResults = [...preRejectedResults, ...rpcSummary.results].sort(
      (a, b) => Number(a.row_number ?? 0) - Number(b.row_number ?? 0)
    );

    return new Response(
      JSON.stringify({
        game: resolvedGame,
        imported_count: rpcSummary.imported_count,
        updated_count: rpcSummary.updated_count,
        skipped_count: rpcSummary.skipped_count,
        rejected_count: (rpcSummary.rejected_count ?? 0) + preRejectedResults.length,
        failed_count: rpcSummary.failed_count ?? 0,
        created_customers_count: rpcSummary.created_customers_count ?? 0,
        assignments_created_count: rpcSummary.assignments_created_count,
        slot_conflicts: rpcSummary.slot_conflicts,
        results: combinedResults,
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({
        error: err instanceof Error ? err.message : 'Bulk CSV import failed',
      }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
