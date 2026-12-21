// Grand House Admin — Update 07: local CSV two-way sync (Windows runner).
//
// Watches one fixed CSV file on this machine and the Supabase database, and
// keeps them in sync both ways:
//   - App/database changes (add account, reserve for a customer, edits)
//     appear in the same CSV file, updating the row in place.
//   - Manual CSV edits go back through the app's existing RPCs
//     (create/update_gaming_account, assign/unassign_account_slot), so
//     assignment_history and occupied-slot protection stay intact.
//
// Auth: logs in as a normal admin via Supabase Auth using the publishable
// (anon) key + email/password from the LOCAL config file. No service_role
// key anywhere; RLS and is_admin() apply exactly as in the web app.
//
// Usage (from the project root, after `npm install`):
//   node tools/csv-sync/sync.mjs              watch mode (default)
//   node tools/csv-sync/sync.mjs --once       one sync cycle, then exit
//   node tools/csv-sync/sync.mjs --init-from-db
//        overwrite the CSV from the database (first setup / recovery)

import { readFile, writeFile, rename, unlink, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  SLOTS, emptyRow, parseCsv, serializeCsv, planSync, executePlan,
  buildOutputRows, nextBase, hashValue,
} from './sync-core.mjs';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(scriptDir, '..', '..');
const configPath = path.join(scriptDir, 'sync.config.json');
const statePath = path.join(scriptDir, '.sync-state.json');
const conflictLogPath = path.join(scriptDir, 'sync-conflicts.log');

const args = new Set(process.argv.slice(2));
const once = args.has('--once');
const initFromDb = args.has('--init-from-db');

function log(msg) {
  console.log(`[${new Date().toLocaleTimeString('en-GB')}] ${msg}`);
}

async function loadConfig() {
  let fileConfig = {};
  if (existsSync(configPath)) {
    fileConfig = JSON.parse(await readFile(configPath, 'utf8'));
  }
  const config = {
    // GRAND_HOUSE_* is current (Update 11 rename); PLAYVAULT_* still works.
    supabaseUrl: process.env.GRAND_HOUSE_SUPABASE_URL || process.env.PLAYVAULT_SUPABASE_URL || fileConfig.supabaseUrl || '',
    supabaseAnonKey: process.env.GRAND_HOUSE_SUPABASE_ANON_KEY || process.env.PLAYVAULT_SUPABASE_ANON_KEY || fileConfig.supabaseAnonKey || '',
    adminEmail: process.env.GRAND_HOUSE_ADMIN_EMAIL || process.env.PLAYVAULT_ADMIN_EMAIL || fileConfig.adminEmail || '',
    adminPassword: process.env.GRAND_HOUSE_ADMIN_PASSWORD || process.env.PLAYVAULT_ADMIN_PASSWORD || fileConfig.adminPassword || '',
    // Default sheet: keep using the existing pre-rename file when present so
    // the rename never orphans it or creates a duplicate; new setups get
    // grand-house-accounts.csv. An explicit csvPath/env always wins.
    csvPath: process.env.GRAND_HOUSE_CSV_PATH || process.env.PLAYVAULT_CSV_PATH || fileConfig.csvPath
      || (existsSync(path.resolve(projectRoot, 'playvault-accounts.csv'))
        ? 'playvault-accounts.csv'
        : 'grand-house-accounts.csv'),
    pollSeconds: Number(fileConfig.pollSeconds) > 0 ? Number(fileConfig.pollSeconds) : 15,
  };
  const missing = ['supabaseUrl', 'supabaseAnonKey', 'adminEmail', 'adminPassword']
    .filter((k) => !config[k]);
  if (missing.length > 0) {
    console.error(
      `Missing settings: ${missing.join(', ')}\n` +
      `Copy tools/csv-sync/sync.config.example.json to tools/csv-sync/sync.config.json ` +
      `and fill in the values locally (the file is excluded from git).`,
    );
    process.exit(1);
  }
  if (/service_role/i.test(config.supabaseAnonKey)) {
    console.error('Do not use the service_role key here. Use only the publishable/anon key.');
    process.exit(1);
  }
  config.csvAbsolutePath = path.isAbsolute(config.csvPath)
    ? config.csvPath
    : path.resolve(projectRoot, config.csvPath);
  return config;
}

async function createSupabase(config) {
  let createClient;
  try {
    ({ createClient } = await import('@supabase/supabase-js'));
  } catch {
    console.error('Cannot find @supabase/supabase-js. Run `npm install` in the project root first.');
    process.exit(1);
  }
  const supabase = createClient(config.supabaseUrl, config.supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: true },
  });
  const { error } = await supabase.auth.signInWithPassword({
    email: config.adminEmail,
    password: config.adminPassword,
  });
  if (error) {
    console.error(`Login failed: ${error.message}`);
    process.exit(1);
  }
  return supabase;
}

async function fetchAll(supabase, table, select, orderBy) {
  const pageSize = 1000;
  const rows = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase
      .from(table)
      .select(select)
      .order(orderBy, { ascending: true })
      .range(from, from + pageSize - 1);
    if (error) throw new Error(`Reading ${table} failed: ${error.message}`);
    rows.push(...(data ?? []));
    if (!data || data.length < pageSize) break;
  }
  return rows;
}

async function fetchDbRows(supabase) {
  const [games, accounts, assignments] = await Promise.all([
    fetchAll(supabase, 'games', 'id, name', 'name'),
    fetchAll(supabase, 'gaming_accounts', 'id, game_id, email, password, backup_codes, updated_at', 'created_at'),
    fetchAll(supabase, 'assignments', 'account_id, platform, account_type, customers ( name, phone_number )', 'created_at'),
  ]);
  const gameName = new Map(games.map((g) => [g.id, g.name]));
  const slotByPlatformType = new Map(SLOTS.map((s) => [`${s.platform}|${s.accountType}`, s.key]));

  const rowsById = new Map();
  for (const a of accounts) {
    const row = emptyRow();
    row.account_id = a.id;
    row.game = gameName.get(a.game_id) ?? '';
    row.email = a.email ?? '';
    row.password = a.password ?? '';
    row.backup_codes = a.backup_codes ?? '';
    row.updated_at = a.updated_at ?? '';
    rowsById.set(a.id, row);
  }
  for (const asg of assignments) {
    const row = rowsById.get(asg.account_id);
    const slotKey = slotByPlatformType.get(`${asg.platform}|${asg.account_type}`);
    if (!row || !slotKey) continue;
    const customer = Array.isArray(asg.customers) ? asg.customers[0] : asg.customers;
    row[`${slotKey}_customer`] = customer?.name ?? '';
    row[`${slotKey}_phone`] = customer?.phone_number ?? '';
  }
  return [...rowsById.values()];
}

function makeAdapter(supabase) {
  const rpc = async (fn, params) => {
    const { data, error } = await supabase.rpc(fn, params);
    if (error) throw new Error(`${fn}: ${error.message}`);
    return data;
  };
  return {
    async updateAccount(accountId, fields) {
      await rpc('update_gaming_account', {
        p_account_id: accountId,
        p_email: fields.email ?? null,
        p_password: fields.password ?? null,
        p_backup_codes: fields.backup_codes ?? null,
      });
    },
    async assign(accountId, slot, customerName, customerPhone, confirmPhoneUpdate, confirmOverwrite = false) {
      const res = await rpc('assign_account_slot', {
        p_account_id: accountId,
        p_customer_name: customerName,
        p_platform: slot.platform,
        p_account_type: slot.accountType,
        p_confirm_overwrite: confirmOverwrite,
        p_customer_phone: customerPhone,
        p_confirm_phone_update: confirmPhoneUpdate,
      });
      if (res?.status === 'OCCUPIED_CONFIRM_REQUIRED') {
        return { status: 'CONFLICT', reason: `Slot ${slot.key} is reserved for "${res.previous_customer_name}" in the database - it was not overwritten` };
      }
      if (res?.status === 'PHONE_UPDATE_CONFIRM_REQUIRED') {
        return { status: 'CONFLICT', reason: `Customer "${res.customer_name}" has a saved number different from the sheet - edit the number in their current row if you meant to update it, or fix the sheet` };
      }
      return { status: res?.status ?? 'SUCCESS' };
    },
    async unassign(accountId, slot) {
      await rpc('unassign_account_slot', {
        p_account_id: accountId,
        p_platform: slot.platform,
        p_account_type: slot.accountType,
      });
    },
    async createAccount(csvRow, slotAssignments) {
      const game = await rpc('resolve_or_create_game', { p_name: csvRow.game });
      const created = await rpc('create_gaming_account', {
        p_game_id: game.id,
        p_email: csvRow.email,
        p_password: csvRow.password,
        p_backup_codes: csvRow.backup_codes,
      });
      for (const s of slotAssignments) {
        const res = await this.assign(created.id, s.slot, s.customerName, s.customerPhone, false);
        if (res.status === 'CONFLICT') throw new Error(res.reason);
      }
      return created.id;
    },
  };
}

// Atomic write: temp file in the same folder, then rename over the target.
// If Excel (or anything else) locks the CSV, retry briefly and then report
// pending instead of corrupting or losing the update; the next cycle retries.
async function writeFileAtomic(targetPath, content) {
  await mkdir(path.dirname(targetPath), { recursive: true });
  const tmpPath = `${targetPath}.tmp-${process.pid}`;
  await writeFile(tmpPath, content, 'utf8');
  let lastError;
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      await rename(tmpPath, targetPath);
      return true;
    } catch (err) {
      lastError = err;
      if (!['EBUSY', 'EPERM', 'EACCES'].includes(err.code)) break;
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
  await unlink(tmpPath).catch(() => {});
  log(`WARNING: CSV file is locked (probably open in Excel) - update is pending and will retry automatically: ${lastError.code}`);
  return false;
}

async function loadState() {
  if (!existsSync(statePath)) return { base: {}, lastCsvHash: '' };
  try {
    const parsed = JSON.parse(await readFile(statePath, 'utf8'));
    return { base: parsed.base ?? {}, lastCsvHash: parsed.lastCsvHash ?? '' };
  } catch {
    log('WARNING: Sync state file is corrupted - treating this as a first run (any difference will be flagged as a conflict for review)');
    return { base: {}, lastCsvHash: '' };
  }
}

async function saveState(state) {
  await writeFileAtomic(statePath, JSON.stringify(state, null, 2));
}

async function reportIssues(conflicts, failures, warnings) {
  for (const w of warnings) log(`ℹ️ ${w}`);
  const issues = [...conflicts, ...failures];
  for (const issue of issues) {
    log(`CONFLICT/FAILED ${issue.email || issue.accountId}: ${issue.reason}`);
  }
  if (issues.length > 0) {
    const lines = issues.map(
      (i) => `${new Date().toISOString()}\t${i.email || i.accountId}\t${i.reason}`,
    );
    await writeFile(conflictLogPath, lines.join('\r\n') + '\r\n', { encoding: 'utf8', flag: 'a' })
      .catch(() => {});
  }
}

async function syncCycle(supabase, config, state) {
  const csvExists = existsSync(config.csvAbsolutePath);
  const csvText = csvExists ? await readFile(config.csvAbsolutePath, 'utf8') : '';
  const csvHash = hashValue(csvText);

  const dbRows = await fetchDbRows(supabase);

  if (initFromDb || !csvExists) {
    const rows = [...dbRows].sort(
      (a, b) => a.game.localeCompare(b.game) || a.email.localeCompare(b.email),
    );
    const content = serializeCsv(rows);
    if (await writeFileAtomic(config.csvAbsolutePath, content)) {
      state.base = nextBase({ previousBase: {}, outputRows: rows, preserveIds: new Set() });
      state.lastCsvHash = hashValue(content);
      await saveState(state);
      log(`OK: CSV file written from the database (${rows.length} accounts): ${config.csvAbsolutePath}`);
    }
    return;
  }

  let csvRows;
  try {
    const parsed = parseCsv(csvText);
    csvRows = parsed.rows;
    for (const w of parsed.warnings) log(`⚠️ ${w}`);
  } catch (err) {
    log(`WARNING: ${err.message} - skipping this cycle and retrying`);
    return;
  }

  const plan = planSync({ base: state.base, dbRows, csvRows });
  const { applied, failures, failedIds } = await executePlan(plan, makeAdapter(supabase));
  for (const a of applied) log(`✔️ ${a}`);
  await reportIssues(plan.conflicts, failures, plan.warnings);

  const preserveIds = new Set([...plan.preserveCsvIds, ...failedIds]);
  const dbRowsAfter = applied.length > 0 ? await fetchDbRows(supabase) : dbRows;
  const outputRows = buildOutputRows({ dbRowsAfter, csvRows, preserveIds });
  const content = serializeCsv(outputRows);

  if (hashValue(content) === csvHash && applied.length === 0) {
    return; // already in sync; avoid touching the file (and any sync loop)
  }
  if (await writeFileAtomic(config.csvAbsolutePath, content)) {
    state.base = nextBase({ previousBase: state.base, outputRows, preserveIds });
    state.lastCsvHash = hashValue(content);
    await saveState(state);
    if (applied.length === 0) log('OK: Database updates reflected in the CSV file');
  }
  // If the write is pending (Excel lock), base is intentionally not advanced:
  // the next cycle recomputes and retries, and RPCs are idempotent here.
}

async function main() {
  const config = await loadConfig();
  const supabase = await createSupabase(config);
  const state = await loadState();
  log(`Grand House sync is running - File: ${config.csvAbsolutePath} - Checking every ${config.pollSeconds} seconds. To stop: Ctrl+C`);

  await syncCycle(supabase, config, state).catch((err) => log(`❌ ${err.message}`));
  if (once || initFromDb) return;

  for (;;) {
    await new Promise((r) => setTimeout(r, config.pollSeconds * 1000));
    await syncCycle(supabase, config, state).catch((err) => log(`❌ ${err.message}`));
  }
}

main();
