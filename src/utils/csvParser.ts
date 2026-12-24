import { ACCOUNT_SLOTS } from '../config/slots.config';
import { translateStored as tr } from '../i18n/language';
import {
  CSV_GAME_HEADERS,
  CSV_HEADER_ALIASES,
  CSV_REQUIRED_HEADERS,
  CsvAccountRow,
  CsvColumnHeader,
  CsvConflictPolicy,
  CsvDuplicateCustomerWarning,
  CsvParsedDocument,
  CsvRowImportResult,
  CsvRowPreview,
  CsvSlotConflict,
  GamingAccountWithMeta,
} from '../types';
import { cleanCustomerDisplayName, normalizeCustomerName } from './slotMapper';
import { isValidEmail, normalizeGameName, validateGameName } from './validators';

/**
 * Extracts and normalizes the target game name from an uploaded CSV filename.
 * Examples:
 * - "FC27.csv" -> "FC27"
 * - "  GTA   VI .CSV" -> "GTA VI"
 * - "PES19.csv" -> "PES19"
 */
export function extractGameNameFromFilename(filename: string): string {
  const baseName = (filename.split(/[/\\]/).pop() ?? filename).trim();
  const withoutExtension = baseName.replace(/\.csv$/i, '');
  return normalizeGameName(withoutExtension);
}

/** True when the CSV header row has a games_name/game column (package files). */
export function hasCsvGameColumn(rawCsvText: string): boolean {
  const firstLine = rawCsvText.replace(/^\uFEFF/, '').split(/\r?\n/, 1)[0] ?? '';
  const headers = parseCsvMatrix(firstLine)[0]?.map((h) => h.trim().toLowerCase()) ?? [];
  return CSV_GAME_HEADERS.some((h) => headers.includes(h));
}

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
  existingAccountsByGame: Map<string, GamingAccountWithMeta[]>,
  conflictPolicy: CsvConflictPolicy,
  fallbackGameName = ''
): CsvParsedDocument {
  const matrix = parseCsvMatrix(rawCsvText);

  if (matrix.length === 0) {
    return {
      headersError: tr('The uploaded CSV file is empty.'),
      gameColumnPresent: false,
      gameGroups: [],
      rows: [],
      summary: {
        totalRows: 0,
        validRows: 0,
        invalidRows: 0,
        duplicateRows: 0,
        willImportCount: 0,
        willUpdateCount: 0,
        willSkipCount: 0,
        willRejectCount: 0,
        totalOccupiedSlots: 0,
        assignmentsToCreateCount: 0,
        potentialSlotConflictsCount: 0,
        duplicateCustomerWarnings: [],
      },
    };
  }

  const rawHeaders = matrix[0].map((h) => h.trim().toLowerCase());
  const headerIndexMap = new Map<CsvColumnHeader, number>();

  for (const required of CSV_REQUIRED_HEADERS) {
    let idx = rawHeaders.indexOf(required);
    if (idx === -1) {
      for (const alias of CSV_HEADER_ALIASES[required] ?? []) {
        idx = rawHeaders.indexOf(alias);
        if (idx !== -1) break;
      }
    }
    if (idx !== -1) {
      headerIndexMap.set(required, idx);
    }
  }

  const gameHeaderIndex = CSV_GAME_HEADERS.map((h) => rawHeaders.indexOf(h)).find(
    (idx) => idx !== -1
  );
  const gameColumnPresent = gameHeaderIndex !== undefined;

  const missingHeaders = CSV_REQUIRED_HEADERS.filter((h) => !headerIndexMap.has(h));
  if (missingHeaders.length > 0) {
    return {
      headersError: tr('Missing required CSV columns: {columns}', {
        columns: missingHeaders.join(', '),
      }),
      gameColumnPresent,
      gameGroups: [],
      rows: [],
      summary: {
        totalRows: 0,
        validRows: 0,
        invalidRows: 0,
        duplicateRows: 0,
        willImportCount: 0,
        willUpdateCount: 0,
        willSkipCount: 0,
        willRejectCount: 0,
        totalOccupiedSlots: 0,
        assignmentsToCreateCount: 0,
        potentialSlotConflictsCount: 0,
        duplicateCustomerWarnings: [],
      },
    };
  }

  const existingByGameAndEmail = new Map<string, GamingAccountWithMeta>();
  for (const [gameName, accounts] of existingAccountsByGame) {
    for (const acc of accounts) {
      existingByGameAndEmail.set(
        `${normalizeGameName(gameName).toLowerCase()}|${acc.email.trim().toLowerCase()}`,
        acc
      );
    }
  }

  const seenCsvEmails = new Set<string>();
  const customerOccurrences = new Map<
    string,
    { displayName: string; rowNumbers: number[]; count: number }
  >();

  const rows: CsvRowPreview[] = [];

  let validRows = 0;
  let invalidRows = 0;
  let duplicateRows = 0;
  let willImportCount = 0;
  let willUpdateCount = 0;
  let willSkipCount = 0;
  let willRejectCount = 0;
  let totalOccupiedSlots = 0;
  let assignmentsToCreateCount = 0;
  let potentialSlotConflictsCount = 0;

  for (let i = 1; i < matrix.length; i++) {
    const rawRow = matrix[i];
    const rowNumber = i + 1;
    const errors: string[] = [];
    const warnings: string[] = [];

    if (rawRow.length !== matrix[0].length) {
      errors.push(
        tr('Column count mismatch (expected {expected}, got {actual})', {
          expected: matrix[0].length,
          actual: rawRow.length,
        })
      );
    }

    const getCol = (col: CsvColumnHeader): string => {
      const idx = headerIndexMap.get(col);
      return idx !== undefined && idx < rawRow.length ? rawRow[idx] : '';
    };

    // Package files: the games_name/game value is the game/package name
    // exactly as written (never split on '+' or any other separator).
    // Normal files: the filename game applies to every row.
    const gameName = gameColumnPresent
      ? normalizeGameName(rawRow[gameHeaderIndex!] ?? '')
      : normalizeGameName(fallbackGameName);
    if (!gameName) {
      errors.push(
        gameColumnPresent
          ? tr('Game/package name (games_name) is required for this row')
          : tr('Game name could not be detected from the filename')
      );
    } else {
      const gameNameError = validateGameName(gameName);
      if (gameNameError) errors.push(gameNameError);
    }

    const email = getCol('email').trim().toLowerCase();
    const password = getCol('password');
    const backupCodes = getCol('backup_codes').trim();

    if (!email) {
      errors.push(tr('Email is required'));
    } else if (!isValidEmail(email)) {
      errors.push(tr('Invalid email format'));
    }

    if (!password.trim()) {
      errors.push(tr('Password is required'));
    }

    if (!backupCodes) {
      errors.push(tr('Backup codes are required'));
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
    const rowCustomerSeen = new Set<string>();

    for (const slot of ACCOUNT_SLOTS) {
      const customer = rowData[slot.key];
      if (!customer) continue;

      customerNames.push(customer);
      if (customer.length > 80) {
        errors.push(
          tr('{slot} customer name exceeds 80 characters', { slot: slot.label })
        );
      }

      const normCust = normalizeCustomerName(customer);
      if (rowCustomerSeen.has(normCust)) {
        warnings.push(
          tr('Same customer ({customer}) appears in multiple slots on this row', {
            customer,
          })
        );
      }
      rowCustomerSeen.add(normCust);

      const existingOcc = customerOccurrences.get(normCust);
      if (existingOcc) {
        existingOcc.count += 1;
        if (!existingOcc.rowNumbers.includes(rowNumber)) {
          existingOcc.rowNumbers.push(rowNumber);
        }
      } else {
        customerOccurrences.set(normCust, {
          displayName: customer,
          rowNumbers: [rowNumber],
          count: 1,
        });
      }
    }

    const duplicateKey = `${gameName.toLowerCase()}|${email}`;
    const isDuplicateInCsv = Boolean(email && seenCsvEmails.has(duplicateKey));
    if (email) {
      seenCsvEmails.add(duplicateKey);
    }

    const existingAccount = email
      ? existingByGameAndEmail.get(duplicateKey)
      : undefined;
    const isDuplicateInGame = Boolean(existingAccount);

    if (isDuplicateInCsv) {
      errors.push(tr('Duplicate email inside this CSV file'));
    }

    const potentialSlotConflicts: CsvSlotConflict[] = [];
    if (existingAccount && conflictPolicy === 'update' && !isDuplicateInCsv) {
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
      errors.push(tr('Account email already exists in this game'));
    }

    let action: CsvRowPreview['action'] = 'insert';
    if (errors.length > 0) {
      action = 'reject';
    } else if (isDuplicateInGame) {
      action = conflictPolicy === 'skip' ? 'skip' : 'update';
    }

    const isValid = errors.length === 0;
    if (isValid) validRows += 1;
    else invalidRows += 1;

    if (action === 'insert') {
      willImportCount += 1;
      assignmentsToCreateCount += customerNames.length;
    } else if (action === 'update') {
      willUpdateCount += 1;
      for (const slot of ACCOUNT_SLOTS) {
        const incoming = rowData[slot.key];
        if (!incoming) continue;
        const existing = existingAccount?.[slot.key].trim() ?? '';
        if (!existing) {
          assignmentsToCreateCount += 1;
        }
      }
    } else if (action === 'skip') {
      willSkipCount += 1;
    } else {
      willRejectCount += 1;
    }

    if (isDuplicateInCsv || isDuplicateInGame) duplicateRows += 1;
    totalOccupiedSlots += customerNames.length;
    potentialSlotConflictsCount += potentialSlotConflicts.length;

    rows.push({
      rowNumber,
      gameName,
      data: rowData,
      email,
      occupiedSlotsCount: customerNames.length,
      customerNames,
      isValid,
      isDuplicateInCsv,
      isDuplicateInGame,
      errors,
      warnings,
      potentialSlotConflicts,
      action,
    });
  }

  const duplicateCustomerWarnings: CsvDuplicateCustomerWarning[] = Array.from(
    customerOccurrences.entries()
  )
    .filter(([, info]) => info.count > 1)
    .map(([normalizedName, info]) => ({
      normalizedName,
      displayName: info.displayName,
      occurrences: info.count,
      rowNumbers: info.rowNumbers,
    }));

  const gameGroupsMap = new Map<string, number>();
  for (const row of rows) {
    if (!row.gameName) continue;
    const key = row.gameName.toLowerCase();
    const existingKey = [...gameGroupsMap.keys()].find(
      (k) => k.toLowerCase() === key
    );
    gameGroupsMap.set(existingKey ?? row.gameName, (gameGroupsMap.get(existingKey ?? row.gameName) ?? 0) + 1);
  }

  return {
    headersError: null,
    gameColumnPresent,
    gameGroups: [...gameGroupsMap.entries()].map(([gameName, rowCount]) => ({
      gameName,
      rowCount,
    })),
    rows,
    summary: {
      totalRows: rows.length,
      validRows,
      invalidRows,
      duplicateRows,
      willImportCount,
      willUpdateCount,
      willSkipCount,
      willRejectCount,
      totalOccupiedSlots,
      assignmentsToCreateCount,
      potentialSlotConflictsCount,
      duplicateCustomerWarnings,
    },
  };
}

export function sanitizeCsvCell(
  value: string | number | null | undefined
): string {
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
  triggerCsvDownload(csvContent, 'FC27.csv');
}

export function downloadCsvErrorReport(
  results: CsvRowImportResult[],
  gameSlug: string
): void {
  const errorOrConflictRows = results.filter(
    (r) =>
      r.status === 'error' ||
      r.status === 'rejected' ||
      r.slotConflicts.length > 0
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
              tr(
                '{platform} {accountType} conflict (existing: {existingCustomer}, csv: {incomingCustomer})',
                {
                  platform: c.platform,
                  accountType: c.accountType,
                  existingCustomer: c.existingCustomer,
                  incomingCustomer: c.incomingCustomer,
                }
              )
          )
          .join('; ')
      );
    }

    return [
      sanitizeCsvCell(row.rowNumber),
      sanitizeCsvCell(row.email),
      sanitizeCsvCell(reasons.join(' | ') || tr('Unknown error')),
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
