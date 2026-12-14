-- ============================================================================
-- PlayVault Admin — Sequential Migration 010:
-- Every Supabase Auth user automatically becomes an admin
-- Requires: 001-007 (009 recommended; independent of 008)
--
-- A trigger on auth.users inserts each new auth user into
-- public.admin_users, and existing auth users are backfilled.
-- No manual admin_users insert is needed anymore.
--
-- IMPORTANT: because every auth user becomes an admin, public sign-ups
-- MUST stay disabled in Supabase Dashboard (Authentication -> Sign In /
-- Providers -> "Allow new users to sign up" = OFF), so accounts can only
-- be created manually by you in the Dashboard.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.admin_users (user_id, email, role)
  VALUES (NEW.id, NEW.email, 'admin')
  ON CONFLICT (user_id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created_make_admin ON auth.users;
CREATE TRIGGER on_auth_user_created_make_admin
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_auth_user();

-- Backfill: make all existing auth users admins too
INSERT INTO public.admin_users (user_id, email, role)
SELECT id, email, 'admin'
FROM auth.users
WHERE email IS NOT NULL
ON CONFLICT (user_id) DO NOTHING;
