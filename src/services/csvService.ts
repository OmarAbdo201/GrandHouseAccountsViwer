import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { translateStored as tr } from '../i18n/language';
import {
  AccountSlotKey,
  CsvConflictPolicy,
  CsvImportSummary,
  CsvRowImportResult,
  CsvRowPreview,
  CsvSlotConflict,
  Game,
} from '../types';
import { markGameAsPackageIfAuto, resolveOrCreateGameInSupabase } from './gameService';

const IMPORT_CHUNK_SIZE = 100;

export interface CsvImportProgress {
  processed: number;
  total: number;
  batchIndex: number;
  totalBatches: number;
}

interface RpcBatchResponse {
  imported_count: number;
  updated_count: number;
  skipped_count: number;
  rejected_count?: number;
  failed_count: number;
  created_customers_count?: number;
  assignments_created_count: number;
  slot_conflicts: Array<{
    row_number: number;
    email: string;
    slot_key: AccountSlotKey;
    platform: CsvSlotConflict['platform'];
    account_type: CsvSlotConflict['accountType'];
    existing_customer: string;
    incoming_customer: string;
  }>;
  results: Array<{
    row_number: number;
    email: string;
    status: CsvRowImportResult['status'];
    reason: string | null;
    assignments_created: number;
    slot_conflicts: Array<{
      row_number: number;
      email: string;
      slot_key: AccountSlotKey;
      platform: CsvSlotConflict['platform'];
      account_type: CsvSlotConflict['accountType'];
      existing_customer: string;
      incoming_customer: string;
    }>;
  }>;
}

function mapConflict(
  c: RpcBatchResponse['slot_conflicts'][number]
): CsvSlotConflict {
  return {
    rowNumber: c.row_number,
    email: c.email,
    slotKey: c.slot_key,
    platform: c.platform,
    accountType: c.account_type,
    existingCustomer: c.existing_customer,
    incomingCustomer: c.incoming_customer,
  };
}

export async function runBulkCsvImportSupabase(params: {
  gameName: string;
  existingGame?: Game | null;
  rows: CsvRowPreview[];
  conflictPolicy: CsvConflictPolicy;
  allowSlotOverwrite: boolean;
  isPackageFile?: boolean;
  onProgress?: (progress: CsvImportProgress) => void;
}): Promise<CsvImportSummary> {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error(
      tr('Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.')
    );
  }

  const {
    gameName,
    existingGame,
    rows,
    conflictPolicy,
    allowSlotOverwrite,
    isPackageFile,
    onProgress,
  } = params;

  const preRejectedResults: CsvRowImportResult[] = [];
  const validRows: CsvRowPreview[] = [];

  for (const row of rows) {
    if (!row.isValid) {
      preRejectedResults.push({
        rowNumber: row.rowNumber,
        email: row.email,
        status: 'rejected',
        reason: row.errors.join('; ') || tr('Validation failed'),
        assignmentsCreated: 0,
        slotConflicts: [],
      });
    } else {
      validRows.push(row);
    }
  }

  // Group rows by target game/package. Normal files have one group (the
  // filename game); package files may have one group per games_name value,
  // kept exactly as written. The RPC imports one game per call.
  const rowsByGame = new Map<string, CsvRowPreview[]>();
  for (const row of validRows) {
    const target = row.gameName || gameName;
    const key = target.toLowerCase();
    const group = [...rowsByGame.entries()].find(([k]) => k.toLowerCase() === key);
    if (group) group[1].push(row);
    else rowsByGame.set(target, [row]);
  }
  if (rowsByGame.size === 0) rowsByGame.set(gameName, []);

  const total = rows.length;
  const totalBatches = Math.max(
    1,
    [...rowsByGame.values()].reduce(
      (sum, group) => sum + Math.ceil(group.length / IMPORT_CHUNK_SIZE),
      0
    )
  );
  let processed = preRejectedResults.length;
  let batchCounter = 0;
  const importedGames: CsvImportSummary['games'] = [];

  let importedCount = 0;
  let updatedCount = 0;
  let skippedCount = 0;
  let rejectedCount = preRejectedResults.length;
  let failedCount = 0;
  let createdCustomersCount = 0;
  let assignmentsCreatedCount = 0;
  const allConflicts: CsvSlotConflict[] = [];
  const allResults: CsvRowImportResult[] = [...preRejectedResults];

  onProgress?.({
    processed,
    total,
    batchIndex: 0,
    totalBatches,
  });

  for (const [groupGameName, groupRows] of rowsByGame) {
    // Resolve or auto-create this game/package only after explicit user confirmation
    const resolved =
      existingGame &&
      existingGame.name.trim().toLowerCase() === groupGameName.trim().toLowerCase()
        ? { game: existingGame, created: false }
        : await resolveOrCreateGameInSupabase(groupGameName);
    // A package file (games_name column) is a package even without '+' in
    // the name, unless the user manually classified it as a game before.
    if (isPackageFile) {
      await markGameAsPackageIfAuto(resolved.game.id);
      if (!resolved.game.isPackageManual) resolved.game.isPackage = true;
    }
    importedGames.push({
      game: resolved.game,
      gameCreated: resolved.created,
      rowCount: groupRows.length,
    });

    for (let b = 0; b < groupRows.length; b += IMPORT_CHUNK_SIZE) {
    const chunk = groupRows.slice(b, b + IMPORT_CHUNK_SIZE);
    batchCounter += 1;
    const batchIndex = batchCounter;

    const payloadRows = chunk.map((r) => ({
      row_number: r.rowNumber,
      email: r.email,
      password: r.data.password,
      backup_codes: r.data.backup_codes,
      slots: {
        ps5_primary_account_name: r.data.ps5_primary_account_name,
        ps5_secondary_account_name: r.data.ps5_secondary_account_name,
        ps5_offline_account_name: r.data.ps5_offline_account_name,
        ps4_primary_account_name: r.data.ps4_primary_account_name,
        ps4_secondary_account_name: r.data.ps4_secondary_account_name,
        ps4_offline_account_name: r.data.ps4_offline_account_name,
      },
    }));

    const { data, error } = await supabase.rpc('bulk_import_gaming_accounts', {
      p_game_id: resolved.game.id,
      p_duplicate_policy: conflictPolicy,
      p_allow_slot_overwrite: allowSlotOverwrite,
      p_rows: payloadRows,
    }) as { data: RpcBatchResponse | null; error: { message: string } | null };

    if (error || !data) {
      throw new Error(error?.message ||
        tr('Batch {batch} failed during import.', { batch: batchIndex }));
    }

    importedCount += data.imported_count ?? 0;
    updatedCount += data.updated_count ?? 0;
    skippedCount += data.skipped_count ?? 0;
    rejectedCount += data.rejected_count ?? 0;
    failedCount += data.failed_count ?? 0;
    createdCustomersCount += data.created_customers_count ?? 0;
    assignmentsCreatedCount += data.assignments_created_count ?? 0;

    for (const c of data.slot_conflicts ?? []) {
      allConflicts.push(mapConflict(c));
    }

    for (const res of data.results ?? []) {
      allResults.push({
        rowNumber: res.row_number,
        email: res.email,
        status: res.status,
        reason: res.reason,
        assignmentsCreated: res.assignments_created,
        slotConflicts: (res.slot_conflicts ?? []).map(mapConflict),
      });
    }

    processed += chunk.length;
    onProgress?.({
      processed,
      total,
      batchIndex,
      totalBatches,
    });
    }
  }

  allResults.sort((a, b) => a.rowNumber - b.rowNumber);

  return {
    game: importedGames[0].game,
    gameCreated: importedGames[0].gameCreated,
    games: importedGames,
    totalProcessed: rows.length,
    importedCount,
    updatedCount,
    skippedCount,
    rejectedCount,
    failedCount,
    createdCustomersCount,
    assignmentsCreatedCount,
    slotConflicts: allConflicts,
    results: allResults,
  };
}
