import { AccountSlotKey, AccountSlotType, PlayStationPlatform } from './assignment.types';
import { Game } from './game.types';

export const CSV_REQUIRED_HEADERS = [
  'email',
  'password',
  'backup_codes',
  'ps5_primary_account_name',
  'ps5_secondary_account_name',
  'ps5_offline_account_name',
  'ps4_primary_account_name',
  'ps4_secondary_account_name',
  'ps4_offline_account_name',
] as const;

export type CsvColumnHeader = (typeof CSV_REQUIRED_HEADERS)[number];

/** Optional column: when present, its value is the game/package name for that row. */
export const CSV_GAME_HEADERS = ['games_name', 'game'] as const;

/** Accepted spellings for required headers (package sheets may use these). */
export const CSV_HEADER_ALIASES: Partial<Record<CsvColumnHeader, string[]>> = {
  ps5_secondary_account_name: ['ps5_secondry_account_name'],
  ps4_secondary_account_name: ['ps4_secondry_account_name'],
};

export interface CsvGameGroup {
  gameName: string;
  rowCount: number;
}

export type CsvAccountRow = Record<CsvColumnHeader, string>;

export type CsvConflictPolicy = 'skip' | 'update' | 'error';

export interface CsvSlotConflict {
  rowNumber: number;
  email: string;
  slotKey: AccountSlotKey;
  platform: PlayStationPlatform;
  accountType: AccountSlotType;
  existingCustomer: string;
  incomingCustomer: string;
}

export interface CsvDuplicateCustomerWarning {
  normalizedName: string;
  displayName: string;
  occurrences: number;
  rowNumbers: number[];
}

export interface CsvRowPreview {
  rowNumber: number;
  /** Target game/package for this row: games_name/game column if present, else filename. */
  gameName: string;
  data: CsvAccountRow;
  email: string;
  occupiedSlotsCount: number;
  customerNames: string[];
  isValid: boolean;
  isDuplicateInCsv: boolean;
  isDuplicateInGame: boolean;
  errors: string[];
  warnings: string[];
  potentialSlotConflicts: CsvSlotConflict[];
  action: 'insert' | 'update' | 'skip' | 'reject';
}

export interface CsvValidationSummary {
  totalRows: number;
  validRows: number;
  invalidRows: number;
  duplicateRows: number;
  willImportCount: number;
  willUpdateCount: number;
  willSkipCount: number;
  willRejectCount: number;
  totalOccupiedSlots: number;
  assignmentsToCreateCount: number;
  potentialSlotConflictsCount: number;
  duplicateCustomerWarnings: CsvDuplicateCustomerWarning[];
}

export interface CsvParsedDocument {
  headersError: string | null;
  /** True when the file has a games_name/game column that overrides the filename. */
  gameColumnPresent: boolean;
  /** Distinct target games/packages in the file with their row counts. */
  gameGroups: CsvGameGroup[];
  rows: CsvRowPreview[];
  summary: CsvValidationSummary;
}

export interface CsvRowImportResult {
  rowNumber: number;
  email: string;
  status: 'imported' | 'updated' | 'skipped' | 'rejected' | 'error';
  reason: string | null;
  assignmentsCreated: number;
  slotConflicts: CsvSlotConflict[];
}

export interface CsvImportSummary {
  game: Game;
  gameCreated: boolean;
  /** Every game/package touched by the import (one entry for normal files). */
  games: Array<{ game: Game; gameCreated: boolean; rowCount: number }>;
  totalProcessed: number;
  importedCount: number;
  updatedCount: number;
  skippedCount: number;
  rejectedCount: number;
  failedCount: number;
  createdCustomersCount: number;
  assignmentsCreatedCount: number;
  slotConflicts: CsvSlotConflict[];
  results: CsvRowImportResult[];
}
