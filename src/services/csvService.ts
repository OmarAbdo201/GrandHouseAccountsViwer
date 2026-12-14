import { ACCOUNT_SLOTS } from '../config/slots.config';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import {
  AccountSlotKey,
  AssignmentHistoryRecord,
  CsvConflictPolicy,
  CsvImportSummary,
  CsvRowImportResult,
  CsvRowPreview,
  CsvSlotConflict,
  GamingAccount,
  GamingAccountWithMeta,
} from '../types';
import {
  cleanCustomerDisplayName,
  computeAccountMeta,
  normalizeCustomerName,
} from '../utils/slotMapper';
import { setOfflinePreviewSecrets } from './credentialService';

const IMPORT_CHUNK_SIZE = 100;

export interface CsvImportProgress {
  processed: number;
  total: number;
  batchIndex: number;
  totalBatches: number;
}

export interface OfflineBulkImportOutput {
  summary: CsvImportSummary;
  nextGameAccounts: GamingAccountWithMeta[];
  historyEntries: Array<Omit<AssignmentHistoryRecord, 'id' | 'createdAt' | 'gameName'>>;
}

interface EdgeBatchResponse {
  imported_count: number;
  updated_count: number;
  skipped_count: number;
  failed_count: number;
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
  gameId: string;
  rows: CsvRowPreview[];
  conflictPolicy: CsvConflictPolicy;
  allowSlotOverwrite: boolean;
  onProgress?: (progress: CsvImportProgress) => void;
}): Promise<CsvImportSummary> {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Supabase client is not configured.');
  }

  const { gameId, rows, conflictPolicy, allowSlotOverwrite, onProgress } = params;

  const preInvalidResults: CsvRowImportResult[] = [];
  const validRows: CsvRowPreview[] = [];

  for (const row of rows) {
    if (!row.isValid) {
      preInvalidResults.push({
        rowNumber: row.rowNumber,
        email: row.email,
        status: 'error',
        reason: row.errors.join('; ') || 'Validation failed',
        assignmentsCreated: 0,
        slotConflicts: [],
      });
    } else {
      validRows.push(row);
    }
  }

  const total = rows.length;
  const totalBatches = Math.max(1, Math.ceil(validRows.length / IMPORT_CHUNK_SIZE));
  let processed = preInvalidResults.length;

  let importedCount = 0;
  let updatedCount = 0;
  let skippedCount = 0;
  let failedCount = preInvalidResults.length;
  let assignmentsCreatedCount = 0;
  const allConflicts: CsvSlotConflict[] = [];
  const allResults: CsvRowImportResult[] = [...preInvalidResults];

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
          gameId,
          duplicatePolicy: conflictPolicy,
          allowSlotOverwrite,
          rows: payloadRows,
        },
      }
    );

    if (error || !data) {
      throw new Error(error?.message || `Batch ${batchIndex} failed during import.`);
    }

    importedCount += data.imported_count;
    updatedCount += data.updated_count;
    skippedCount += data.skipped_count;
    failedCount += data.failed_count;
    assignmentsCreatedCount += data.assignments_created_count;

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
    totalProcessed: rows.length,
    importedCount,
    updatedCount,
    skippedCount,
    failedCount,
    assignmentsCreatedCount,
    slotConflicts: allConflicts,
    results: allResults,
  };
}

/**
 * In-memory deterministic batch import used only in offline preview mode
 * when Supabase environment variables are not configured.
 */
export async function runBulkCsvImportOffline(params: {
  gameId: string;
  rows: CsvRowPreview[];
  existingGameAccounts: GamingAccountWithMeta[];
  conflictPolicy: CsvConflictPolicy;
  allowSlotOverwrite: boolean;
  onProgress?: (progress: CsvImportProgress) => void;
}): Promise<OfflineBulkImportOutput> {
  const {
    gameId,
    rows,
    existingGameAccounts,
    conflictPolicy,
    allowSlotOverwrite,
    onProgress,
  } = params;

  const clonedAccounts = existingGameAccounts.map((a) => ({ ...a }));
  const accountByEmail = new Map<string, GamingAccountWithMeta>();
  for (const acc of clonedAccounts) {
    accountByEmail.set(acc.email.trim().toLowerCase(), acc);
  }

  const historyEntries: OfflineBulkImportOutput['historyEntries'] = [];
  const results: CsvRowImportResult[] = [];
  const allConflicts: CsvSlotConflict[] = [];

  let importedCount = 0;
  let updatedCount = 0;
  let skippedCount = 0;
  let failedCount = 0;
  let assignmentsCreatedCount = 0;

  const total = rows.length;
  const totalBatches = Math.max(1, Math.ceil(total / IMPORT_CHUNK_SIZE));

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];

    if (!row.isValid) {
      failedCount += 1;
      results.push({
        rowNumber: row.rowNumber,
        email: row.email,
        status: 'error',
        reason: row.errors.join('; ') || 'Validation failed',
        assignmentsCreated: 0,
        slotConflicts: [],
      });
      continue;
    }

    const email = row.email.trim().toLowerCase();
    const existing = accountByEmail.get(email);
    const now = new Date().toISOString();

    if (existing) {
      if (conflictPolicy === 'skip') {
        skippedCount += 1;
        results.push({
          rowNumber: row.rowNumber,
          email,
          status: 'skipped',
          reason: 'Duplicate email skipped per policy',
          assignmentsCreated: 0,
          slotConflicts: [],
        });
        continue;
      }

      if (conflictPolicy === 'error') {
        failedCount += 1;
        results.push({
          rowNumber: row.rowNumber,
          email,
          status: 'error',
          reason: 'Account email already exists in the selected game',
          assignmentsCreated: 0,
          slotConflicts: [],
        });
        continue;
      }

      // Option B: Update existing account
      setOfflinePreviewSecrets(existing.id, {
        password: row.data.password,
        backup_codes: row.data.backup_codes,
      });

      historyEntries.push({
        accountId: existing.id,
        accountEmail: email,
        gameId,
        customerId: null,
        customerName: null,
        previousCustomerId: null,
        previousCustomerName: null,
        platform: null,
        accountType: null,
        action: 'CREDENTIALS_UPDATED',
      });

      let rowAssignmentsCreated = 0;
      const rowConflicts: CsvSlotConflict[] = [];

      for (const slot of ACCOUNT_SLOTS) {
        const incoming = cleanCustomerDisplayName(row.data[slot.key]);
        if (!incoming) continue;

        const currentOccupant = existing[slot.key].trim();
        if (!currentOccupant) {
          existing[slot.key] = incoming;
          rowAssignmentsCreated += 1;
          historyEntries.push({
            accountId: existing.id,
            accountEmail: email,
            gameId,
            customerId: null,
            customerName: incoming,
            previousCustomerId: null,
            previousCustomerName: null,
            platform: slot.platform,
            accountType: slot.accountType,
            action: 'ASSIGNED',
          });
        } else if (
          normalizeCustomerName(currentOccupant) !== normalizeCustomerName(incoming)
        ) {
          if (!allowSlotOverwrite) {
            const conflict: CsvSlotConflict = {
              rowNumber: row.rowNumber,
              email,
              slotKey: slot.key,
              platform: slot.platform,
              accountType: slot.accountType,
              existingCustomer: currentOccupant,
              incomingCustomer: incoming,
            };
            rowConflicts.push(conflict);
            allConflicts.push(conflict);
          } else {
            existing[slot.key] = incoming;
            rowAssignmentsCreated += 1;
            historyEntries.push({
              accountId: existing.id,
              accountEmail: email,
              gameId,
              customerId: null,
              customerName: incoming,
              previousCustomerId: null,
              previousCustomerName: currentOccupant,
              platform: slot.platform,
              accountType: slot.accountType,
              action: 'REASSIGNED',
            });
          }
        }
      }

      existing.updatedAt = now;
      const recomputed = computeAccountMeta(existing);
      Object.assign(existing, recomputed);

      updatedCount += 1;
      assignmentsCreatedCount += rowAssignmentsCreated;
      results.push({
        rowNumber: row.rowNumber,
        email,
        status: 'updated',
        reason: null,
        assignmentsCreated: rowAssignmentsCreated,
        slotConflicts: rowConflicts,
      });
    } else {
      // New account
      const newId = `acc-csv-${Date.now()}-${i}-${Math.random()
        .toString(36)
        .slice(2, 6)}`;
      setOfflinePreviewSecrets(newId, {
        password: row.data.password,
        backup_codes: row.data.backup_codes,
      });

      const baseAccount: GamingAccount = {
        id: newId,
        gameId,
        email,
        password: '••••••••••••',
        backup_codes: '••••••••••••',
        hasEncryptedCredentials: true,
        ps5_primary_account_name: cleanCustomerDisplayName(
          row.data.ps5_primary_account_name
        ),
        ps5_secondary_account_name: cleanCustomerDisplayName(
          row.data.ps5_secondary_account_name
        ),
        ps5_offline_account_name: cleanCustomerDisplayName(
          row.data.ps5_offline_account_name
        ),
        ps4_primary_account_name: cleanCustomerDisplayName(
          row.data.ps4_primary_account_name
        ),
        ps4_secondary_account_name: cleanCustomerDisplayName(
          row.data.ps4_secondary_account_name
        ),
        ps4_offline_account_name: cleanCustomerDisplayName(
          row.data.ps4_offline_account_name
        ),
        createdAt: now,
        updatedAt: now,
      };

      const withMeta = computeAccountMeta(baseAccount);
      clonedAccounts.push(withMeta);
      accountByEmail.set(email, withMeta);

      historyEntries.push({
        accountId: newId,
        accountEmail: email,
        gameId,
        customerId: null,
        customerName: null,
        previousCustomerId: null,
        previousCustomerName: null,
        platform: null,
        accountType: null,
        action: 'CSV_IMPORTED',
      });

      let rowAssignmentsCreated = 0;
      for (const slot of ACCOUNT_SLOTS) {
        const customer = withMeta[slot.key].trim();
        if (!customer) continue;
        rowAssignmentsCreated += 1;
        historyEntries.push({
          accountId: newId,
          accountEmail: email,
          gameId,
          customerId: null,
          customerName: customer,
          previousCustomerId: null,
          previousCustomerName: null,
          platform: slot.platform,
          accountType: slot.accountType,
          action: 'ASSIGNED',
        });
      }

      importedCount += 1;
      assignmentsCreatedCount += rowAssignmentsCreated;
      results.push({
        rowNumber: row.rowNumber,
        email,
        status: 'imported',
        reason: null,
        assignmentsCreated: rowAssignmentsCreated,
        slotConflicts: [],
      });
    }

    if ((i + 1) % IMPORT_CHUNK_SIZE === 0 || i === rows.length - 1) {
      onProgress?.({
        processed: i + 1,
        total,
        batchIndex: Math.floor(i / IMPORT_CHUNK_SIZE) + 1,
        totalBatches,
      });
      await new Promise((r) => window.setTimeout(r, 10));
    }
  }

  return {
    summary: {
      totalProcessed: rows.length,
      importedCount,
      updatedCount,
      skippedCount,
      failedCount,
      assignmentsCreatedCount,
      slotConflicts: allConflicts,
      results,
    },
    nextGameAccounts: clonedAccounts,
    historyEntries,
  };
}
