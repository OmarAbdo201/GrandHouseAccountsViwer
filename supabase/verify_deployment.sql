-- ============================================================================
-- Grand House Admin — Post-Deployment Verification (READ-ONLY)
-- Run in Supabase SQL Editor after applying migrations 001-007 (007 removes credential encryption).
-- Every statement is a SELECT; nothing is modified.
-- ============================================================================

-- 1. Expected: 6 rows (admin_users, assignment_history, assignments,
--    customers, games, gaming_accounts), rls_enabled = true for all.
SELECT c.relname AS table_name, c.relrowsecurity AS rls_enabled
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relkind = 'r'
ORDER BY c.relname;

-- 2. Expected: customers has a phone_number column of type text.
SELECT column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'customers'
ORDER BY ordinal_position;

-- 2b. Expected: gaming_accounts has plaintext password + backup_codes
--     columns and NO password_encrypted / backup_codes_encrypted columns.
SELECT column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'gaming_accounts'
ORDER BY ordinal_position;

-- 3. Expected: exactly one assign_account_slot, with 7 parameters including
--    p_customer_phone and p_confirm_phone_update. No 5-parameter overload.
SELECT p.proname AS function_name,
       pg_get_function_identity_arguments(p.oid) AS arguments,
       p.prosecdef AS security_definer
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN (
    'assign_account_slot', 'unassign_account_slot', 'create_gaming_account',
    'update_gaming_account', 'delete_gaming_account',
    'find_first_available_account', 'resolve_or_create_game',
    'bulk_import_gaming_accounts', 'normalize_game_slug', 'is_admin'
  )
ORDER BY p.proname, arguments;

-- 4. Expected: 7 RLS policies (see README_UPDATE.md).
SELECT tablename, policyname, cmd, roles
FROM pg_policies
WHERE schemaname = 'public'
ORDER BY tablename, policyname;

-- 5. Expected: anon has no table privileges; authenticated can
--    select/insert/update/delete the app tables (RLS still applies).
SELECT
  has_table_privilege('anon', 'public.customers', 'SELECT')          AS anon_can_read_customers,
  has_table_privilege('authenticated', 'public.customers', 'SELECT') AS auth_can_read_customers,
  has_table_privilege('authenticated', 'public.games', 'INSERT')     AS auth_can_insert_games,
  has_function_privilege('anon',
    'public.assign_account_slot(uuid,text,text,text,boolean,text,boolean)',
    'EXECUTE')                                                       AS anon_can_assign,
  has_function_privilege('authenticated',
    'public.assign_account_slot(uuid,text,text,text,boolean,text,boolean)',
    'EXECUTE')                                                       AS auth_can_assign;

-- 6. Expected: 3 triggers (2 updated-at + 1 history immutability).
SELECT DISTINCT trigger_name, event_object_table
FROM information_schema.triggers
WHERE trigger_schema = 'public'
ORDER BY trigger_name;

-- 7. Row counts. Expected right after initialization: all zero
--    (seed.sql is a template and inserts nothing).
SELECT
  (SELECT COUNT(*) FROM public.admin_users)        AS admin_users,
  (SELECT COUNT(*) FROM public.games)              AS games,
  (SELECT COUNT(*) FROM public.gaming_accounts)    AS gaming_accounts,
  (SELECT COUNT(*) FROM public.customers)          AS customers,
  (SELECT COUNT(*) FROM public.assignments)        AS assignments,
  (SELECT COUNT(*) FROM public.assignment_history) AS assignment_history;
