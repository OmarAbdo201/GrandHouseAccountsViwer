-- ============================================================================
-- PlayVault Admin — Sequential Migration 007:
-- Remove Credential Encryption (plaintext credential columns, no Edge Functions)
-- Requires: 001-006 (already applied). Supersedes the previously prepared
--           007_security_grants.sql, which was never applied; its explicit
--           least-privilege grants are included at the end of this file.
--
-- What this does:
--   1. Renames gaming_accounts.password_encrypted     -> password
--      Renames gaming_accounts.backup_codes_encrypted -> backup_codes
--      Renaming preserves all existing rows, constraints, indexes,
--      triggers, RLS policies, assignments, and assignment history.
--      NOTE: values written by the old encryption system remain ciphertext
--      text in the renamed columns; they cannot be decrypted by the app
--      anymore and must be re-entered if any such accounts exist.
--   2. Recreates create/update/find-first/bulk-import RPCs against the
--      plaintext columns (bulk import now reads row keys
--      "password" / "backup_codes" instead of "*_encrypted").
--   3. Makes table/RPC privileges explicit and least-privilege:
--      anon/PUBLIC get nothing; authenticated is gated by the existing
--      RLS policies + is_admin() checks inside RPCs; service_role keeps
--      full access. No RLS policy is weakened.
--   Customer phone architecture (customers.phone_number, no validation)
--   is unchanged. Safe to re-run.
-- ============================================================================

-- 1. Rename credential columns (preserves data and all dependent objects)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'gaming_accounts'
      AND column_name = 'password_encrypted'
  ) THEN
    ALTER TABLE public.gaming_accounts RENAME COLUMN password_encrypted TO password;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'gaming_accounts'
      AND column_name = 'backup_codes_encrypted'
  ) THEN
    ALTER TABLE public.gaming_accounts RENAME COLUMN backup_codes_encrypted TO backup_codes;
  END IF;
END $$;

-- 2. Recreate the RPCs that referenced the encrypted columns.
--    Parameter names change (p_password / p_backup_codes), so drop first.
DROP FUNCTION IF EXISTS public.create_gaming_account(UUID, TEXT, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.update_gaming_account(UUID, TEXT, TEXT, TEXT);

CREATE OR REPLACE FUNCTION public.create_gaming_account(
  p_game_id UUID,
  p_email TEXT,
  p_password TEXT,
  p_backup_codes TEXT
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

  IF p_password IS NULL OR TRIM(p_password) = '' THEN
    RAISE EXCEPTION 'Password is required';
  END IF;

  IF p_backup_codes IS NULL OR TRIM(p_backup_codes) = '' THEN
    RAISE EXCEPTION 'Backup codes are required';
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
    password,
    backup_codes
  )
  VALUES (
    p_game_id,
    v_clean_email,
    p_password,
    p_backup_codes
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

CREATE OR REPLACE FUNCTION public.update_gaming_account(
  p_account_id UUID,
  p_email TEXT DEFAULT NULL,
  p_password TEXT DEFAULT NULL,
  p_backup_codes TEXT DEFAULT NULL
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
    password = COALESCE(NULLIF(TRIM(p_password), ''), password),
    backup_codes = COALESCE(NULLIF(TRIM(p_backup_codes), ''), backup_codes)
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
    ga.password,
    ga.backup_codes,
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
      'password', v_candidate.password,
      'backup_codes', v_candidate.backup_codes,
      'occupied_slots_count', v_candidate.occupied_slots_count,
      'created_at', v_candidate.created_at,
      'updated_at', v_candidate.updated_at
    )
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.bulk_import_gaming_accounts(
  p_game_id UUID,
  p_duplicate_policy TEXT,
  p_allow_slot_overwrite BOOLEAN DEFAULT FALSE,
  p_rows JSONB DEFAULT '[]'::JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row JSONB;
  v_row_number INTEGER;
  v_email TEXT;
  v_password TEXT;
  v_backup_codes TEXT;
  v_existing_account public.gaming_accounts%ROWTYPE;
  v_is_existing BOOLEAN;
  v_target_account_id UUID;
  v_slot RECORD;
  v_slot_raw TEXT;
  v_clean_customer TEXT;
  v_norm_customer TEXT;
  v_customer_id UUID;
  v_existing_assignment public.assignments%ROWTYPE;
  v_prev_customer_name TEXT;
  v_assignments_created INTEGER;
  v_row_created_customers INTEGER;
  v_row_conflicts JSONB;
  v_row_reason TEXT;
  v_results JSONB := '[]'::JSONB;
  v_imported_count INTEGER := 0;
  v_updated_count INTEGER := 0;
  v_skipped_count INTEGER := 0;
  v_rejected_count INTEGER := 0;
  v_failed_count INTEGER := 0;
  v_created_customers_count INTEGER := 0;
  v_total_assignments INTEGER := 0;
  v_all_conflicts JSONB := '[]'::JSONB;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: admin access required';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.games WHERE id = p_game_id) THEN
    RAISE EXCEPTION 'Target game does not exist';
  END IF;

  IF p_duplicate_policy NOT IN ('skip', 'update', 'error') THEN
    RAISE EXCEPTION 'Invalid duplicate policy: %', p_duplicate_policy;
  END IF;

  IF jsonb_typeof(p_rows) <> 'array' THEN
    RAISE EXCEPTION 'p_rows must be a JSON array';
  END IF;

  FOR v_row IN SELECT * FROM jsonb_array_elements(p_rows)
  LOOP
    -- Reset ALL row-scoped variables deterministically on every iteration
    v_row_number := 0;
    v_email := '';
    v_password := NULL;
    v_backup_codes := NULL;
    v_existing_account := NULL;
    v_is_existing := FALSE;
    v_target_account_id := NULL;
    v_customer_id := NULL;
    v_existing_assignment := NULL;
    v_prev_customer_name := NULL;
    v_slot_raw := NULL;
    v_clean_customer := NULL;
    v_norm_customer := NULL;
    v_assignments_created := 0;
    v_row_created_customers := 0;
    v_row_conflicts := '[]'::JSONB;
    v_row_reason := NULL;

    -- Per-row subtransaction guarantees atomic row behavior (no partial accounts, customers, slots, or history)
    BEGIN
      IF TRIM(COALESCE(v_row->>'row_number', '')) ~ '^[0-9]+$' THEN
        v_row_number := (v_row->>'row_number')::INTEGER;
      END IF;

      v_email := LOWER(TRIM(COALESCE(v_row->>'email', '')));
      v_password := NULLIF(TRIM(COALESCE(v_row->>'password', '')), '');
      v_backup_codes := NULLIF(TRIM(COALESCE(v_row->>'backup_codes', '')), '');

      IF v_email = '' OR v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' THEN
        v_rejected_count := v_rejected_count + 1;
        v_results := v_results || jsonb_build_array(
          jsonb_build_object(
            'row_number', v_row_number,
            'email', v_email,
            'status', 'rejected',
            'reason', 'Invalid or empty email address',
            'assignments_created', 0,
            'slot_conflicts', '[]'::JSONB
          )
        );
        CONTINUE;
      END IF;

      -- Serialize concurrent CSV imports targeting the same (game_id, email)
      PERFORM pg_advisory_xact_lock(
        hashtext('bulk_import_account:' || p_game_id::TEXT || ':' || v_email)
      );

      SELECT * INTO v_existing_account
      FROM public.gaming_accounts
      WHERE game_id = p_game_id
        AND LOWER(email) = v_email
      FOR UPDATE;

      v_is_existing := FOUND;

      IF v_is_existing THEN
        IF p_duplicate_policy = 'skip' THEN
          v_skipped_count := v_skipped_count + 1;
          v_results := v_results || jsonb_build_array(
            jsonb_build_object(
              'row_number', v_row_number,
              'email', v_email,
              'status', 'skipped',
              'reason', 'Existing account skipped per policy',
              'assignments_created', 0,
              'slot_conflicts', '[]'::JSONB
            )
          );
          CONTINUE;
        ELSIF p_duplicate_policy = 'error' THEN
          v_rejected_count := v_rejected_count + 1;
          v_results := v_results || jsonb_build_array(
            jsonb_build_object(
              'row_number', v_row_number,
              'email', v_email,
              'status', 'rejected',
              'reason', 'Account email already exists in the selected game',
              'assignments_created', 0,
              'slot_conflicts', '[]'::JSONB
            )
          );
          CONTINUE;
        ELSE
          -- Policy: update existing account credentials + fill open slots
          UPDATE public.gaming_accounts
          SET
            password = COALESCE(v_password, password),
            backup_codes = COALESCE(v_backup_codes, backup_codes)
          WHERE id = v_existing_account.id;

          v_target_account_id := v_existing_account.id;

          INSERT INTO public.assignment_history (
            account_id,
            account_email_snapshot,
            game_id,
            action,
            actor_user_id
          )
          VALUES (
            v_target_account_id,
            v_email,
            p_game_id,
            'CREDENTIALS_UPDATED',
            auth.uid()
          );
        END IF;
      ELSE
        IF v_password IS NULL OR v_backup_codes IS NULL THEN
          RAISE EXCEPTION 'Password and backup codes are required for new accounts';
        END IF;

        INSERT INTO public.gaming_accounts (
          game_id,
          email,
          password,
          backup_codes
        )
        VALUES (
          p_game_id,
          v_email,
          v_password,
          v_backup_codes
        )
        RETURNING id INTO v_target_account_id;

        INSERT INTO public.assignment_history (
          account_id,
          account_email_snapshot,
          game_id,
          action,
          actor_user_id
        )
        VALUES (
          v_target_account_id,
          v_email,
          p_game_id,
          'CSV_IMPORTED',
          auth.uid()
        );
      END IF;

      -- Process all 6 PlayStation slots deterministically
      FOR v_slot IN
        SELECT * FROM (
          VALUES
            ('ps5_primary_account_name', 'PS5', 'primary'),
            ('ps5_secondary_account_name', 'PS5', 'secondary'),
            ('ps5_offline_account_name', 'PS5', 'offline'),
            ('ps4_primary_account_name', 'PS4', 'primary'),
            ('ps4_secondary_account_name', 'PS4', 'secondary'),
            ('ps4_offline_account_name', 'PS4', 'offline')
        ) AS s(slot_key, platform, account_type)
      LOOP
        v_customer_id := NULL;
        v_existing_assignment := NULL;
        v_prev_customer_name := NULL;
        v_slot_raw := COALESCE(v_row->'slots'->>v_slot.slot_key, '');
        v_clean_customer := REGEXP_REPLACE(TRIM(v_slot_raw), '\s+', ' ', 'g');

        IF v_clean_customer = '' THEN
          CONTINUE;
        END IF;

        IF CHAR_LENGTH(v_clean_customer) > 80 THEN
          RAISE EXCEPTION 'Customer name in % exceeds 80 characters', v_slot.slot_key;
        END IF;

        v_norm_customer := LOWER(v_clean_customer);

        -- Preserve existing customer record (name & phone_number) strictly untouched
        SELECT id INTO v_customer_id
        FROM public.customers
        WHERE normalized_name = v_norm_customer
        FOR UPDATE;

        IF NOT FOUND THEN
          INSERT INTO public.customers (name, normalized_name)
          VALUES (v_clean_customer, v_norm_customer)
          ON CONFLICT (normalized_name) DO NOTHING
          RETURNING id INTO v_customer_id;

          IF v_customer_id IS NULL THEN
            SELECT id INTO v_customer_id
            FROM public.customers
            WHERE normalized_name = v_norm_customer;
          ELSE
            v_row_created_customers := v_row_created_customers + 1;
          END IF;
        END IF;

        SELECT * INTO v_existing_assignment
        FROM public.assignments
        WHERE account_id = v_target_account_id
          AND platform = v_slot.platform
          AND account_type = v_slot.account_type
        FOR UPDATE;

        IF FOUND THEN
          IF v_existing_assignment.customer_id = v_customer_id THEN
            CONTINUE;
          END IF;

          SELECT name INTO v_prev_customer_name
          FROM public.customers
          WHERE id = v_existing_assignment.customer_id;

          IF NOT p_allow_slot_overwrite THEN
            v_row_conflicts := v_row_conflicts || jsonb_build_array(
              jsonb_build_object(
                'row_number', v_row_number,
                'email', v_email,
                'slot_key', v_slot.slot_key,
                'platform', v_slot.platform,
                'account_type', v_slot.account_type,
                'existing_customer', v_prev_customer_name,
                'incoming_customer', v_clean_customer
              )
            );
            CONTINUE;
          END IF;

          UPDATE public.assignments
          SET customer_id = v_customer_id, updated_at = NOW()
          WHERE id = v_existing_assignment.id;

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
            v_target_account_id,
            v_email,
            p_game_id,
            v_customer_id,
            v_existing_assignment.customer_id,
            v_slot.platform,
            v_slot.account_type,
            'REASSIGNED',
            auth.uid()
          );

          v_assignments_created := v_assignments_created + 1;
        ELSE
          INSERT INTO public.assignments (
            account_id,
            customer_id,
            platform,
            account_type
          )
          VALUES (
            v_target_account_id,
            v_customer_id,
            v_slot.platform,
            v_slot.account_type
          );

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
            v_target_account_id,
            v_email,
            p_game_id,
            v_customer_id,
            NULL,
            v_slot.platform,
            v_slot.account_type,
            'ASSIGNED',
            auth.uid()
          );

          v_assignments_created := v_assignments_created + 1;
        END IF;
      END LOOP;

      -- All SQL operations for this row succeeded; safely update aggregate counters
      v_created_customers_count := v_created_customers_count + v_row_created_customers;
      v_total_assignments := v_total_assignments + v_assignments_created;
      v_all_conflicts := v_all_conflicts || v_row_conflicts;

      IF jsonb_array_length(v_row_conflicts) > 0 THEN
        v_row_reason := jsonb_array_length(v_row_conflicts)::TEXT || ' conflicting occupied slot(s) preserved';
      END IF;

      IF v_is_existing THEN
        v_updated_count := v_updated_count + 1;
        v_results := v_results || jsonb_build_array(
          jsonb_build_object(
            'row_number', v_row_number,
            'email', v_email,
            'status', 'updated',
            'reason', v_row_reason,
            'assignments_created', v_assignments_created,
            'slot_conflicts', v_row_conflicts
          )
        );
      ELSE
        v_imported_count := v_imported_count + 1;
        v_results := v_results || jsonb_build_array(
          jsonb_build_object(
            'row_number', v_row_number,
            'email', v_email,
            'status', 'imported',
            'reason', v_row_reason,
            'assignments_created', v_assignments_created,
            'slot_conflicts', v_row_conflicts
          )
        );
      END IF;

    EXCEPTION WHEN OTHERS THEN
      v_failed_count := v_failed_count + 1;
      v_results := v_results || jsonb_build_array(
        jsonb_build_object(
          'row_number', v_row_number,
          'email', v_email,
          'status', 'error',
          'reason', COALESCE(NULLIF(TRIM(SQLERRM), ''), 'Row import failed and was rolled back'),
          'assignments_created', 0,
          'slot_conflicts', '[]'::JSONB
        )
      );
    END;
  END LOOP;

  RETURN jsonb_build_object(
    'imported_count', v_imported_count,
    'updated_count', v_updated_count,
    'skipped_count', v_skipped_count,
    'rejected_count', v_rejected_count,
    'failed_count', v_failed_count,
    'created_customers_count', v_created_customers_count,
    'assignments_created_count', v_total_assignments,
    'slot_conflicts', v_all_conflicts,
    'results', v_results
  );
END;
$$;

-- 3. Explicit least-privilege grants (RLS policies from 001 unchanged)
GRANT USAGE ON SCHEMA public TO authenticated, service_role;

REVOKE ALL ON TABLE
  public.admin_users,
  public.games,
  public.gaming_accounts,
  public.customers,
  public.assignments,
  public.assignment_history
FROM PUBLIC, anon;

GRANT SELECT ON TABLE public.admin_users TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.games,
  public.gaming_accounts,
  public.customers,
  public.assignments
TO authenticated;
GRANT SELECT, INSERT ON TABLE public.assignment_history TO authenticated;

GRANT ALL ON TABLE
  public.admin_users,
  public.games,
  public.gaming_accounts,
  public.customers,
  public.assignments,
  public.assignment_history
TO service_role;

REVOKE ALL ON FUNCTION
  public.is_admin(),
  public.assign_account_slot(UUID, TEXT, TEXT, TEXT, BOOLEAN, TEXT, BOOLEAN),
  public.unassign_account_slot(UUID, TEXT, TEXT),
  public.create_gaming_account(UUID, TEXT, TEXT, TEXT),
  public.update_gaming_account(UUID, TEXT, TEXT, TEXT),
  public.delete_gaming_account(UUID, BOOLEAN),
  public.find_first_available_account(UUID, TEXT, TEXT),
  public.normalize_game_slug(TEXT),
  public.resolve_or_create_game(TEXT),
  public.bulk_import_gaming_accounts(UUID, TEXT, BOOLEAN, JSONB)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
  public.is_admin(),
  public.assign_account_slot(UUID, TEXT, TEXT, TEXT, BOOLEAN, TEXT, BOOLEAN),
  public.unassign_account_slot(UUID, TEXT, TEXT),
  public.create_gaming_account(UUID, TEXT, TEXT, TEXT),
  public.update_gaming_account(UUID, TEXT, TEXT, TEXT),
  public.delete_gaming_account(UUID, BOOLEAN),
  public.find_first_available_account(UUID, TEXT, TEXT),
  public.normalize_game_slug(TEXT),
  public.resolve_or_create_game(TEXT),
  public.bulk_import_gaming_accounts(UUID, TEXT, BOOLEAN, JSONB)
TO authenticated, service_role;
