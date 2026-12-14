import { isSupabaseConfigured, supabase } from '../lib/supabase';
import {
  AccountSlotKey,
  CsvConflictPolicy,
  CsvImportSummary,
  CsvRowImportResult,
  CsvRowPreview,
  CsvSlotConflict,
  Game,
} from '../types';
import { resolveOrCreateGameInSupabase } from './gameService';

const IMPORT_CHUNK_SIZE = 100;

export interface CsvImportProgress {
  processed: number;
  total: number;
  batchIndex: number;
  totalBatches: number;
}

interface EdgeBatchResponse {
  game?: {
    id: string;
    name: string;
    slug: string;
    created_at: string;
    created: boolean;
  } | null;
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
  c: EdgeBatchResponse['slot_conflicts'][number]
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
  onProgress?: (progress: CsvImportProgress) => void;
}): Promise<CsvImportSummary> {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error(
      'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.'
    );
  }

  const {
    gameName,
    existingGame,
    rows,
    conflictPolicy,
    allowSlotOverwrite,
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
        reason: row.errors.join('; ') || 'Validation failed',
        assignmentsCreated: 0,
        slotConflicts: [],
      });
    } else {
      validRows.push(row);
    }
  }

  // Resolve or auto-create the target game atomically only after explicit user confirmation
  const resolved = existingGame
    ? { game: existingGame, created: false }
    : await resolveOrCreateGameInSupabase(gameName);

  const total = rows.length;
  const totalBatches = Math.max(1, Math.ceil(validRows.length / IMPORT_CHUNK_SIZE));
  let processed = preRejectedResults.length;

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

  for (let b = 0; b < validRows.length; b += IMPORT_CHUNK_SIZE) {
    const chunk = validRows.slice(b, b + IMPORT_CHUNK_SIZE);
    const batchIndex = Math.floor(b / IMPORT_CHUNK_SIZE) + 1;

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

    const { data, error } = await supabase.functions.invoke<EdgeBatchResponse>(
      'csv-bulk-import',
      {
        body: {
          gameId: resolved.game.id,
          duplicatePolicy: conflictPolicy,
          allowSlotOverwrite,
          rows: payloadRows,
        },
      }
    );

    if (error || !data) {
      throw new Error(error?.message || `Batch ${batchIndex} failed during import.`);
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

  allResults.sort((a, b) => a.rowNumber - b.rowNumber);

  return {
    game: resolved.game,
    gameCreated: resolved.created,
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
