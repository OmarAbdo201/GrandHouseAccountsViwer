-- ============================================================================
-- PlayVault Admin — Sequential Migration 006:
-- Corrective Repair for Auto-Game Resolution & CSV Bulk Import RPC
-- Requires: 001_initial_schema.sql, 002_account_crud_and_quick_assign.sql,
--           003_csv_bulk_import.sql, 004_customer_phone_number.sql,
--           005_auto_game_csv_import.sql
-- ============================================================================

-- 1. Deterministic game slug helper (matches frontend toGameSlug; immutable search_path)
CREATE OR REPLACE FUNCTION public.normalize_game_slug(p_name TEXT)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  v_clean TEXT;
  v_ascii TEXT;
BEGIN
  v_clean := LOWER(REGEXP_REPLACE(TRIM(COALESCE(p_name, '')), '\s+', ' ', 'g'));
  IF v_clean = '' THEN
    RETURN '';
  END IF;

  v_ascii := REGEXP_REPLACE(v_clean, '[^a-z0-9]+', '-', 'g');
  v_ascii := REGEXP_REPLACE(v_ascii, '^-+|-+$', '', 'g');

  IF v_ascii <> '' THEN
    RETURN v_ascii;
  END IF;

  -- Deterministic fallback for non-ASCII game titles (e.g. Arabic)
  RETURN 'g-' || ENCODE(CONVERT_TO(v_clean, 'UTF8'), 'hex');
END;
$$;

-- 2. Concurrency-safe, admin-only game resolver/creator
CREATE OR REPLACE FUNCTION public.resolve_or_create_game(p_name TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean_name TEXT;
  v_norm_name TEXT;
  v_slug TEXT;
  v_game public.games%ROWTYPE;
  v_created BOOLEAN := FALSE;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: admin access required';
  END IF;

  v_clean_name := REGEXP_REPLACE(TRIM(COALESCE(p_name, '')), '\s+', ' ', 'g');
  IF CHAR_LENGTH(v_clean_name) < 2 OR CHAR_LENGTH(v_clean_name) > 60 THEN
    RAISE EXCEPTION 'Detected game name must be between 2 and 60 characters';
  END IF;

  v_norm_name := LOWER(v_clean_name);
  v_slug := public.normalize_game_slug(v_clean_name);

  IF v_slug = '' THEN
    RAISE EXCEPTION 'Could not derive a valid slug for game name';
  END IF;

  -- Serialize concurrent requests targeting the same normalized game name or slug
  PERFORM pg_advisory_xact_lock(hashtext('resolve_game_slug:' || v_slug));
  PERFORM pg_advisory_xact_lock(hashtext('resolve_game_name:' || v_norm_name));

  SELECT * INTO v_game
  FROM public.games
  WHERE slug = v_slug
     OR LOWER(REGEXP_REPLACE(TRIM(name), '\s+', ' ', 'g')) = v_norm_name
  ORDER BY created_at ASC
  LIMIT 1;

  IF NOT FOUND THEN
    INSERT INTO public.games (name, slug)
    VALUES (v_clean_name, v_slug)
    ON CONFLICT DO NOTHING
    RETURNING * INTO v_game;

    IF FOUND THEN
      v_created := TRUE;
    ELSE
      SELECT * INTO v_game
      FROM public.games
      WHERE slug = v_slug
         OR LOWER(REGEXP_REPLACE(TRIM(name), '\s+', ' ', 'g')) = v_norm_name
      ORDER BY created_at ASC
      LIMIT 1;
    END IF;
  END IF;

  IF v_game.id IS NULL THEN
    RAISE EXCEPTION 'Unable to resolve or create target game';
  END IF;

  RETURN jsonb_build_object(
    'id', v_game.id,
    'name', v_game.name,
    'slug', v_game.slug,
    'created_at', v_game.created_at,
    'created', v_created
  );
END;
$$;

-- 3. Repaired CSV Bulk Import RPC:
--    - Resets all row-specific state and v_is_existing on every iteration
--    - Defers aggregate counter increments until row DB writes succeed cleanly
--      so per-row rollbacks never inflate created_customers_count or assignment counts
--    - Preserves existing customer name & phone_number during CSV import
--    - Reports partial slot conflicts consistently while preserving occupied slots
--    - Handles concurrent duplicate imports and duplicate customers safely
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
  v_password_encrypted TEXT;
  v_backup_codes_encrypted TEXT;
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
    v_password_encrypted := NULL;
    v_backup_codes_encrypted := NULL;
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
      v_password_encrypted := NULLIF(TRIM(COALESCE(v_row->>'password_encrypted', '')), '');
      v_backup_codes_encrypted := NULLIF(TRIM(COALESCE(v_row->>'backup_codes_encrypted', '')), '');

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
            password_encrypted = COALESCE(v_password_encrypted, password_encrypted),
            backup_codes_encrypted = COALESCE(v_backup_codes_encrypted, backup_codes_encrypted)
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
        IF v_password_encrypted IS NULL OR v_backup_codes_encrypted IS NULL THEN
          RAISE EXCEPTION 'Encrypted password and backup codes are required for new accounts';
        END IF;

        INSERT INTO public.gaming_accounts (
          game_id,
          email,
          password_encrypted,
          backup_codes_encrypted
        )
        VALUES (
          p_game_id,
          v_email,
          v_password_encrypted,
          v_backup_codes_encrypted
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

-- 4. Lock down RPC execution privileges strictly to authenticated users (is_admin() enforced inside RPCs)
REVOKE ALL ON FUNCTION public.normalize_game_slug(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.normalize_game_slug(TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.resolve_or_create_game(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resolve_or_create_game(TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.bulk_import_gaming_accounts(UUID, TEXT, BOOLEAN, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.bulk_import_gaming_accounts(UUID, TEXT, BOOLEAN, JSONB) TO authenticated;

REVOKE ALL ON FUNCTION public.assign_account_slot(UUID, TEXT, TEXT, TEXT, BOOLEAN, TEXT, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.assign_account_slot(UUID, TEXT, TEXT, TEXT, BOOLEAN, TEXT, BOOLEAN) TO authenticated;
