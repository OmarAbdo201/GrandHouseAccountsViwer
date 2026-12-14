-- ============================================================================
-- PlayVault Admin — Fictional Development Seed Data (4 Accounts per Game)
-- NOTE: Passwords & backup codes below are placeholder values.
-- In production, run imports through the credentials-crypto Edge Function.
-- ============================================================================

INSERT INTO public.games (name, slug)
VALUES
  ('FC27', 'fc27'),
  ('GTA VI', 'gta-vi'),
  ('PES19', 'pes19')
ON CONFLICT (slug) DO NOTHING;

-- Seed normalized demo customers
INSERT INTO public.customers (name, normalized_name)
VALUES
  ('Ahmed Hassan', 'ahmed hassan'),
  ('Karim Tarek', 'karim tarek'),
  ('Youssef Adel', 'youssef adel'),
  ('Nour El-Din', 'nour el-din'),
  ('Mina Samir', 'mina samir'),
  ('Ziad Nasser', 'ziad nasser'),
  ('Omar Khaled', 'omar khaled'),
  ('Hossam Ali', 'hossam ali'),
  ('Salma Fathy', 'salma fathy'),
  ('Tamer Sherif', 'tamer sherif'),
  ('Mostafa Gamal', 'mostafa gamal'),
  ('Rami Wael', 'rami wael'),
  ('Layla Mansour', 'layla mansour'),
  ('Seif El-Islam', 'seif el-islam'),
  ('Ali Mahmoud', 'ali mahmoud'),
  ('Fares Ibrahim', 'fares ibrahim'),
  ('Hadi Ashraf', 'hadi ashraf'),
  ('Badr Yasser', 'badr yasser'),
  ('Kareem Nabil', 'kareem nabil'),
  ('Dina Essam', 'dina essam'),
  ('Waleed Reda', 'waleed reda'),
  ('Mazen Hany', 'mazen hany'),
  ('Sami Magdy', 'sami magdy'),
  ('Adham Saad', 'adham saad'),
  ('Bilal Emad', 'bilal emad'),
  ('Eslam Galal', 'eslam galal'),
  ('Ayman Lotfy', 'ayman lotfy'),
  ('Gamal Shokry', 'gamal shokry'),
  ('Hisham Zaki', 'hisham zaki')
ON CONFLICT (normalized_name) DO NOTHING;

-- Seed 4 fictional accounts for each initial game
WITH g AS (
  SELECT id, slug FROM public.games WHERE slug IN ('fc27', 'gta-vi', 'pes19')
)
INSERT INTO public.gaming_accounts (game_id, email, password_encrypted, backup_codes_encrypted)
SELECT
  g.id,
  v.email,
  'SEED_PLACEHOLDER_ENCRYPT_ON_UPDATE',
  'SEED_PLACEHOLDER_BACKUP_CODES'
FROM g
JOIN (
  VALUES
    ('fc27', 'fc27.vault01@example.test'),
    ('fc27', 'fc27.vault02@example.test'),
    ('fc27', 'fc27.vault03@example.test'),
    ('fc27', 'fc27.vault04@example.test'),
    ('gta-vi', 'gtavi.vault01@example.test'),
    ('gta-vi', 'gtavi.vault02@example.test'),
    ('gta-vi', 'gtavi.vault03@example.test'),
    ('gta-vi', 'gtavi.vault04@example.test'),
    ('pes19', 'pes19.vault01@example.test'),
    ('pes19', 'pes19.vault02@example.test'),
    ('pes19', 'pes19.vault03@example.test'),
    ('pes19', 'pes19.vault04@example.test')
) AS v(slug, email) ON v.slug = g.slug
ON CONFLICT (game_id, email) DO NOTHING;

-- Seed partial and full slot assignments
INSERT INTO public.assignments (account_id, customer_id, platform, account_type)
SELECT a.id, c.id, s.platform, s.account_type
FROM (
  VALUES
    -- FC27 partial & full
    ('fc27.vault02@example.test', 'ahmed hassan', 'PS5', 'primary'),
    ('fc27.vault02@example.test', 'karim tarek', 'PS5', 'secondary'),
    ('fc27.vault02@example.test', 'youssef adel', 'PS4', 'primary'),
    ('fc27.vault03@example.test', 'nour el-din', 'PS5', 'primary'),
    ('fc27.vault03@example.test', 'mina samir', 'PS5', 'offline'),
    ('fc27.vault03@example.test', 'ziad nasser', 'PS4', 'secondary'),
    ('fc27.vault04@example.test', 'omar khaled', 'PS5', 'primary'),
    ('fc27.vault04@example.test', 'hossam ali', 'PS5', 'secondary'),
    ('fc27.vault04@example.test', 'salma fathy', 'PS5', 'offline'),
    ('fc27.vault04@example.test', 'tamer sherif', 'PS4', 'primary'),
    ('fc27.vault04@example.test', 'mostafa gamal', 'PS4', 'secondary'),
    ('fc27.vault04@example.test', 'rami wael', 'PS4', 'offline'),
    -- GTA VI partial & full
    ('gtavi.vault02@example.test', 'ahmed hassan', 'PS5', 'primary'),
    ('gtavi.vault02@example.test', 'layla mansour', 'PS5', 'offline'),
    ('gtavi.vault03@example.test', 'seif el-islam', 'PS5', 'primary'),
    ('gtavi.vault03@example.test', 'ali mahmoud', 'PS5', 'secondary'),
    ('gtavi.vault03@example.test', 'fares ibrahim', 'PS4', 'primary'),
    ('gtavi.vault03@example.test', 'hadi ashraf', 'PS4', 'secondary'),
    ('gtavi.vault04@example.test', 'badr yasser', 'PS5', 'primary'),
    ('gtavi.vault04@example.test', 'kareem nabil', 'PS5', 'secondary'),
    ('gtavi.vault04@example.test', 'dina essam', 'PS5', 'offline'),
    ('gtavi.vault04@example.test', 'waleed reda', 'PS4', 'primary'),
    ('gtavi.vault04@example.test', 'mazen hany', 'PS4', 'secondary'),
    ('gtavi.vault04@example.test', 'sami magdy', 'PS4', 'offline'),
    -- PES19 partial & full
    ('pes19.vault03@example.test', 'omar khaled', 'PS5', 'secondary'),
    ('pes19.vault03@example.test', 'youssef adel', 'PS4', 'primary'),
    ('pes19.vault03@example.test', 'nour el-din', 'PS4', 'offline'),
    ('pes19.vault04@example.test', 'adham saad', 'PS5', 'primary'),
    ('pes19.vault04@example.test', 'bilal emad', 'PS5', 'secondary'),
    ('pes19.vault04@example.test', 'eslam galal', 'PS5', 'offline'),
    ('pes19.vault04@example.test', 'ayman lotfy', 'PS4', 'primary'),
    ('pes19.vault04@example.test', 'gamal shokry', 'PS4', 'secondary'),
    ('pes19.vault04@example.test', 'hisham zaki', 'PS4', 'offline')
) AS s(email, normalized_name, platform, account_type)
JOIN public.gaming_accounts a ON a.email = s.email
JOIN public.customers c ON c.normalized_name = s.normalized_name
ON CONFLICT (account_id, platform, account_type) DO NOTHING;
