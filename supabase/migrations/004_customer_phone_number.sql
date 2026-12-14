-- ============================================================================
-- PlayVault Admin — Sequential Migration 004:
-- Customer Phone Number + Phone-Aware Atomic Slot Assignment
-- Requires: 001_initial_schema.sql, 002_account_crud_and_quick_assign.sql,
--           003_csv_bulk_import.sql
--
-- NOTE: This file was missing from the repository while 005/006 referenced it.
-- It is written to be idempotent, so it is safe to run whether or not an
-- earlier version of 004 was already applied to the hosted database, and it
-- restores the correct fresh-setup order: 001 -> 002 -> 003 -> 004 -> 005 -> 006.
--
-- Phone policy (explicit product decision):
--   - The phone number belongs to the customer, stored only in
--     public.customers.phone_number. There are no per-slot phone fields.
--   - NO phone validation and NO normalization in the database either:
--     the value is stored exactly as entered. The admin verifies numbers
--     manually before saving.
-- ============================================================================

-- 1. Phone number column on the customer record
ALTER TABLE public.customers
  ADD COLUMN IF NOT EXISTS phone_number TEXT;

-- 2. Phone-aware atomic slot assignment (replaces the 001 signature).
--    - Never overwrites an occupied slot without p_confirm_overwrite.
--    - Never overwrites a differing saved phone number without
--      p_confirm_phone_update; returns PHONE_UPDATE_CONFIRM_REQUIRED instead.
--    - Attaches the entered number when the customer has none saved yet.
--    - Preserves the existing customer display name.
CREATE OR REPLACE FUNCTION public.assign_account_slot(
  p_account_id UUID,
  p_customer_name TEXT,
  p_platform TEXT,
  p_account_type TEXT,
  p_confirm_overwrite BOOLEAN DEFAULT FALSE,
  p_customer_phone TEXT DEFAULT NULL,
  p_confirm_phone_update BOOLEAN DEFAULT FALSE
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
  v_customer public.customers%ROWTYPE;
  v_customer_found BOOLEAN := FALSE;
  v_existing_assignment public.assignments%ROWTYPE;
  v_assignment_found BOOLEAN := FALSE;
  v_prev_customer_name TEXT;
  v_action TEXT;
  v_phone_updated BOOLEAN := FALSE;
  v_final_phone TEXT;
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

  v_clean_name := REGEXP_REPLACE(TRIM(COALESCE(p_customer_name, '')), '\s+', ' ', 'g');
  v_normalized_name := LOWER(v_clean_name);

  IF v_clean_name = '' THEN
    RAISE EXCEPTION 'Customer name cannot be empty';
  END IF;

  IF CHAR_LENGTH(v_clean_name) > 80 THEN
    RAISE EXCEPTION 'Customer name must be 80 characters or fewer';
  END IF;

  -- Serialize concurrent assignments for the same customer so the phone
  -- conflict check and the customer upsert cannot race each other.
  PERFORM pg_advisory_xact_lock(hashtext('assign_customer:' || v_normalized_name));

  -- Row-level lock prevents concurrent slot overwrites
  SELECT * INTO v_account
  FROM public.gaming_accounts
  WHERE id = p_account_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Gaming account not found';
  END IF;

  SELECT * INTO v_customer
  FROM public.customers
  WHERE normalized_name = v_normalized_name
  FOR UPDATE;
  v_customer_found := FOUND;

  SELECT * INTO v_existing_assignment
  FROM public.assignments
  WHERE account_id = p_account_id
    AND platform = p_platform
    AND account_type = p_account_type
  FOR UPDATE;
  v_assignment_found := FOUND;

  -- Occupied by someone else: ask before touching anything (including phone).
  IF v_assignment_found
     AND (NOT v_customer_found OR v_existing_assignment.customer_id <> v_customer.id)
     AND NOT p_confirm_overwrite THEN
    SELECT name INTO v_prev_customer_name
    FROM public.customers
    WHERE id = v_existing_assignment.customer_id;

    RETURN jsonb_build_object(
      'status', 'OCCUPIED_CONFIRM_REQUIRED',
      'previous_customer_name', v_prev_customer_name
    );
  END IF;

  -- Differing saved phone: ask before overwriting it. Exact string
  -- comparison only; the entered value is never modified.
  IF v_customer_found
     AND p_customer_phone IS NOT NULL
     AND p_customer_phone <> ''
     AND v_customer.phone_number IS NOT NULL
     AND v_customer.phone_number <> ''
     AND v_customer.phone_number <> p_customer_phone
     AND NOT p_confirm_phone_update THEN
    RETURN jsonb_build_object(
      'status', 'PHONE_UPDATE_CONFIRM_REQUIRED',
      'customer_name', v_customer.name,
      'existing_phone_number', v_customer.phone_number,
      'incoming_phone_number', p_customer_phone
    );
  END IF;

  -- Resolve or create the customer, storing the phone exactly as entered.
  IF NOT v_customer_found THEN
    INSERT INTO public.customers (name, normalized_name, phone_number)
    VALUES (
      v_clean_name,
      v_normalized_name,
      CASE WHEN p_customer_phone = '' THEN NULL ELSE p_customer_phone END
    )
    ON CONFLICT (normalized_name) DO NOTHING
    RETURNING * INTO v_customer;

    IF v_customer.id IS NULL THEN
      SELECT * INTO v_customer
      FROM public.customers
      WHERE normalized_name = v_normalized_name
      FOR UPDATE;
    END IF;
  END IF;

  -- Attach a first number, or apply a confirmed number change.
  v_final_phone := v_customer.phone_number;
  IF p_customer_phone IS NOT NULL AND p_customer_phone <> '' THEN
    IF v_customer.phone_number IS NULL OR v_customer.phone_number = '' THEN
      UPDATE public.customers
      SET phone_number = p_customer_phone
      WHERE id = v_customer.id;
      v_final_phone := p_customer_phone;
      v_phone_updated := TRUE;
    ELSIF v_customer.phone_number <> p_customer_phone AND p_confirm_phone_update THEN
      UPDATE public.customers
      SET phone_number = p_customer_phone
      WHERE id = v_customer.id;
      v_final_phone := p_customer_phone;
      v_phone_updated := TRUE;
    END IF;
  END IF;

  -- Same customer already in this slot: nothing else to change.
  IF v_assignment_found AND v_existing_assignment.customer_id = v_customer.id THEN
    RETURN jsonb_build_object(
      'status', 'NO_CHANGE',
      'message', 'Slot is already assigned to this customer',
      'customer_id', v_customer.id,
      'customer_name', v_customer.name,
      'customer_phone', v_final_phone,
      'phone_updated', v_phone_updated
    );
  END IF;

  IF v_assignment_found THEN
    SELECT name INTO v_prev_customer_name
    FROM public.customers
    WHERE id = v_existing_assignment.customer_id;

    UPDATE public.assignments
    SET customer_id = v_customer.id, updated_at = NOW()
    WHERE id = v_existing_assignment.id;

    v_action := 'REASSIGNED';
  ELSE
    INSERT INTO public.assignments (account_id, customer_id, platform, account_type)
    VALUES (p_account_id, v_customer.id, p_platform, p_account_type);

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
    v_customer.id,
    CASE WHEN v_assignment_found THEN v_existing_assignment.customer_id ELSE NULL END,
    p_platform,
    p_account_type,
    v_action,
    auth.uid()
  );

  RETURN jsonb_build_object(
    'status', 'SUCCESS',
    'action', v_action,
    'customer_id', v_customer.id,
    'customer_name', v_customer.name,
    'customer_phone', v_final_phone,
    'phone_updated', v_phone_updated,
    'previous_customer_name', v_prev_customer_name
  );
END;
$$;

-- 3. Remove the old 001 overload so the phone-aware signature is the only
--    assign_account_slot, then lock execution down to authenticated users
--    (is_admin() is still enforced inside the function).
DROP FUNCTION IF EXISTS public.assign_account_slot(UUID, TEXT, TEXT, TEXT, BOOLEAN);

REVOKE ALL ON FUNCTION public.assign_account_slot(UUID, TEXT, TEXT, TEXT, BOOLEAN, TEXT, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.assign_account_slot(UUID, TEXT, TEXT, TEXT, BOOLEAN, TEXT, BOOLEAN) TO authenticated;
