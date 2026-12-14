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

export type CsvDuplicateStrategy = 'skip' | 'overwrite' | 'keep_both';

export interface CsvRowPreview {
  rowNumber: number;
  data: CsvAccountRow;
  isValid: boolean;
  isDuplicateEmail: boolean;
  errors: string[];
  action: 'insert' | 'skip' | 'update' | 'error';
}

export interface CsvImportResult {
  insertedCount: number;
  updatedCount: number;
  skippedCount: number;
  errorCount: number;
}
