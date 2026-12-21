// Grand House Admin — Update 07: local CSV two-way sync (pure core, no I/O).
//
// One fixed CSV file holds every game. Rows are keyed by the stable
// `account_id`; edits update the row in place, never a new copy per save.
//
// Sync is a three-way comparison per account:
//   base = field hashes from the last state both sides agreed on
//          (stored in .sync-state.json — hashes only, no plaintext secrets)
//   db   = current Supabase snapshot
//   csv  = current file content
// A field changed on only one side propagates to the other. A field changed
// on both sides to different values is a conflict: that row is left untouched
// on both sides and reported, never resolved by silent newest-wins.
//
// Phone numbers live only in customers.phone_number in the database. The CSV
// repeats the assigned customer's phone next to each slot purely so it can be
// viewed/edited in the sheet; it is written back exactly as entered, with no
// validation or normalization, through the existing assign_account_slot RPC.

import { createHash } from 'node:crypto';

export const SLOTS = [
  { key: 'ps5_primary', platform: 'PS5', accountType: 'primary' },
  { key: 'ps5_secondary', platform: 'PS5', accountType: 'secondary' },
  { key: 'ps5_offline', platform: 'PS5', accountType: 'offline' },
  { key: 'ps4_primary', platform: 'PS4', accountType: 'primary' },
  { key: 'ps4_secondary', platform: 'PS4', accountType: 'secondary' },
  { key: 'ps4_offline', platform: 'PS4', accountType: 'offline' },
];

export const COLUMNS = [
  'account_id',
  'game',
  'email',
  'password',
  'backup_codes',
  ...SLOTS.flatMap((s) => [`${s.key}_customer`, `${s.key}_phone`]),
  'status',
  'updated_at',
];

// Fields that participate in change detection. `status` and `updated_at`
// are informational outputs from the database and are ignored on import.
const SCALAR_FIELDS = ['game', 'email', 'password', 'backup_codes'];
const TRACKED_FIELDS = [
  ...SCALAR_FIELDS,
  ...SLOTS.flatMap((s) => [`${s.key}_customer`, `${s.key}_phone`]),
];

export function emptyRow() {
  const row = { account_id: '', game: '', email: '', password: '', backup_codes: '', status: '', updated_at: '' };
  for (const s of SLOTS) {
    row[`${s.key}_customer`] = '';
    row[`${s.key}_phone`] = '';
  }
  return row;
}

export function computeStatus(row) {
  const occupied = SLOTS.filter((s) => (row[`${s.key}_customer`] ?? '') !== '').length;
  if (occupied === 0) return 'available';
  if (occupied === SLOTS.length) return 'full';
  return 'partial';
}

export function hashValue(value) {
  return createHash('sha256').update(String(value ?? ''), 'utf8').digest('hex');
}

export function hashRow(row) {
  const hashes = {};
  for (const field of TRACKED_FIELDS) hashes[field] = hashValue(row[field] ?? '');
  return hashes;
}

// ---------------------------------------------------------------------------
// CSV parse / serialize (RFC 4180, UTF-8 BOM, CRLF, Arabic-safe)
// ---------------------------------------------------------------------------

// Excel coerces cells that look like formulas (=, +, -, @) or numbers with
// leading zeros (phone numbers!) when a CSV is opened and re-saved. Prefix
// such cells with an apostrophe, which Excel treats as "text" and hides.
// Our parser strips that prefix back off, so values round-trip exactly.
const EXCEL_COERCE_RE = /^[=+\-@]|^0\d|^\d+$/;

function excelEscape(value) {
  return EXCEL_COERCE_RE.test(value) ? `'${value}` : value;
}

function excelUnescape(value) {
  if (value.startsWith("'") && EXCEL_COERCE_RE.test(value.slice(1))) {
    return value.slice(1);
  }
  return value;
}

export function serializeCsv(rows) {
  const lines = [COLUMNS.join(',')];
  for (const row of rows) {
    const cells = COLUMNS.map((col) => {
      let value = String(row[col] ?? '');
      if (col === 'status') value = computeStatus(row);
      value = excelEscape(value);
      if (/[",\r\n]/.test(value)) value = `"${value.replace(/"/g, '""')}"`;
      return value;
    });
    lines.push(cells.join(','));
  }
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

export function parseCsv(text) {
  const src = String(text ?? '').replace(/^\uFEFF/, '');
  const records = [];
  let record = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"' && field === '') {
      inQuotes = true;
    } else if (ch === ',') {
      record.push(field);
      field = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      record.push(field);
      field = '';
      records.push(record);
      record = [];
    } else {
      field += ch;
    }
  }
  if (inQuotes) throw new Error('CSV parse error: unterminated quoted field (file may still be saving)');
  if (field !== '' || record.length > 0) {
    record.push(field);
    records.push(record);
  }

  const nonEmpty = records.filter((r) => r.some((c) => c !== ''));
  if (nonEmpty.length === 0) return { rows: [], warnings: [] };

  const header = nonEmpty[0].map((h) => h.trim());
  const warnings = [];
  for (const col of ['account_id', 'game', 'email']) {
    if (!header.includes(col)) warnings.push(`Column ${col} is missing from the CSV file - make sure you did not rename any columns`);
  }

  const rows = nonEmpty.slice(1).map((cells) => {
    const row = emptyRow();
    header.forEach((col, idx) => {
      if (COLUMNS.includes(col)) row[col] = excelUnescape(cells[idx] ?? '');
    });
    row.account_id = row.account_id.trim();
    return row;
  });
  return { rows, warnings };
}

// ---------------------------------------------------------------------------
// Three-way planning
// ---------------------------------------------------------------------------

function changedVsBase(row, baseHashes, field) {
  if (!baseHashes) return null; // unknown direction
  return hashValue(row[field] ?? '') !== baseHashes[field];
}

const normName = (name) => String(name ?? '').trim().replace(/\s+/g, ' ').toLowerCase();

/**
 * @param {{base: Object<string,Object>, dbRows: object[], csvRows: object[]}} input
 * base maps account_id -> field hashes from the last agreed state.
 * @returns {{actions: object[], conflicts: object[], warnings: string[],
 *            preserveCsvIds: Set<string>, deletedFromCsv: string[]}}
 * Actions are executed through an adapter (see executePlan). Rows listed in
 * preserveCsvIds must be written back to the CSV exactly as the user left
 * them (conflicts / failed creations), never overwritten from the database.
 */
export function planSync({ base, dbRows, csvRows }) {
  const actions = [];
  const conflicts = [];
  const warnings = [];
  const preserveCsvIds = new Set();
  const deletedFromCsv = [];

  const dbById = new Map(dbRows.map((r) => [r.account_id, r]));
  const csvById = new Map();
  const newCsvRows = [];

  for (const row of csvRows) {
    if (!row.account_id) {
      newCsvRows.push(row);
    } else if (csvById.has(row.account_id)) {
      conflicts.push({ accountId: row.account_id, email: row.email, reason: 'Duplicate account_id in the CSV file - keep only one row per account' });
      preserveCsvIds.add(row.account_id);
    } else {
      csvById.set(row.account_id, row);
    }
  }

  // Same customer with two different phones in the sheet would flip-flop the
  // single customers.phone_number value. Stop those rows for review.
  const phonesByCustomer = new Map();
  for (const row of csvRows) {
    for (const s of SLOTS) {
      const name = normName(row[`${s.key}_customer`]);
      const phone = row[`${s.key}_phone`] ?? '';
      if (name && phone !== '') {
        if (!phonesByCustomer.has(name)) phonesByCustomer.set(name, new Set());
        phonesByCustomer.get(name).add(phone);
      }
    }
  }
  const multiPhoneCustomers = new Set(
    [...phonesByCustomer.entries()].filter(([, phones]) => phones.size > 1).map(([name]) => name),
  );

  // --- Rows present in the database ---------------------------------------
  for (const dbRow of dbRows) {
    const id = dbRow.account_id;
    const csvRow = csvById.get(id);
    const baseHashes = base[id];

    if (!csvRow) {
      if (baseHashes) {
        // Deleted from the sheet: never delete from the database. The row is
        // written back and the user is told.
        deletedFromCsv.push(id);
        warnings.push(`Row ${dbRow.email} (${dbRow.game}) was deleted from the sheet - deleting from the sheet does not delete from the database, so the row was restored. Delete the account from the app if that is what you meant.`);
      }
      continue; // new in DB (or restored): written to CSV from DB snapshot
    }

    const rowConflicts = [];
    const rowActions = [];

    for (const field of SCALAR_FIELDS) {
      const csvChanged = changedVsBase(csvRow, baseHashes, field);
      const dbChanged = changedVsBase(dbRow, baseHashes, field);
      const differ = (csvRow[field] ?? '') !== (dbRow[field] ?? '');
      if (!differ) continue;
      if (csvChanged === null) {
        rowConflicts.push(`First sync and ${field} differs; cannot tell which side is newer`);
      } else if (csvChanged && dbChanged) {
        rowConflicts.push(`${field} was edited in both the sheet and the app with different values`);
      } else if (csvChanged) {
        if (field === 'game') {
          rowConflicts.push('Changing the game of an existing account is not supported from the sheet - do it in the app, or delete and recreate');
        } else if ((csvRow[field] ?? '') === '') {
          rowConflicts.push(`${field} was cleared in the sheet; clearing this value is not supported`);
        } else {
          rowActions.push({ type: 'updateAccount', accountId: id, field, value: csvRow[field] });
        }
      }
      // db-only change: flows into the CSV on rewrite, nothing to do here.
    }

    for (const slot of SLOTS) {
      const nameField = `${slot.key}_customer`;
      const phoneField = `${slot.key}_phone`;
      const csvName = csvRow[nameField] ?? '';
      const dbName = dbRow[nameField] ?? '';
      const csvPhone = csvRow[phoneField] ?? '';
      const dbPhone = dbRow[phoneField] ?? '';
      if (csvName === dbName && csvPhone === dbPhone) continue;

      const csvChanged =
        changedVsBase(csvRow, baseHashes, nameField) || changedVsBase(csvRow, baseHashes, phoneField);
      const dbChanged =
        changedVsBase(dbRow, baseHashes, nameField) || changedVsBase(dbRow, baseHashes, phoneField);

      if (csvChanged === null) {
        rowConflicts.push(`First sync and slot ${slot.key} differs; cannot tell which side is newer`);
        continue;
      }
      if (csvChanged && dbChanged) {
        rowConflicts.push(`Slot ${slot.key} was edited in both the sheet and the app (sheet: "${csvName || 'empty'}" / app: "${dbName || 'empty'}")`);
        continue;
      }
      if (!csvChanged) continue; // DB wins into the sheet on rewrite

      // Sheet-side slot edit, database untouched since base.
      if (csvName !== '' && multiPhoneCustomers.has(normName(csvName))) {
        rowConflicts.push(`Customer "${csvName}" has more than one different phone number in the sheet - unify the number first`);
        continue;
      }
      if (dbName === '' && csvName !== '') {
        rowActions.push({
          type: 'assign', accountId: id, slot, customerName: csvName,
          customerPhone: csvPhone === '' ? null : csvPhone, confirmPhoneUpdate: false,
        });
      } else if (dbName !== '' && csvName === '') {
        rowActions.push({ type: 'unassign', accountId: id, slot });
      } else if (dbName !== '' && csvName !== '' && normName(csvName) !== normName(dbName)) {
        // Direct replacement from the sheet (user decision 2026-12-15):
        // writing a different customer over an occupied slot replaces the
        // occupant in one step via the RPC's explicit confirm_overwrite.
        // The both-sides-edit conflict above still stops for review.
        rowActions.push({
          type: 'assign', accountId: id, slot, customerName: csvName,
          customerPhone: csvPhone === '' ? null : csvPhone,
          confirmPhoneUpdate: false, confirmOverwrite: true, replacesName: dbName,
        });
      } else if (normName(csvName) === normName(dbName) && csvName !== '') {
        // Same customer, phone edited in the sheet: explicit intent, so the
        // RPC may update customers.phone_number. Clearing a phone is not
        // supported by the RPC; warn and let the DB value flow back.
        if (csvPhone === '') {
          warnings.push(`Phone number of "${dbName}" was cleared in the sheet - clearing the number is not supported, so the saved number will come back in the sheet`);
        } else {
          rowActions.push({
            type: 'assign', accountId: id, slot, customerName: dbName,
            customerPhone: csvPhone, confirmPhoneUpdate: true,
          });
        }
      } else if (csvName === '' && csvPhone !== '') {
        warnings.push(`There is a phone number in slot ${slot.key} with no customer name (${dbRow.email}) - ignored; the number is only saved with a customer`);
      }
    }

    if (rowConflicts.length > 0) {
      for (const reason of rowConflicts) conflicts.push({ accountId: id, email: dbRow.email, reason });
      preserveCsvIds.add(id);
    } else {
      actions.push(...rowActions);
    }
  }

  // --- Rows only in the sheet ---------------------------------------------
  for (const [id, csvRow] of csvById) {
    if (dbById.has(id)) continue;
    if (base[id]) {
      warnings.push(`Account ${csvRow.email} (${csvRow.game}) was deleted from the database, so its row will be removed from the sheet`);
    } else {
      conflicts.push({ accountId: id, email: csvRow.email, reason: 'account_id does not exist in the database - do not edit this column manually; for a new account leave it empty' });
      preserveCsvIds.add(id);
    }
  }

  // --- Brand-new sheet rows (no account_id) --------------------------------
  const seenNewKeys = new Set();
  for (const row of newCsvRows) {
    const key = `${normName(row.game)}|${String(row.email ?? '').trim().toLowerCase()}`;
    const missing = ['game', 'email', 'password', 'backup_codes'].filter((f) => (row[f] ?? '') === '');
    if (missing.length > 0) {
      conflicts.push({ accountId: '', email: row.email, reason: `New row is missing: ${missing.join(', ')}` });
      preserveCsvIds.add(`new:${key}`);
      continue;
    }
    if (seenNewKeys.has(key)) {
      conflicts.push({ accountId: '', email: row.email, reason: 'Duplicate new row for the same game and email' });
      preserveCsvIds.add(`new:${key}`);
      continue;
    }
    seenNewKeys.add(key);

    // A previous cycle may have created the account but failed to write the
    // CSV back (e.g. Excel lock). Adopt the existing account instead of
    // creating a duplicate.
    const existing = dbRows.find(
      (r) => normName(r.game) === normName(row.game)
        && r.email.toLowerCase() === String(row.email).trim().toLowerCase(),
    );
    if (existing && !base[existing.account_id]) {
      warnings.push(`New row ${row.email} already exists in the database, so it was linked to its account_id instead of creating a duplicate`);
      actions.push({ type: 'adoptAccount', accountId: existing.account_id, csvRow: row });
      continue;
    }
    if (existing) {
      conflicts.push({ accountId: '', email: row.email, reason: 'An account with this email already exists in this game - edit its existing row instead of adding a new row' });
      preserveCsvIds.add(`new:${key}`);
      continue;
    }

    const slotActions = [];
    let slotConflict = null;
    for (const slot of SLOTS) {
      const name = row[`${slot.key}_customer`] ?? '';
      const phone = row[`${slot.key}_phone`] ?? '';
      if (name === '') continue;
      if (multiPhoneCustomers.has(normName(name))) {
        slotConflict = `Customer "${name}" has more than one different phone number in the sheet`;
        break;
      }
      slotActions.push({ slot, customerName: name, customerPhone: phone === '' ? null : phone });
    }
    if (slotConflict) {
      conflicts.push({ accountId: '', email: row.email, reason: slotConflict });
      preserveCsvIds.add(`new:${key}`);
      continue;
    }
    actions.push({ type: 'createAccount', csvRow: row, slotAssignments: slotActions });
  }

  return { actions, conflicts, warnings, preserveCsvIds, deletedFromCsv };
}

/**
 * Execute planned actions through an adapter:
 *   adapter.updateAccount(accountId, {email?, password?, backup_codes?})
 *   adapter.assign(accountId, slot, customerName, customerPhone, confirmPhoneUpdate)
 *     -> resolves {status:'SUCCESS'|'NO_CHANGE'} or {status:'CONFLICT', reason}
 *   adapter.unassign(accountId, slot)
 *   adapter.createAccount(csvRow, slotAssignments) -> resolves new accountId
 * Returns {applied: string[], failures: {accountId, email, reason}[],
 *          failedIds: Set<string>} — failed rows must be preserved in the CSV
 * and retried next cycle; their base hashes must not advance.
 */
export async function executePlan(plan, adapter) {
  const applied = [];
  const failures = [];
  const failedIds = new Set();

  // Coalesce per-account scalar updates into one RPC call.
  const updatesByAccount = new Map();
  const rest = [];
  for (const action of plan.actions) {
    if (action.type === 'updateAccount') {
      if (!updatesByAccount.has(action.accountId)) updatesByAccount.set(action.accountId, {});
      updatesByAccount.get(action.accountId)[action.field] = action.value;
    } else {
      rest.push(action);
    }
  }

  for (const [accountId, fields] of updatesByAccount) {
    try {
      await adapter.updateAccount(accountId, fields);
      applied.push(`Updated account ${accountId}: ${Object.keys(fields).join(', ')}`);
    } catch (err) {
      failures.push({ accountId, email: '', reason: err.message });
      failedIds.add(accountId);
    }
  }

  for (const action of rest) {
    try {
      if (action.type === 'assign') {
        const res = await adapter.assign(
          action.accountId, action.slot, action.customerName,
          action.customerPhone, action.confirmPhoneUpdate,
          action.confirmOverwrite ?? false,
        );
        if (res.status === 'CONFLICT') {
          failures.push({ accountId: action.accountId, email: '', reason: res.reason });
          failedIds.add(action.accountId);
        } else {
          applied.push(action.replacesName
            ? `Replaced ${action.slot.key} occupant "${action.replacesName}" with "${action.customerName}"`
            : `Reserved ${action.slot.key} for "${action.customerName}"`);
        }
      } else if (action.type === 'unassign') {
        await adapter.unassign(action.accountId, action.slot);
        applied.push(`Cancelled reservation ${action.slot.key}`);
      } else if (action.type === 'createAccount') {
        const newId = await adapter.createAccount(action.csvRow, action.slotAssignments);
        applied.push(`Created account ${action.csvRow.email} (${newId})`);
      } else if (action.type === 'adoptAccount') {
        applied.push(`Linked row ${action.csvRow.email} to existing account ${action.accountId}`);
      }
    } catch (err) {
      const key = action.accountId
        ?? `new:${normName(action.csvRow?.game)}|${String(action.csvRow?.email ?? '').trim().toLowerCase()}`;
      failures.push({ accountId: action.accountId ?? '', email: action.csvRow?.email ?? '', reason: err.message });
      failedIds.add(key);
    }
  }

  return { applied, failures, failedIds };
}

/**
 * Build the rows to write back to the CSV after a cycle: database snapshot
 * (post-actions) in the sheet's existing row order, with conflicted/failed
 * sheet rows preserved verbatim, and brand-new database rows appended.
 */
export function buildOutputRows({ dbRowsAfter, csvRows, preserveIds }) {
  const dbById = new Map(dbRowsAfter.map((r) => [r.account_id, r]));
  const out = [];
  const written = new Set();

  for (const csvRow of csvRows) {
    const id = csvRow.account_id;
    const newKey = `new:${normName(csvRow.game)}|${String(csvRow.email ?? '').trim().toLowerCase()}`;
    if ((id && preserveIds.has(id)) || (!id && preserveIds.has(newKey))) {
      out.push(csvRow);
      if (id) written.add(id);
      continue;
    }
    if (id && dbById.has(id)) {
      out.push(dbById.get(id));
      written.add(id);
    }
    // id-less rows that were created/adopted reappear via dbRowsAfter below;
    // rows deleted in the DB drop out here.
  }

  const appended = dbRowsAfter
    .filter((r) => !written.has(r.account_id))
    .sort((a, b) => a.game.localeCompare(b.game) || a.email.localeCompare(b.email));
  out.push(...appended);
  return out;
}

/**
 * Next base hashes after a successful CSV write. Preserved (conflict/failed)
 * rows keep their previous base so the conflict is re-detected next cycle
 * instead of being silently absorbed.
 */
export function nextBase({ previousBase, outputRows, preserveIds }) {
  const base = {};
  for (const row of outputRows) {
    if (!row.account_id) continue;
    if (preserveIds.has(row.account_id)) {
      if (previousBase[row.account_id]) base[row.account_id] = previousBase[row.account_id];
    } else {
      base[row.account_id] = hashRow(row);
    }
  }
  return base;
}
