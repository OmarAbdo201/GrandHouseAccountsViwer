-- Update 15: separate packages from single games.
-- is_package: NULL = automatic (name contains '+'), true/false = manual
-- choice made in Settings, which always wins over the automatic rule.
-- Idempotent: safe to run more than once. Existing rows stay NULL so the
-- automatic '+' rule classifies them; manual moves store true/false.

ALTER TABLE public.games
  ADD COLUMN IF NOT EXISTS is_package boolean;

COMMENT ON COLUMN public.games.is_package IS
  'NULL = auto (package when name contains +), true/false = manual choice from Settings';
