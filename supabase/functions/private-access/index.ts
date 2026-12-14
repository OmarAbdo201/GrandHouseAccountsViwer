// Supabase Edge Function: Private Single-Owner Access Gate
// The ONLY Edge Function in this project, used solely for authentication.
//
// Flow: the browser sends the single private access password here over
// HTTPS. It is verified server-side against a SHA-256 hash stored in
// Edge Function secrets (never in frontend code or VITE_ variables).
// On success, a real Supabase Auth session is minted for the owner
// account (admin generateLink + verifyOtp) and the session tokens are
// returned so the browser can call supabase.auth.setSession().
// RLS, admin_users, and is_admin() checks are unchanged and still apply.
//
// Required Edge Function secrets:
//   PRIVATE_ACCESS_PASSWORD_SHA256  (64-char hex SHA-256 of the password)
//   OWNER_EMAIL                     (email of the owner auth user, which
//                                    must also exist in public.admin_users)
// Auto-provided by Supabase: SUPABASE_URL, SUPABASE_ANON_KEY,
// SUPABASE_SERVICE_ROLE_KEY. Deploy with JWT verification DISABLED
// (--no-verify-jwt), because the caller has no session yet; this function
// performs its own password verification and rate limiting.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const MAX_FAILURES_PER_IP = 5;
const WINDOW_MINUTES = 15;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return json({ error: 'Method not allowed' }, 405);
  }

  try {
    const expectedHash = (Deno.env.get('PRIVATE_ACCESS_PASSWORD_SHA256') ?? '')
      .trim()
      .toLowerCase();
    const ownerEmail = (Deno.env.get('OWNER_EMAIL') ?? '').trim().toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(expectedHash) || !ownerEmail) {
      return json({ error: 'Private access is not configured.' }, 500);
    }

    const body = await req.json().catch(() => null);
    const password = typeof body?.password === 'string' ? body.password : '';
    if (!password || password.length > 256) {
      return json({ error: 'Incorrect password.' }, 401);
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // Rate limiting by hashed client IP (attempts table is service-role only)
    const forwardedFor = req.headers.get('x-forwarded-for') ?? '';
    const clientIp =
      req.headers.get('cf-connecting-ip') ??
      forwardedFor.split(',')[0]?.trim() ??
      'unknown';
    const ipHash = await sha256Hex(clientIp);
    const windowStart = new Date(Date.now() - WINDOW_MINUTES * 60_000).toISOString();

    const { count: recentFailures } = await adminClient
      .from('private_access_attempts')
      .select('id', { count: 'exact', head: true })
      .eq('ip_hash', ipHash)
      .eq('success', false)
      .gte('attempted_at', windowStart);

    if ((recentFailures ?? 0) >= MAX_FAILURES_PER_IP) {
      return json(
        { error: 'Too many failed attempts. Try again later.' },
        429
      );
    }

    const recordAttempt = async (success: boolean) => {
      await adminClient
        .from('private_access_attempts')
        .insert({ ip_hash: ipHash, success });
      // Opportunistic cleanup of old rows
      await adminClient
        .from('private_access_attempts')
        .delete()
        .lt('attempted_at', new Date(Date.now() - 7 * 24 * 3600_000).toISOString());
    };

    const candidateHash = await sha256Hex(password);
    if (!timingSafeEqual(candidateHash, expectedHash)) {
      await recordAttempt(false);
      // Small fixed delay to slow down guessing
      await new Promise((resolve) => setTimeout(resolve, 500));
      return json({ error: 'Incorrect password.' }, 401);
    }

    // The owner must already exist as an admin; never auto-create accounts.
    const { data: adminRow } = await adminClient
      .from('admin_users')
      .select('user_id')
      .eq('email', ownerEmail)
      .maybeSingle();
    if (!adminRow) {
      return json({ error: 'Private access is not configured.' }, 500);
    }

    // Mint a real Supabase Auth session for the owner (no email is sent).
    const { data: linkData, error: linkError } =
      await adminClient.auth.admin.generateLink({
        type: 'magiclink',
        email: ownerEmail,
      });
    const tokenHash = linkData?.properties?.hashed_token;
    if (linkError || !tokenHash) {
      return json({ error: 'Could not create a session.' }, 500);
    }

    const anonClient = createClient(supabaseUrl, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: sessionData, error: verifyError } =
      await anonClient.auth.verifyOtp({
        token_hash: tokenHash,
        type: 'magiclink',
      });
    if (verifyError || !sessionData.session) {
      return json({ error: 'Could not create a session.' }, 500);
    }

    await recordAttempt(true);
    return json({
      access_token: sessionData.session.access_token,
      refresh_token: sessionData.session.refresh_token,
    });
  } catch {
    return json({ error: 'Private access failed.' }, 500);
  }
});
