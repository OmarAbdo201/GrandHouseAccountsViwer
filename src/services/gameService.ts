import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { translateStored as tr } from '../i18n/language';
import {
  AccountSlotAssignment,
  AccountSlotType,
  CreateGameInput,
  Game,
  GamingAccount,
  GamingAccountWithMeta,
  PlayStationPlatform,
} from '../types';
import { computeAccountMeta, getSlotKey } from '../utils/slotMapper';
import { normalizeGameName, toGameSlug, validateGameName } from '../utils/validators';

interface SupabaseCustomerJoin {
  id: string;
  name: string;
  phone_number: string | null;
}

interface SupabaseAssignmentRow {
  id: string;
  customer_id: string;
  platform: PlayStationPlatform;
  account_type: AccountSlotType;
  customers: SupabaseCustomerJoin | SupabaseCustomerJoin[] | null;
}

interface SupabaseAccountRow {
  id: string;
  game_id: string;
  email: string;
  password: string;
  backup_codes: string;
  created_at: string;
  updated_at: string;
  assignments: SupabaseAssignmentRow[] | null;
}

function assertSupabaseReady(): NonNullable<typeof supabase> {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error(
      tr('Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your environment.')
    );
  }
  return supabase;
}

export function findGameByNormalizedName(
  games: Game[],
  gameName: string
): Game | null {
  const cleanName = normalizeGameName(gameName);
  if (!cleanName) return null;
  const targetNorm = cleanName.toLowerCase();
  const targetSlug = toGameSlug(cleanName);

  return (
    games.find(
      (g) =>
        normalizeGameName(g.name).toLowerCase() === targetNorm ||
        g.slug.toLowerCase() === targetSlug
    ) ?? null
  );
}

export async function fetchGames(): Promise<Game[]> {
  const client = assertSupabaseReady();

  const { data, error } = await client
    .from('games')
    .select('id, name, slug, created_at')
    .order('created_at', { ascending: true });

  if (error) {
    throw new Error(error.message);
  }

  return (data ?? []).map((row) => ({
    id: row.id,
    name: row.name,
    slug: row.slug,
    createdAt: row.created_at,
  }));
}

export async function createGame(
  input: CreateGameInput,
  existingGames: Game[]
): Promise<Game> {
  const validationError = validateGameName(input.name);
  if (validationError) {
    throw new Error(validationError);
  }

  const cleanName = normalizeGameName(input.name);
  const slug = input.slug ? toGameSlug(input.slug) : toGameSlug(cleanName);
  if (!slug) {
    throw new Error(tr('Could not generate a valid slug for this game name.'));
  }

  const duplicate = existingGames.some(
    (g) =>
      g.slug.toLowerCase() === slug ||
      normalizeGameName(g.name).toLowerCase() === cleanName.toLowerCase()
  );
  if (duplicate) {
    throw new Error(tr('Game "{name}" already exists.', { name: cleanName }));
  }

  const client = assertSupabaseReady();

  const { data, error } = await client
    .from('games')
    .insert({ name: cleanName, slug })
    .select('id, name, slug, created_at')
    .single();

  if (error) {
    throw new Error(error.message);
  }

  return {
    id: data.id,
    name: data.name,
    slug: data.slug,
    createdAt: data.created_at,
  };
}

export async function resolveOrCreateGameInSupabase(
  gameName: string
): Promise<{ game: Game; created: boolean }> {
  const validationError = validateGameName(gameName);
  if (validationError) {
    throw new Error(validationError);
  }

  const cleanName = normalizeGameName(gameName);
  const client = assertSupabaseReady();

  const { data, error } = await client.rpc('resolve_or_create_game', {
    p_name: cleanName,
  });

  if (error || !data) {
    throw new Error(error?.message || tr('Unable to resolve or create target game.'));
  }

  const payload = data as {
    id: string;
    name: string;
    slug: string;
    created_at: string;
    created: boolean;
  };

  return {
    game: {
      id: payload.id,
      name: payload.name,
      slug: payload.slug,
      createdAt: payload.created_at,
    },
    created: Boolean(payload.created),
  };
}

export async function fetchAccountsByGame(
  gameId: string
): Promise<GamingAccountWithMeta[]> {
  const client = assertSupabaseReady();

  const { data, error } = await client
    .from('gaming_accounts')
    .select(
      `
      id,
      game_id,
      email,
      password,
      backup_codes,
      created_at,
      updated_at,
      assignments (
        id,
        customer_id,
        platform,
        account_type,
        customers ( id, name, phone_number )
      )
    `
    )
    .eq('game_id', gameId)
    .order('created_at', { ascending: true })
    .order('id', { ascending: true })
    .returns<SupabaseAccountRow[]>();

  if (error) {
    throw new Error(error.message);
  }

  return (data ?? []).map((row) => {
    const account: GamingAccount = {
      id: row.id,
      gameId: row.game_id,
      email: row.email,
      password: row.password,
      backup_codes: row.backup_codes,
      ps5_primary_account_name: '',
      ps5_secondary_account_name: '',
      ps5_offline_account_name: '',
      ps4_primary_account_name: '',
      ps4_secondary_account_name: '',
      ps4_offline_account_name: '',
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };

    const slotAssignments: AccountSlotAssignment[] = [];

    for (const assignment of row.assignments ?? []) {
      const slotKey = getSlotKey(assignment.platform, assignment.account_type);
      const customerObj = Array.isArray(assignment.customers)
        ? assignment.customers[0]
        : assignment.customers;
      if (customerObj?.name) {
        account[slotKey] = customerObj.name;
        slotAssignments.push({
          id: assignment.id,
          customerId: assignment.customer_id,
          platform: assignment.platform,
          accountType: assignment.account_type,
          customer: {
            id: customerObj.id,
            name: customerObj.name,
            phoneNumber: customerObj.phone_number ?? null,
          },
        });
      }
    }

    return computeAccountMeta(account, slotAssignments);
  });
}
