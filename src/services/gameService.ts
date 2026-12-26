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
import { effectiveIsPackage, isPackageName } from '../utils/gameClassification';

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

interface GameRow {
  id: string;
  name: string;
  slug: string;
  created_at: string;
  is_package?: boolean | null;
}

function mapGameRow(row: GameRow): Game {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    createdAt: row.created_at,
    isPackage: effectiveIsPackage(row.name, row.is_package),
    isPackageManual: row.is_package !== null && row.is_package !== undefined,
  };
}

function isMissingPackageColumn(error: { code?: string; message?: string }): boolean {
  return (
    error.code === '42703' ||
    error.code === 'PGRST204' ||
    /is_package/.test(error.message ?? '')
  );
}

export async function fetchGames(): Promise<Game[]> {
  const client = assertSupabaseReady();

  const withKind = await client
    .from('games')
    .select('id, name, slug, created_at, is_package')
    .order('created_at', { ascending: true });

  if (!withKind.error) {
    return ((withKind.data ?? []) as GameRow[]).map(mapGameRow);
  }
  if (!isMissingPackageColumn(withKind.error)) {
    throw new Error(withKind.error.message);
  }
  // Migration 012 not run yet: classify by '+' in the name, keep app working.
  const { data, error } = await client
    .from('games')
    .select('id, name, slug, created_at')
    .order('created_at', { ascending: true });
  if (error) throw new Error(error.message);
  return ((data ?? []) as GameRow[]).map(mapGameRow);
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

  const insertRow: Record<string, unknown> = { name: cleanName, slug };
  if (input.isPackage !== undefined) insertRow.is_package = input.isPackage;
  let { data, error } = await client
    .from('games')
    .insert(insertRow)
    .select('id, name, slug, created_at, is_package')
    .single();

  if (error && isMissingPackageColumn(error)) {
    const retry = await client
      .from('games')
      .insert({ name: cleanName, slug })
      .select('id, name, slug, created_at')
      .single();
    data = retry.data as typeof data;
    error = retry.error;
  }
  if (error || !data) {
    throw new Error(error?.message ?? tr('Could not save. Try again.'));
  }
  const game = mapGameRow(data as GameRow);
  if (input.isPackage !== undefined) {
    game.isPackage = input.isPackage;
    game.isPackageManual = true;
  }
  return game;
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
    game: mapGameRow(payload),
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

// --- Update 14: rename & merge games/packages (migration 011 RPCs) ---

function mapGameAdminError(error: { code?: string; message?: string }): Error {
  const message = error.message ?? '';
  if (
    error.code === 'PGRST202' ||
    error.code === '42883' ||
    /rename_game|merge_games/.test(message) &&
      /not find|does not exist|schema cache/i.test(message)
  ) {
    return new Error(
      tr(
        'This feature needs migration 011. Run supabase/migrations/011_rename_merge_games.sql in the Supabase SQL Editor first, then try again.'
      )
    );
  }
  if (message.startsWith('GAME_NAME_EXISTS:')) {
    return new Error(
      tr('A game/package named "{name}" already exists. Merge into it instead.', {
        name: message.slice('GAME_NAME_EXISTS:'.length),
      })
    );
  }
  if (message.startsWith('MERGE_EMAIL_CONFLICT:')) {
    return new Error(
      tr(
        'Merge stopped: {count} account email(s) exist in both packages. Nothing was changed. Remove or rename the duplicate account first.',
        { count: message.slice('MERGE_EMAIL_CONFLICT:'.length) }
      )
    );
  }
  return new Error(message || tr('Could not save. Try again.'));
}

export async function renameGame(gameId: string, newName: string): Promise<Game> {
  const cleanName = normalizeGameName(newName);
  if (cleanName.length < 2 || cleanName.length > 120) {
    throw new Error(tr('Game name must be between 2 and 120 characters.'));
  }
  const client = assertSupabaseReady();
  const { data, error } = await client.rpc('rename_game', {
    p_game_id: gameId,
    p_new_name: cleanName,
  });
  if (error || !data) throw mapGameAdminError(error ?? {});
  return mapGameRow(data as GameRow);
}

export interface MergeGamesResult {
  sourceName: string;
  targetId: string;
  targetName: string;
  movedAccounts: number;
  movedHistory: number;
}

export async function mergeGames(
  sourceId: string,
  targetId: string
): Promise<MergeGamesResult> {
  const client = assertSupabaseReady();
  const { data, error } = await client.rpc('merge_games', {
    p_source_id: sourceId,
    p_target_id: targetId,
  });
  if (error || !data) throw mapGameAdminError(error ?? {});
  const payload = data as {
    source_name: string;
    target_id: string;
    target_name: string;
    moved_accounts: number;
    moved_history: number;
  };
  return {
    sourceName: payload.source_name,
    targetId: payload.target_id,
    targetName: payload.target_name,
    movedAccounts: payload.moved_accounts,
    movedHistory: payload.moved_history,
  };
}

export async function fetchGameAccountCounts(
  games: Game[]
): Promise<Record<string, number>> {
  const client = assertSupabaseReady();
  const entries = await Promise.all(
    games.map(async (game) => {
      const { count, error } = await client
        .from('gaming_accounts')
        .select('id', { count: 'exact', head: true })
        .eq('game_id', game.id);
      if (error) throw new Error(error.message);
      return [game.id, count ?? 0] as const;
    })
  );
  return Object.fromEntries(entries);
}

// --- Update 15: games vs packages (migration 012) ---

export async function setGamePackage(
  gameId: string,
  isPackage: boolean
): Promise<void> {
  const client = assertSupabaseReady();
  const { data, error } = await client
    .from('games')
    .update({ is_package: isPackage })
    .eq('id', gameId)
    .select('id');
  if (error) {
    if (isMissingPackageColumn(error)) {
      throw new Error(
        tr(
          'This feature needs migration 012. Run supabase/migrations/012_game_package_kind.sql in the Supabase SQL Editor first, then try again.'
        )
      );
    }
    throw new Error(error.message);
  }
  if (!data || data.length === 0) {
    throw new Error(tr('Could not save. Try again.'));
  }
}

// Package-file import: mark as package only when no manual choice is stored,
// so a manual move to Games is never overridden by a later import.
export async function markGameAsPackageIfAuto(gameId: string): Promise<void> {
  const client = assertSupabaseReady();
  const { error } = await client
    .from('games')
    .update({ is_package: true })
    .eq('id', gameId)
    .is('is_package', null);
  if (error && !isMissingPackageColumn(error)) {
    throw new Error(error.message);
  }
}

export { isPackageName };
