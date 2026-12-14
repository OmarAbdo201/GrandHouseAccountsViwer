import { AccountSlotKey, AccountSlotType, PlayStationPlatform } from './assignment.types';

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

export interface CsvRowPreview {
  rowNumber: number;
  data: CsvAccountRow;
  email: string;
  occupiedSlotsCount: number;
  customerNames: string[];
  isValid: boolean;
  isDuplicateInCsv: boolean;
  isDuplicateInGame: boolean;
  errors: string[];
  potentialSlotConflicts: CsvSlotConflict[];
  action: 'insert' | 'update' | 'skip' | 'error';
}

export interface CsvValidationSummary {
  totalRows: number;
  validRows: number;
  invalidRows: number;
  duplicateRows: number;
  totalOccupiedSlots: number;
  potentialSlotConflictsCount: number;
}

export interface CsvParsedDocument {
  headersError: string | null;
  rows: CsvRowPreview[];
  summary: CsvValidationSummary;
}

export interface CsvRowImportResult {
  rowNumber: number;
  email: string;
  status: 'imported' | 'updated' | 'skipped' | 'error';
  reason: string | null;
  assignmentsCreated: number;
  slotConflicts: CsvSlotConflict[];
}

export interface CsvImportSummary {
  totalProcessed: number;
  importedCount: number;
  updatedCount: number;
  skippedCount: number;
  failedCount: number;
  assignmentsCreatedCount: number;
  slotConflicts: CsvSlotConflict[];
  results: CsvRowImportResult[];
}
