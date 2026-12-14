-- ============================================================================
-- PlayVault Admin — Sequential Migration 008:
-- Rate-limiting table for the private-access Edge Function
-- Requires: 001-007
--
-- Stores only a SHA-256 hash of the client IP, a success flag, and a
-- timestamp. No passwords or credentials are ever recorded.
-- RLS is enabled with NO policies and no grants to anon/authenticated,
-- so only the service role (used by the Edge Function) can access it.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.private_access_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ip_hash TEXT NOT NULL,
  success BOOLEAN NOT NULL,
  attempted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_private_access_attempts_ip_time
  ON public.private_access_attempts (ip_hash, attempted_at DESC);

ALTER TABLE public.private_access_attempts ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.private_access_attempts FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.private_access_attempts TO service_role;
