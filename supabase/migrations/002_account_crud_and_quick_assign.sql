-- ============================================================================
-- PlayVault Admin — Phase 4 & Phase 5: Account CRUD & Quick Assignment RPCs
-- ============================================================================

-- Ensure case-insensitive unique email per game
CREATE UNIQUE INDEX IF NOT EXISTS uq_gaming_accounts_game_email_lower
  ON public.gaming_accounts (game_id, LOWER(email));

-- Index to accelerate deterministic First-Available lookup (created_at ASC, id ASC)
CREATE INDEX IF NOT EXISTS idx_gaming_accounts_game_created_id
  ON public.gaming_accounts (game_id, created_at ASC, id ASC);

-- ----------------------------------------------------------------------------
-- 1. Create Gaming Account (accepts server-encrypted credentials only)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_gaming_account(
  p_game_id UUID,
  p_email TEXT,
  p_password_encrypted TEXT,
  p_backup_codes_encrypted TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean_email TEXT;
  v_account public.gaming_accounts%ROWTYPE;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: admin access required';
  END IF;

  v_clean_email := LOWER(TRIM(p_email));
  IF v_clean_email = '' OR v_clean_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' THEN
    RAISE EXCEPTION 'A valid account email is required';
  END IF;

  IF p_password_encrypted IS NULL OR TRIM(p_password_encrypted) = '' THEN
    RAISE EXCEPTION 'Encrypted password is required';
  END IF;

  IF p_backup_codes_encrypted IS NULL OR TRIM(p_backup_codes_encrypted) = '' THEN
    RAISE EXCEPTION 'Encrypted backup codes are required';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.games WHERE id = p_game_id) THEN
    RAISE EXCEPTION 'Selected game does not exist';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.gaming_accounts
    WHERE game_id = p_game_id AND LOWER(email) = v_clean_email
  ) THEN
    RAISE EXCEPTION 'An account with this email already exists in the selected game';
  END IF;

  INSERT INTO public.gaming_accounts (
    game_id,
    email,
    password_encrypted,
    backup_codes_encrypted
  )
  VALUES (
    p_game_id,
    v_clean_email,
    p_password_encrypted,
    p_backup_codes_encrypted
  )
  RETURNING * INTO v_account;

  INSERT INTO public.assignment_history (
    account_id,
    account_email_snapshot,
    game_id,
    action,
    actor_user_id
  )
  VALUES (
    v_account.id,
    v_account.email,
    v_account.game_id,
    'ACCOUNT_CREATED',
    auth.uid()
  );

  RETURN jsonb_build_object(
    'id', v_account.id,
    'game_id', v_account.game_id,
    'email', v_account.email,
    'created_at', v_account.created_at,
    'updated_at', v_account.updated_at
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 2. Update Gaming Account (partial safe update; preserves slot assignments)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.update_gaming_account(
  p_account_id UUID,
  p_email TEXT DEFAULT NULL,
  p_password_encrypted TEXT DEFAULT NULL,
  p_backup_codes_encrypted TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_existing public.gaming_accounts%ROWTYPE;
  v_updated public.gaming_accounts%ROWTYPE;
  v_next_email TEXT;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: admin access required';
  END IF;

  SELECT * INTO v_existing
  FROM public.gaming_accounts
  WHERE id = p_account_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Gaming account not found';
  END IF;

  IF p_email IS NOT NULL AND TRIM(p_email) <> '' THEN
    v_next_email := LOWER(TRIM(p_email));
    IF v_next_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' THEN
      RAISE EXCEPTION 'A valid account email is required';
    END IF;

    IF EXISTS (
      SELECT 1 FROM public.gaming_accounts
      WHERE game_id = v_existing.game_id
        AND LOWER(email) = v_next_email
        AND id <> p_account_id
    ) THEN
      RAISE EXCEPTION 'Another account with this email already exists in this game';
    END IF;
  ELSE
    v_next_email := v_existing.email;
  END IF;

  UPDATE public.gaming_accounts
  SET
    email = v_next_email,
    password_encrypted = COALESCE(NULLIF(TRIM(p_password_encrypted), ''), password_encrypted),
    backup_codes_encrypted = COALESCE(NULLIF(TRIM(p_backup_codes_encrypted), ''), backup_codes_encrypted)
  WHERE id = p_account_id
  RETURNING * INTO v_updated;

  INSERT INTO public.assignment_history (
    account_id,
    account_email_snapshot,
    game_id,
    action,
    actor_user_id
  )
  VALUES (
    v_updated.id,
    v_updated.email,
    v_updated.game_id,
    'CREDENTIALS_UPDATED',
    auth.uid()
  );

  RETURN jsonb_build_object(
    'id', v_updated.id,
    'game_id', v_updated.game_id,
    'email', v_updated.email,
    'created_at', v_updated.created_at,
    'updated_at', v_updated.updated_at
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 3. Safe Account Deletion (preserves assignment_history; guards active slots)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.delete_gaming_account(
  p_account_id UUID,
  p_force_unassign BOOLEAN DEFAULT FALSE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_account public.gaming_accounts%ROWTYPE;
  v_active_count INTEGER;
  v_assignment RECORD;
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

  SELECT COUNT(*) INTO v_active_count
  FROM public.assignments
  WHERE account_id = p_account_id;

  IF v_active_count > 0 AND NOT p_force_unassign THEN
    RETURN jsonb_build_object(
      'status', 'ACTIVE_ASSIGNMENTS_EXIST',
      'active_count', v_active_count
    );
  END IF;

  IF v_active_count > 0 THEN
    FOR v_assignment IN
      SELECT id, customer_id, platform, account_type
      FROM public.assignments
      WHERE account_id = p_account_id
      FOR UPDATE
    LOOP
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
        v_account.id,
        v_account.email,
        v_account.game_id,
        NULL,
        v_assignment.customer_id,
        v_assignment.platform,
        v_assignment.account_type,
        'UNASSIGNED',
        auth.uid()
      );
    END LOOP;

    DELETE FROM public.assignments WHERE account_id = p_account_id;
  END IF;

  INSERT INTO public.assignment_history (
    account_id,
    account_email_snapshot,
    game_id,
    action,
    actor_user_id
  )
  VALUES (
    v_account.id,
    v_account.email,
    v_account.game_id,
    'ACCOUNT_DELETED',
    auth.uid()
  );

  DELETE FROM public.gaming_accounts WHERE id = p_account_id;

  RETURN jsonb_build_object(
    'status', 'SUCCESS',
    'cleared_assignments', v_active_count
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 4. Phase 5: First Available Account Selection (Option B)
-- Deterministic ordering: created_at ASC, id ASC
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.find_first_available_account(
  p_game_id UUID,
  p_platform TEXT,
  p_account_type TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_candidate RECORD;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: admin access required';
  END IF;

  IF p_platform NOT IN ('PS5', 'PS4') THEN
    RAISE EXCEPTION 'Invalid platform';
  END IF;

  IF p_account_type NOT IN ('primary', 'secondary', 'offline') THEN
    RAISE EXCEPTION 'Invalid account type';
  END IF;

  SELECT
    ga.id,
    ga.game_id,
    ga.email,
    ga.created_at,
    ga.updated_at,
    (
      SELECT COUNT(*)
      FROM public.assignments a2
      WHERE a2.account_id = ga.id
    ) AS occupied_slots_count
  INTO v_candidate
  FROM public.gaming_accounts ga
  WHERE ga.game_id = p_game_id
    AND NOT EXISTS (
      SELECT 1
      FROM public.assignments a
      WHERE a.account_id = ga.id
        AND a.platform = p_platform
        AND a.account_type = p_account_type
    )
  ORDER BY ga.created_at ASC, ga.id ASC
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('found', FALSE);
  END IF;

  RETURN jsonb_build_object(
    'found', TRUE,
    'account', jsonb_build_object(
      'id', v_candidate.id,
      'game_id', v_candidate.game_id,
      'email', v_candidate.email,
      'occupied_slots_count', v_candidate.occupied_slots_count,
      'created_at', v_candidate.created_at,
      'updated_at', v_candidate.updated_at
    )
  );
END;
$$;
