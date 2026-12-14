import { ACCOUNT_SLOTS } from '../config/slots.config';
import {
  CSV_REQUIRED_HEADERS,
  CsvAccountRow,
  CsvColumnHeader,
  CsvConflictPolicy,
  CsvParsedDocument,
  CsvRowImportResult,
  CsvRowPreview,
  CsvSlotConflict,
  GamingAccountWithMeta,
} from '../types';
import { cleanCustomerDisplayName, normalizeCustomerName } from './slotMapper';
import { isValidEmail } from './validators';

/**
 * RFC-4180 compliant CSV parser supporting UTF-8 BOM, quoted fields,
 * embedded commas, escaped quotes (""), CRLF/LF endings, and Unicode/Arabic text.
 */
export function parseCsvMatrix(rawInput: string): string[][] {
  const text = rawInput.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          currentCell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        currentCell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(currentCell);
      currentCell = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') {
        i += 1;
      }
      currentRow.push(currentCell);
      if (currentRow.some((cell) => cell.trim() !== '')) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentCell = '';
    } else if (ch === '\n') {
      currentRow.push(currentCell);
      if (currentRow.some((cell) => cell.trim() !== '')) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentCell = '';
    } else {
      currentCell += ch;
    }
  }

  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell);
    if (currentRow.some((cell) => cell.trim() !== '')) {
      rows.push(currentRow);
    }
  }

  return rows;
}

export function buildCsvPreview(
  rawCsvText: string,
  existingGameAccounts: GamingAccountWithMeta[],
  conflictPolicy: CsvConflictPolicy
): CsvParsedDocument {
  const matrix = parseCsvMatrix(rawCsvText);

  if (matrix.length === 0) {
    return {
      headersError: 'The uploaded CSV file is empty.',
      rows: [],
      summary: {
        totalRows: 0,
        validRows: 0,
        invalidRows: 0,
        duplicateRows: 0,
        totalOccupiedSlots: 0,
        potentialSlotConflictsCount: 0,
      },
    };
  }

  const rawHeaders = matrix[0].map((h) => h.trim().toLowerCase());
  const headerIndexMap = new Map<CsvColumnHeader, number>();

  for (const required of CSV_REQUIRED_HEADERS) {
    const idx = rawHeaders.indexOf(required);
    if (idx !== -1) {
      headerIndexMap.set(required, idx);
    }
  }

  const missingHeaders = CSV_REQUIRED_HEADERS.filter((h) => !headerIndexMap.has(h));
  if (missingHeaders.length > 0) {
    return {
      headersError: `Missing required CSV columns: ${missingHeaders.join(', ')}`,
      rows: [],
      summary: {
        totalRows: 0,
        validRows: 0,
        invalidRows: 0,
        duplicateRows: 0,
        totalOccupiedSlots: 0,
        potentialSlotConflictsCount: 0,
      },
    };
  }

  const existingByEmail = new Map<string, GamingAccountWithMeta>();
  for (const acc of existingGameAccounts) {
    existingByEmail.set(acc.email.trim().toLowerCase(), acc);
  }

  const seenCsvEmails = new Set<string>();
  const rows: CsvRowPreview[] = [];

  let validRows = 0;
  let invalidRows = 0;
  let duplicateRows = 0;
  let totalOccupiedSlots = 0;
  let potentialSlotConflictsCount = 0;

  for (let i = 1; i < matrix.length; i++) {
    const rawRow = matrix[i];
    const rowNumber = i + 1;
    const errors: string[] = [];

    if (rawRow.length !== matrix[0].length) {
      errors.push(
        `Column count mismatch (expected ${matrix[0].length}, got ${rawRow.length})`
      );
    }

    const getCol = (col: CsvColumnHeader): string => {
      const idx = headerIndexMap.get(col);
      return idx !== undefined && idx < rawRow.length ? rawRow[idx] : '';
    };

    const email = getCol('email').trim().toLowerCase();
    const password = getCol('password');
    const backupCodes = getCol('backup_codes').trim();

    if (!email) {
      errors.push('Email is required');
    } else if (!isValidEmail(email)) {
      errors.push('Invalid email format');
    }

    if (!password.trim()) {
      errors.push('Password is required');
    }

    if (!backupCodes) {
      errors.push('Backup codes are required');
    }

    const rowData: CsvAccountRow = {
      email,
      password,
      backup_codes: backupCodes,
      ps5_primary_account_name: cleanCustomerDisplayName(
        getCol('ps5_primary_account_name')
      ),
      ps5_secondary_account_name: cleanCustomerDisplayName(
        getCol('ps5_secondary_account_name')
      ),
      ps5_offline_account_name: cleanCustomerDisplayName(
        getCol('ps5_offline_account_name')
      ),
      ps4_primary_account_name: cleanCustomerDisplayName(
        getCol('ps4_primary_account_name')
      ),
      ps4_secondary_account_name: cleanCustomerDisplayName(
        getCol('ps4_secondary_account_name')
      ),
      ps4_offline_account_name: cleanCustomerDisplayName(
        getCol('ps4_offline_account_name')
      ),
    };

    const customerNames: string[] = [];
    for (const slot of ACCOUNT_SLOTS) {
      const customer = rowData[slot.key];
      if (customer) {
        customerNames.push(customer);
        if (customer.length > 80) {
          errors.push(`${slot.label} customer name exceeds 80 characters`);
        }
      }
    }

    const isDuplicateInCsv = Boolean(email && seenCsvEmails.has(email));
    if (email) {
      seenCsvEmails.add(email);
    }

    const existingAccount = email ? existingByEmail.get(email) : undefined;
    const isDuplicateInGame = Boolean(existingAccount);

    if (isDuplicateInCsv) {
      errors.push('Duplicate email inside this CSV file');
    }

    const potentialSlotConflicts: CsvSlotConflict[] = [];
    if (existingAccount && conflictPolicy === 'update') {
      for (const slot of ACCOUNT_SLOTS) {
        const incoming = rowData[slot.key];
        const existing = existingAccount[slot.key].trim();
        if (
          incoming &&
          existing &&
          normalizeCustomerName(incoming) !== normalizeCustomerName(existing)
        ) {
          potentialSlotConflicts.push({
            rowNumber,
            email,
            slotKey: slot.key,
            platform: slot.platform,
            accountType: slot.accountType,
            existingCustomer: existing,
            incomingCustomer: incoming,
          });
        }
      }
    }

    if (isDuplicateInGame && conflictPolicy === 'error') {
      errors.push('Email already exists in selected game');
    }

    let action: CsvRowPreview['action'] = 'insert';
    if (errors.length > 0) {
      action = 'error';
    } else if (isDuplicateInGame) {
      action = conflictPolicy === 'skip' ? 'skip' : 'update';
    }

    const isValid = errors.length === 0;
    if (isValid) validRows += 1;
    else invalidRows += 1;

    if (isDuplicateInCsv || isDuplicateInGame) duplicateRows += 1;
    totalOccupiedSlots += customerNames.length;
    potentialSlotConflictsCount += potentialSlotConflicts.length;

    rows.push({
      rowNumber,
      data: rowData,
      email,
      occupiedSlotsCount: customerNames.length,
      customerNames,
      isValid,
      isDuplicateInCsv,
      isDuplicateInGame,
      errors,
      potentialSlotConflicts,
      action,
    });
  }

  return {
    headersError: null,
    rows,
    summary: {
      totalRows: rows.length,
      validRows,
      invalidRows,
      duplicateRows,
      totalOccupiedSlots,
      potentialSlotConflictsCount,
    },
  };
}

export function sanitizeCsvCell(value: string | number | null | undefined): string {
  const raw = String(value ?? '');
  const formulaSafe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(formulaSafe)) {
    return `"${formulaSafe.replace(/"/g, '""')}"`;
  }
  return formulaSafe;
}

export function downloadCsvTemplate(): void {
  const headerLine = CSV_REQUIRED_HEADERS.join(',');
  const sampleRows = [
    [
      'account1@example.test',
      'ExamplePass123!',
      'CODE-1111; CODE-2222',
      'Ahmed Hassan',
      '',
      'أحمد علي',
      '',
      '',
      'Sara Mahmoud',
    ],
    [
      'account2@example.test',
      'ExamplePass456!',
      'CODE-3333; CODE-4444',
      '',
      'Omar Khaled',
      '',
      'Youssef Adel',
      '',
      '',
    ],
  ]
    .map((row) => row.map(sanitizeCsvCell).join(','))
    .join('\r\n');

  const csvContent = `\uFEFF${headerLine}\r\n${sampleRows}\r\n`;
  triggerCsvDownload(csvContent, 'playvault-accounts-template.csv');
}

export function downloadCsvErrorReport(
  results: CsvRowImportResult[],
  gameSlug: string
): void {
  const errorOrConflictRows = results.filter(
    (r) => r.status === 'error' || r.slotConflicts.length > 0
  );

  const headerLine = 'row_number,email,error_reason,import_status';
  const lines = errorOrConflictRows.map((row) => {
    const reasons: string[] = [];
    if (row.reason) reasons.push(row.reason);
    if (row.slotConflicts.length > 0) {
      reasons.push(
        row.slotConflicts
          .map(
            (c) =>
              `${c.platform} ${c.accountType} conflict (existing: ${c.existingCustomer}, csv: ${c.incomingCustomer})`
          )
          .join('; ')
      );
    }

    return [
      sanitizeCsvCell(row.rowNumber),
      sanitizeCsvCell(row.email),
      sanitizeCsvCell(reasons.join(' | ') || 'Unknown error'),
      sanitizeCsvCell(row.status),
    ].join(',');
  });

  const csvContent = `\uFEFF${headerLine}\r\n${lines.join('\r\n')}\r\n`;
  triggerCsvDownload(csvContent, `import-report-${gameSlug || 'game'}.csv`);
}

function triggerCsvDownload(csvContent: string, filename: string): void {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
