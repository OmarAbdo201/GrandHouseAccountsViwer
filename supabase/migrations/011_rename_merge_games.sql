-- ============================================================================
-- Grand House Admin — Update 14: rename & merge games/packages
-- Run manually in the Supabase SQL Editor. Safe to re-run.
--
-- Why an RPC: gaming_accounts.game_id and assignment_history.game_id are
-- ON DELETE CASCADE, so merging must move accounts AND history to the target
-- before deleting the source, in one atomic transaction. A unique
-- (game_id, email) constraint means a merge that would duplicate an email is
-- refused up front with a clear message and nothing is changed.
-- ============================================================================

-- 1. assignment_history stays append-only, with ONE narrow exception:
--    merge_games may repoint game_id (and nothing else) while it runs.
CREATE OR REPLACE FUNCTION public.prevent_history_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'UPDATE'
     AND current_setting('app.allow_history_game_repoint', true) = 'on'
     AND NEW.id IS NOT DISTINCT FROM OLD.id
     AND NEW.account_id IS NOT DISTINCT FROM OLD.account_id
     AND NEW.account_email_snapshot IS NOT DISTINCT FROM OLD.account_email_snapshot
     AND NEW.customer_id IS NOT DISTINCT FROM OLD.customer_id
     AND NEW.previous_customer_id IS NOT DISTINCT FROM OLD.previous_customer_id
     AND NEW.platform IS NOT DISTINCT FROM OLD.platform
     AND NEW.account_type IS NOT DISTINCT FROM OLD.account_type
     AND NEW.action IS NOT DISTINCT FROM OLD.action
     AND NEW.actor_user_id IS NOT DISTINCT FROM OLD.actor_user_id
     AND NEW.created_at IS NOT DISTINCT FROM OLD.created_at
  THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'assignment_history is append-only and cannot be modified or deleted';
END;
$$;

-- 2. Rename a game/package (name + slug together, conflict-checked).
CREATE OR REPLACE FUNCTION public.rename_game(p_game_id UUID, p_new_name TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean_name TEXT;
  v_slug TEXT;
  v_game public.games%ROWTYPE;
  v_conflict public.games%ROWTYPE;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Only admins can rename games';
  END IF;

  v_clean_name := regexp_replace(trim(COALESCE(p_new_name, '')), '\s+', ' ', 'g');
  IF length(v_clean_name) < 2 OR length(v_clean_name) > 120 THEN
    RAISE EXCEPTION 'Game name must be between 2 and 120 characters';
  END IF;

  v_slug := public.normalize_game_slug(v_clean_name);
  IF v_slug = '' THEN
    RAISE EXCEPTION 'Could not derive a valid slug for game name';
  END IF;

  SELECT * INTO v_game FROM public.games WHERE id = p_game_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Game not found';
  END IF;

  SELECT * INTO v_conflict
  FROM public.games
  WHERE id <> p_game_id
    AND (lower(name) = lower(v_clean_name) OR slug = v_slug)
  LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION 'GAME_NAME_EXISTS:%', v_conflict.name;
  END IF;

  UPDATE public.games
  SET name = v_clean_name, slug = v_slug
  WHERE id = p_game_id
  RETURNING * INTO v_game;

  RETURN jsonb_build_object(
    'id', v_game.id,
    'name', v_game.name,
    'slug', v_game.slug,
    'created_at', v_game.created_at
  );
END;
$$;

-- 3. Merge one game/package into another, atomically.
CREATE OR REPLACE FUNCTION public.merge_games(p_source_id UUID, p_target_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_source public.games%ROWTYPE;
  v_target public.games%ROWTYPE;
  v_conflicts INTEGER;
  v_moved_accounts INTEGER;
  v_moved_history INTEGER;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Only admins can merge games';
  END IF;

  IF p_source_id IS NULL OR p_target_id IS NULL OR p_source_id = p_target_id THEN
    RAISE EXCEPTION 'Choose two different games to merge';
  END IF;

  SELECT * INTO v_source FROM public.games WHERE id = p_source_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Source game not found';
  END IF;
  SELECT * INTO v_target FROM public.games WHERE id = p_target_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target game not found';
  END IF;

  -- Refuse up front if the same account email exists on both sides;
  -- nothing has been changed yet at this point.
  SELECT count(*) INTO v_conflicts
  FROM public.gaming_accounts s
  JOIN public.gaming_accounts t
    ON t.game_id = p_target_id AND lower(t.email) = lower(s.email)
  WHERE s.game_id = p_source_id;
  IF v_conflicts > 0 THEN
    RAISE EXCEPTION 'MERGE_EMAIL_CONFLICT:%', v_conflicts;
  END IF;

  PERFORM set_config('app.allow_history_game_repoint', 'on', true);

  UPDATE public.gaming_accounts
  SET game_id = p_target_id
  WHERE game_id = p_source_id;
  GET DIAGNOSTICS v_moved_accounts = ROW_COUNT;

  UPDATE public.assignment_history
  SET game_id = p_target_id
  WHERE game_id = p_source_id;
  GET DIAGNOSTICS v_moved_history = ROW_COUNT;

  DELETE FROM public.games WHERE id = p_source_id;

  RETURN jsonb_build_object(
    'source_name', v_source.name,
    'target_id', v_target.id,
    'target_name', v_target.name,
    'moved_accounts', v_moved_accounts,
    'moved_history', v_moved_history
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rename_game(UUID, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.merge_games(UUID, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rename_game(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.merge_games(UUID, UUID) TO authenticated;
