-- ============================================================================
-- PlayVault Admin — Initial PostgreSQL Schema, Constraints, Atomic RPCs & RLS
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Authorized Admin Allowlist (RBAC)
CREATE TABLE IF NOT EXISTS public.admin_users (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL DEFAULT 'admin' CHECK (role IN ('admin', 'super_admin')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Games Registry (Extensible without code changes)
CREATE TABLE IF NOT EXISTS public.games (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  slug TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Gaming Accounts (Encrypted credentials + game isolation)
CREATE TABLE IF NOT EXISTS public.gaming_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id UUID NOT NULL REFERENCES public.games(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  password_encrypted TEXT NOT NULL,
  backup_codes_encrypted TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_gaming_accounts_game_email UNIQUE (game_id, email)
);

-- 4. Normalized Customers Directory
CREATE TABLE IF NOT EXISTS public.customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  normalized_name TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Active Slot Assignments (Max 6 slots per account)
CREATE TABLE IF NOT EXISTS public.assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES public.gaming_accounts(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  platform TEXT NOT NULL CHECK (platform IN ('PS5', 'PS4')),
  account_type TEXT NOT NULL CHECK (account_type IN ('primary', 'secondary', 'offline')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_account_platform_type UNIQUE (account_id, platform, account_type)
);

-- 6. Append-Only Assignment & Account Audit Trail
CREATE TABLE IF NOT EXISTS public.assignment_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID REFERENCES public.gaming_accounts(id) ON DELETE SET NULL,
  account_email_snapshot TEXT NOT NULL,
  game_id UUID NOT NULL REFERENCES public.games(id) ON DELETE CASCADE,
  customer_id UUID REFERENCES public.customers(id) ON DELETE SET NULL,
  previous_customer_id UUID REFERENCES public.customers(id) ON DELETE SET NULL,
  platform TEXT CHECK (platform IN ('PS5', 'PS4')),
  account_type TEXT CHECK (account_type IN ('primary', 'secondary', 'offline')),
  action TEXT NOT NULL CHECK (
    action IN (
      'ACCOUNT_CREATED',
      'ACCOUNT_DELETED',
      'CREDENTIALS_UPDATED',
      'ASSIGNED',
      'REASSIGNED',
      'UNASSIGNED',
      'CSV_IMPORTED'
    )
  ),
  actor_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- Indexes for fast search, filtering, and pagination
-- ============================================================================
CREATE INDEX IF NOT EXISTS idx_gaming_accounts_game_id ON public.gaming_accounts(game_id);
CREATE INDEX IF NOT EXISTS idx_gaming_accounts_email ON public.gaming_accounts(LOWER(email));
CREATE INDEX IF NOT EXISTS idx_customers_normalized_name ON public.customers(normalized_name);
CREATE INDEX IF NOT EXISTS idx_assignments_account_id ON public.assignments(account_id);
CREATE INDEX IF NOT EXISTS idx_assignments_customer_id ON public.assignments(customer_id);
CREATE INDEX IF NOT EXISTS idx_assignment_history_game_created ON public.assignment_history(game_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_assignment_history_account_id ON public.assignment_history(account_id);

-- ============================================================================
-- Updated-At Triggers & Append-Only Audit Protection
-- ============================================================================
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_gaming_accounts_updated_at ON public.gaming_accounts;
CREATE TRIGGER trg_gaming_accounts_updated_at
  BEFORE UPDATE ON public.gaming_accounts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_assignments_updated_at ON public.assignments;
CREATE TRIGGER trg_assignments_updated_at
  BEFORE UPDATE ON public.assignments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.prevent_history_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'assignment_history is append-only and cannot be modified or deleted';
END;
$$;

DROP TRIGGER IF EXISTS trg_assignment_history_immutable ON public.assignment_history;
CREATE TRIGGER trg_assignment_history_immutable
  BEFORE UPDATE OR DELETE ON public.assignment_history
  FOR EACH ROW EXECUTE FUNCTION public.prevent_history_mutation();

-- ============================================================================
-- Authorization Helper & Row Level Security (RLS)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.admin_users
    WHERE user_id = auth.uid()
  );
$$;

ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.games ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gaming_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assignment_history ENABLE ROW LEVEL SECURITY;

-- Admin Users: admins can read their own row
DROP POLICY IF EXISTS admin_users_self_read ON public.admin_users;
CREATE POLICY admin_users_self_read ON public.admin_users
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

-- Games
DROP POLICY IF EXISTS games_admin_all ON public.games;
CREATE POLICY games_admin_all ON public.games
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- Gaming Accounts
DROP POLICY IF EXISTS gaming_accounts_admin_all ON public.gaming_accounts;
CREATE POLICY gaming_accounts_admin_all ON public.gaming_accounts
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- Customers
DROP POLICY IF EXISTS customers_admin_all ON public.customers;
CREATE POLICY customers_admin_all ON public.customers
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- Assignments
DROP POLICY IF EXISTS assignments_admin_all ON public.assignments;
CREATE POLICY assignments_admin_all ON public.assignments
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- Assignment History (SELECT and INSERT only; UPDATE/DELETE blocked by trigger and RLS)
DROP POLICY IF EXISTS assignment_history_admin_select ON public.assignment_history;
CREATE POLICY assignment_history_admin_select ON public.assignment_history
  FOR SELECT TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS assignment_history_admin_insert ON public.assignment_history;
CREATE POLICY assignment_history_admin_insert ON public.assignment_history
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());

-- ============================================================================
-- Atomic Slot Assignment & Unassignment RPCs (Race-Condition Safe)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.assign_account_slot(
  p_account_id UUID,
  p_customer_name TEXT,
  p_platform TEXT,
  p_account_type TEXT,
  p_confirm_overwrite BOOLEAN DEFAULT FALSE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_account public.gaming_accounts%ROWTYPE;
  v_clean_name TEXT;
  v_normalized_name TEXT;
  v_customer_id UUID;
  v_existing_assignment public.assignments%ROWTYPE;
  v_prev_customer_name TEXT;
  v_action TEXT;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: admin access required';
  END IF;

  v_clean_name := REGEXP_REPLACE(TRIM(p_customer_name), '\s+', ' ', 'g');
  v_normalized_name := LOWER(v_clean_name);

  IF v_clean_name = '' THEN
    RAISE EXCEPTION 'Customer name cannot be empty';
  END IF;

  -- Row-level lock prevents concurrent slot overwrites
  SELECT * INTO v_account
  FROM public.gaming_accounts
  WHERE id = p_account_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Gaming account not found';
  END IF;

  -- Upsert normalized customer
  INSERT INTO public.customers (name, normalized_name)
  VALUES (v_clean_name, v_normalized_name)
  ON CONFLICT (normalized_name)
  DO UPDATE SET name = EXCLUDED.name
  RETURNING id INTO v_customer_id;

  -- Check existing slot occupancy
  SELECT * INTO v_existing_assignment
  FROM public.assignments
  WHERE account_id = p_account_id
    AND platform = p_platform
    AND account_type = p_account_type
  FOR UPDATE;

  IF FOUND THEN
    SELECT name INTO v_prev_customer_name
    FROM public.customers
    WHERE id = v_existing_assignment.customer_id;

    IF v_existing_assignment.customer_id = v_customer_id THEN
      RETURN jsonb_build_object(
        'status', 'NO_CHANGE',
        'message', 'Slot is already assigned to this customer'
      );
    END IF;

    IF NOT p_confirm_overwrite THEN
      RETURN jsonb_build_object(
        'status', 'OCCUPIED_CONFIRM_REQUIRED',
        'previous_customer_name', v_prev_customer_name
      );
    END IF;

    UPDATE public.assignments
    SET customer_id = v_customer_id, updated_at = NOW()
    WHERE id = v_existing_assignment.id;

    v_action := 'REASSIGNED';
  ELSE
    INSERT INTO public.assignments (account_id, customer_id, platform, account_type)
    VALUES (p_account_id, v_customer_id, p_platform, p_account_type);

    v_action := 'ASSIGNED';
  END IF;

  INSERT INTO public.assignment_history (
    account_id,
    account_email_snapshot,
    game_id,
    customer_id,
    previous_customer_id,
    platform,
    account_type,
    action,
    actor_user_id
  )
  VALUES (
    p_account_id,
    v_account.email,
    v_account.game_id,
    v_customer_id,
    v_existing_assignment.customer_id,
    p_platform,
    p_account_type,
    v_action,
    auth.uid()
  );

  RETURN jsonb_build_object(
    'status', 'SUCCESS',
    'action', v_action,
    'customer_id', v_customer_id,
    'customer_name', v_clean_name,
    'previous_customer_name', v_prev_customer_name
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.unassign_account_slot(
  p_account_id UUID,
  p_platform TEXT,
  p_account_type TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_account public.gaming_accounts%ROWTYPE;
  v_existing public.assignments%ROWTYPE;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: admin access required';
  END IF;

  SELECT * INTO v_account
  FROM public.gaming_accounts
  WHERE id = p_account_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Gaming account not found';
  END IF;

  SELECT * INTO v_existing
  FROM public.assignments
  WHERE account_id = p_account_id
    AND platform = p_platform
    AND account_type = p_account_type
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'NOT_FOUND');
  END IF;

  DELETE FROM public.assignments WHERE id = v_existing.id;

  INSERT INTO public.assignment_history (
    account_id,
    account_email_snapshot,
    game_id,
    customer_id,
    previous_customer_id,
    platform,
    account_type,
    action,
    actor_user_id
  )
  VALUES (
    p_account_id,
    v_account.email,
    v_account.game_id,
    NULL,
    v_existing.customer_id,
    p_platform,
    p_account_type,
    'UNASSIGNED',
    auth.uid()
  );

  RETURN jsonb_build_object('status', 'SUCCESS');
END;
$$;
