import { DEMO_ACCOUNTS, INITIAL_GAMES } from '../config/games.config';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import {
  AccountSlotType,
  CreateGameInput,
  Game,
  GamingAccount,
  GamingAccountWithMeta,
  PlayStationPlatform,
} from '../types';
import { computeAccountMeta, getSlotKey } from '../utils/slotMapper';
import { toGameSlug, validateGameName } from '../utils/validators';

interface SupabaseAssignmentRow {
  platform: PlayStationPlatform;
  account_type: AccountSlotType;
  customers: { name: string } | { name: string }[] | null;
}

interface SupabaseAccountRow {
  id: string;
  game_id: string;
  email: string;
  created_at: string;
  updated_at: string;
  assignments: SupabaseAssignmentRow[] | null;
}

export async function fetchGames(): Promise<Game[]> {
  if (!isSupabaseConfigured || !supabase) {
    return INITIAL_GAMES;
  }

  const { data, error } = await supabase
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

export async function createGame(input: CreateGameInput, existingGames: Game[]): Promise<Game> {
  const validationError = validateGameName(input.name);
  if (validationError) {
    throw new Error(validationError);
  }

  const cleanName = input.name.trim();
  const slug = input.slug ? toGameSlug(input.slug) : toGameSlug(cleanName);
  if (!slug) {
    throw new Error('Could not generate a valid slug for this game name.');
  }

  const duplicate = existingGames.some(
    (g) => g.slug === slug || g.name.toLowerCase() === cleanName.toLowerCase()
  );
  if (duplicate) {
    throw new Error(`Game "${cleanName}" already exists.`);
  }

  if (!isSupabaseConfigured || !supabase) {
    return {
      id: `game-${slug}-${Date.now()}`,
      name: cleanName,
      slug,
      createdAt: new Date().toISOString(),
    };
  }

  const { data, error } = await supabase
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

export async function fetchAccountsByGame(gameId: string): Promise<GamingAccountWithMeta[]> {
  if (!isSupabaseConfigured || !supabase) {
    return DEMO_ACCOUNTS.filter((acc) => acc.gameId === gameId).map(computeAccountMeta);
  }

  const { data, error } = await supabase
    .from('gaming_accounts')
    .select(
      `
      id,
      game_id,
      email,
      created_at,
      updated_at,
      assignments (
        platform,
        account_type,
        customers ( name )
      )
    `
    )
    .eq('game_id', gameId)
    .order('created_at', { ascending: true })
    .order('id', { ascending: true });

  if (error) {
    throw new Error(error.message);
  }

  return ((data ?? []) as unknown as SupabaseAccountRow[]).map((row) => {
    const account: GamingAccount = {
      id: row.id,
      gameId: row.game_id,
      email: row.email,
      password: '••••••••••••',
      backup_codes: '••••••••••••',
      hasEncryptedCredentials: true,
      ps5_primary_account_name: '',
      ps5_secondary_account_name: '',
      ps5_offline_account_name: '',
      ps4_primary_account_name: '',
      ps4_secondary_account_name: '',
      ps4_offline_account_name: '',
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };

    for (const assignment of row.assignments ?? []) {
      const slotKey = getSlotKey(assignment.platform, assignment.account_type);
      const customerObj = Array.isArray(assignment.customers)
        ? assignment.customers[0]
        : assignment.customers;
      if (customerObj?.name) {
        account[slotKey] = customerObj.name;
      }
    }

    return computeAccountMeta(account);
  });
}
