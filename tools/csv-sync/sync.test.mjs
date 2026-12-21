// Grand House Update 07 — local mock tests (fake data only, no Supabase).
// Run from the project root:  node --test tools/csv-sync/sync.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rename } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  emptyRow, parseCsv, serializeCsv, planSync, executePlan,
  buildOutputRows, nextBase, hashRow,
} from './sync-core.mjs';

function account(overrides = {}) {
  return {
    ...emptyRow(),
    account_id: 'acc-1',
    game: 'FC27',
    email: 'one@example.com',
    password: 'fake-pass-1',
    backup_codes: '1111 2222',
    updated_at: '2026-12-15T00:00:00Z',
    ...overrides,
  };
}

function baseOf(rows) {
  return Object.fromEntries(rows.map((r) => [r.account_id, hashRow(r)]));
}

// Mock adapter recording RPC-style calls and mutating a fake DB snapshot.
function mockAdapter(dbRows) {
  const calls = [];
  const byId = () => new Map(dbRows.map((r) => [r.account_id, r]));
  return {
    calls,
    async updateAccount(accountId, fields) {
      calls.push(['update_gaming_account', accountId, fields]);
      Object.assign(byId().get(accountId), fields);
    },
    async assign(accountId, slot, customerName, customerPhone, confirmPhoneUpdate, confirmOverwrite = false) {
      calls.push(['assign_account_slot', accountId, slot.key, customerName, customerPhone, confirmPhoneUpdate, confirmOverwrite]);
      const row = byId().get(accountId);
      const occupant = row[`${slot.key}_customer`];
      if (occupant && occupant !== customerName && !confirmOverwrite) {
        return { status: 'CONFLICT', reason: `occupied by ${occupant}` };
      }
      row[`${slot.key}_customer`] = customerName;
      if (customerPhone !== null) row[`${slot.key}_phone`] = customerPhone;
      return { status: 'SUCCESS' };
    },
    async unassign(accountId, slot) {
      calls.push(['unassign_account_slot', accountId, slot.key]);
      const row = byId().get(accountId);
      row[`${slot.key}_customer`] = '';
      row[`${slot.key}_phone`] = '';
    },
    async createAccount(csvRow, slotAssignments) {
      calls.push(['create_gaming_account', csvRow.game, csvRow.email]);
      const row = { ...csvRow, account_id: `acc-new-${dbRows.length + 1}` };
      dbRows.push(row);
      for (const s of slotAssignments) {
        await this.assign(row.account_id, s.slot, s.customerName, s.customerPhone, false);
      }
      return row.account_id;
    },
  };
}

async function runCycle({ base, dbRows, csvRows }) {
  const plan = planSync({ base, dbRows, csvRows });
  const adapter = mockAdapter(dbRows);
  const result = await executePlan(plan, adapter);
  const preserveIds = new Set([...plan.preserveCsvIds, ...result.failedIds]);
  const outputRows = buildOutputRows({ dbRowsAfter: dbRows, csvRows, preserveIds });
  const newBase = nextBase({ previousBase: base, outputRows, preserveIds });
  return { plan, adapter, result, outputRows, newBase };
}

test('CSV round-trip: Arabic, quoted commas, BOM, phone leading zero / plus', () => {
  const row = account({
    ps5_primary_customer: 'أحمد, محمد "الكبير"',
    ps5_primary_phone: '01001234567',
    ps4_offline_customer: 'سارة',
    ps4_offline_phone: '+201001234567',
    backup_codes: '00112233',
  });
  const text = serializeCsv([row]);
  assert.ok(text.startsWith('\uFEFF'));
  const { rows } = parseCsv(text);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].ps5_primary_customer, 'أحمد, محمد "الكبير"');
  assert.equal(rows[0].ps5_primary_phone, '01001234567');
  assert.equal(rows[0].ps4_offline_phone, '+201001234567');
  assert.equal(rows[0].backup_codes, '00112233');
  assert.equal(rows[0].status, 'partial');
});

test('DB reservation reflects into the same CSV row in place', async () => {
  const before = account();
  const base = baseOf([before]);
  const dbRows = [account({ ps5_primary_customer: 'عميل التطبيق', ps5_primary_phone: '0111' })];
  const csvRows = [account()];
  const { plan, outputRows } = await runCycle({ base, dbRows, csvRows });
  assert.equal(plan.actions.length, 0);
  assert.equal(plan.conflicts.length, 0);
  assert.equal(outputRows.length, 1);
  assert.equal(outputRows[0].ps5_primary_customer, 'عميل التطبيق');
  assert.equal(outputRows[0].ps5_primary_phone, '0111');
});

test('manual CSV reservation becomes assign RPC with phone exactly as entered', async () => {
  const base = baseOf([account()]);
  const dbRows = [account()];
  const csvRows = [account({ ps4_secondary_customer: 'منى', ps4_secondary_phone: ' 0100-123 ' })];
  const { adapter, result, outputRows } = await runCycle({ base, dbRows, csvRows });
  assert.equal(result.failures.length, 0);
  assert.deepEqual(adapter.calls, [
    ['assign_account_slot', 'acc-1', 'ps4_secondary', 'منى', ' 0100-123 ', false, false],
  ]);
  assert.equal(outputRows[0].ps4_secondary_customer, 'منى');
});

test('clearing a slot in CSV unassigns; replacing occupant is direct', async () => {
  const occupied = account({ ps5_primary_customer: 'قديم', ps5_primary_phone: '0100' });
  const base = baseOf([occupied]);

  const cleared = await runCycle({
    base, dbRows: [structuredClone(occupied)], csvRows: [account()],
  });
  assert.deepEqual(cleared.adapter.calls, [['unassign_account_slot', 'acc-1', 'ps5_primary']]);

  const replaced = await runCycle({
    base,
    dbRows: [structuredClone(occupied)],
    csvRows: [account({ ps5_primary_customer: 'جديد', ps5_primary_phone: '0122' })],
  });
  assert.equal(replaced.plan.conflicts.length, 0);
  assert.deepEqual(replaced.adapter.calls, [
    ['assign_account_slot', 'acc-1', 'ps5_primary', 'جديد', '0122', false, true],
  ]);
  assert.equal(replaced.outputRows[0].ps5_primary_customer, 'جديد');
  assert.equal(replaced.outputRows[0].ps5_primary_phone, '0122');
});

test('both-sides edit of the same slot is a conflict, never newest-wins', async () => {
  const base = baseOf([account()]);
  const dbRows = [account({ ps5_offline_customer: 'عميل التطبيق' })];
  const csvRows = [account({ ps5_offline_customer: 'عميل الشيت' })];
  const { plan, adapter, outputRows } = await runCycle({ base, dbRows, csvRows });
  assert.equal(adapter.calls.length, 0);
  assert.equal(plan.conflicts.length, 1);
  assert.equal(outputRows[0].ps5_offline_customer, 'عميل الشيت');
});

test('deleting a CSV row does not delete from DB; row is restored with warning', async () => {
  const base = baseOf([account()]);
  const { plan, adapter, outputRows } = await runCycle({ base, dbRows: [account()], csvRows: [] });
  assert.equal(adapter.calls.length, 0);
  assert.equal(plan.deletedFromCsv.length, 1);
  assert.equal(plan.warnings.length, 1);
  assert.equal(outputRows.length, 1);
  assert.equal(outputRows[0].account_id, 'acc-1');
});

test('new CSV row without account_id creates account + slot assignments', async () => {
  const csvRows = [{
    ...emptyRow(), game: 'GTA VI', email: 'new@example.com',
    password: 'fake-pass-2', backup_codes: '3333',
    ps5_primary_customer: 'كريم', ps5_primary_phone: '0155',
  }];
  const dbRows = [];
  const { adapter, result, outputRows } = await runCycle({ base: {}, dbRows, csvRows });
  assert.equal(result.failures.length, 0);
  assert.deepEqual(adapter.calls.map((c) => c[0]), ['create_gaming_account', 'assign_account_slot']);
  assert.equal(outputRows.length, 1);
  assert.ok(outputRows[0].account_id.startsWith('acc-new-'));
  assert.equal(outputRows[0].ps5_primary_customer, 'كريم');
});

test('credential edit in CSV goes through update RPC; game change conflicts', async () => {
  const base = baseOf([account()]);
  const edited = await runCycle({
    base, dbRows: [account()], csvRows: [account({ password: 'fake-pass-changed' })],
  });
  assert.deepEqual(edited.adapter.calls, [
    ['update_gaming_account', 'acc-1', { password: 'fake-pass-changed' }],
  ]);

  const gameChanged = await runCycle({
    base, dbRows: [account()], csvRows: [account({ game: 'PES19' })],
  });
  assert.equal(gameChanged.adapter.calls.length, 0);
  assert.equal(gameChanged.plan.conflicts.length, 1);
});

test('phone-only edit for same customer confirms phone update explicitly', async () => {
  const occupied = account({ ps5_primary_customer: 'أحمد', ps5_primary_phone: '0100' });
  const base = baseOf([occupied]);
  const { adapter } = await runCycle({
    base,
    dbRows: [structuredClone(occupied)],
    csvRows: [account({ ps5_primary_customer: 'أحمد', ps5_primary_phone: '0122' })],
  });
  assert.deepEqual(adapter.calls, [
    ['assign_account_slot', 'acc-1', 'ps5_primary', 'أحمد', '0122', true, false],
  ]);
});

test('no sync loop: second cycle after write-back plans zero actions', async () => {
  const base = baseOf([account()]);
  const dbRows = [account()];
  const csvRows = [account({ ps5_primary_customer: 'أحمد', ps5_primary_phone: '0100' })];
  const first = await runCycle({ base, dbRows, csvRows });
  assert.equal(first.adapter.calls.length, 1);

  // Simulate the written CSV being read back next cycle.
  const reread = parseCsv(serializeCsv(first.outputRows)).rows;
  const second = await runCycle({ base: first.newBase, dbRows, csvRows: reread });
  assert.equal(second.plan.actions.length, 0);
  assert.equal(second.plan.conflicts.length, 0);
});

test('atomic write pattern: temp file + rename keeps original on failure', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'grand-house-sync-'));
  const target = path.join(dir, 'grand-house-accounts.csv');
  await writeFile(target, 'original', 'utf8');
  const tmp = `${target}.tmp-test`;
  await writeFile(tmp, 'updated', 'utf8');
  assert.equal(await readFile(target, 'utf8'), 'original');
  await rename(tmp, target);
  assert.equal(await readFile(target, 'utf8'), 'updated');
});
