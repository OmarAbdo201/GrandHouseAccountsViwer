-- ============================================================================
-- PlayVault Admin — Sequential Migration 009:
-- Remove the private single-password access gate leftovers
-- Requires: 001-007 (008 may or may not have been applied; this is safe
-- either way and can be re-run).
--
-- The app now uses standard Supabase Auth email/password login.
-- This drops only the rate-limiting table created by migration 008,
-- together with its index and policies (dropped with the table).
-- admin_users, RLS policies, is_admin(), and all business data
-- (games, gaming_accounts, customers, assignments, history) are
-- untouched.
-- ============================================================================

DROP TABLE IF EXISTS public.private_access_attempts;
