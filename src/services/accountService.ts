import { ACCOUNT_SLOTS } from '../config/slots.config';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import {
  AccountFormInput,
  AccountSlotType,
  AssignSlotInput,
  AssignmentHistoryRecord,
  CustomerAssignmentDetail,
  CustomerWithAssignments,
  Game,
  GamingAccount,
  GamingAccountWithMeta,
  PlayStationPlatform,
} from '../types';
import {
  cleanCustomerDisplayName,
  computeAccountMeta,
  getSlotKey,
  normalizeCustomerName,
} from '../utils/slotMapper';
import {
  validateAccountCreateInput,
  validateAccountUpdateInput,
  validateCustomerName,
} from '../utils/validators';
import {
  clearOfflinePreviewSecrets,
  encryptAccountCredentials,
  setOfflinePreviewSecrets,
} from './credentialService';

export interface UpdateAccountInput {
  email: string;
  password?: string;
  backup_codes?: string;
}

export type DeleteAccountResult =
  | { status: 'SUCCESS'; clearedAssignments: number }
  | { status: 'ACTIVE_ASSIGNMENTS_EXIST'; activeCount: number };

export type AssignSlotResult =
  | {
      status: 'SUCCESS';
      accountId: string;
      accountEmail: string;
      customerName: string;
      assignedAt: string;
    }
  | {
      status: 'CONFLICT';
      previousCustomerName: string;
    };

export async function createAccountRecord(
  input: AccountFormInput,
  sameGameAccounts: GamingAccount[]
): Promise<GamingAccountWithMeta> {
  const validationError = validateAccountCreateInput(input, sameGameAccounts);
  if (validationError) {
    throw new Error(validationError);
  }

  const cleanEmail = input.email.trim().toLowerCase();
  const encrypted = await encryptAccountCredentials({
    password: input.password,
    backup_codes: input.backup_codes,
  });

  if (!encrypted.password_encrypted || !encrypted.backup_codes_encrypted) {
    throw new Error('Failed to encrypt account credentials.');
  }

  if (!isSupabaseConfigured || !supabase) {
    const now = new Date().toISOString();
    const id = `acc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setOfflinePreviewSecrets(id, {
      password: input.password,
      backup_codes: input.backup_codes,
    });

    const created: GamingAccount = {
      id,
      gameId: input.gameId,
      email: cleanEmail,
      password: '••••••••••••',
      backup_codes: '••••••••••••',
      hasEncryptedCredentials: true,
      ps5_primary_account_name: '',
      ps5_secondary_account_name: '',
      ps5_offline_account_name: '',
      ps4_primary_account_name: '',
      ps4_secondary_account_name: '',
      ps4_offline_account_name: '',
      createdAt: now,
      updatedAt: now,
    };

    return computeAccountMeta(created);
  }

  const { data, error } = await supabase.rpc('create_gaming_account', {
    p_game_id: input.gameId,
    p_email: cleanEmail,
    p_password_encrypted: encrypted.password_encrypted,
    p_backup_codes_encrypted: encrypted.backup_codes_encrypted,
  });

  if (error) {
    throw new Error(error.message);
  }

  const row = data as {
    id: string;
    game_id: string;
    email: string;
    created_at: string;
    updated_at: string;
  };

  return computeAccountMeta({
    id: row.id,
    gameId: row.game_id,
    email: row.email,
    password: '••••••••••••',
    backup_codes: '••••••••••••',
    hasEncryptedCredentials: true,
    ps5_primary_account_name: '',
    ps5_secondary_account_name: '',
    ps5_offline_account_name: '',
    ps4_primary_account_name: '',
    ps4_secondary_account_name: '',
    ps4_offline_account_name: '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  });
}

export async function updateAccountRecord(
  accountId: string,
  input: UpdateAccountInput,
  sameGameAccounts: GamingAccountWithMeta[]
): Promise<{ email: string; updatedAt: string }> {
  const validationError = validateAccountUpdateInput(
    accountId,
    input,
    sameGameAccounts
  );
  if (validationError) {
    throw new Error(validationError);
  }

  const cleanEmail = input.email.trim().toLowerCase();
  const hasPasswordChange = Boolean(input.password && input.password.trim().length > 0);
  const hasBackupChange = Boolean(
    input.backup_codes && input.backup_codes.trim().length > 0
  );

  const encrypted =
    hasPasswordChange || hasBackupChange
      ? await encryptAccountCredentials({
          password: hasPasswordChange ? input.password : undefined,
          backup_codes: hasBackupChange ? input.backup_codes : undefined,
        })
      : { password_encrypted: null, backup_codes_encrypted: null };

  if (!isSupabaseConfigured || !supabase) {
    if (hasPasswordChange || hasBackupChange) {
      setOfflinePreviewSecrets(accountId, {
        password: hasPasswordChange ? input.password : undefined,
        backup_codes: hasBackupChange ? input.backup_codes : undefined,
      });
    }
    return {
      email: cleanEmail,
      updatedAt: new Date().toISOString(),
    };
  }

  const { data, error } = await supabase.rpc('update_gaming_account', {
    p_account_id: accountId,
    p_email: cleanEmail,
    p_password_encrypted: encrypted.password_encrypted,
    p_backup_codes_encrypted: encrypted.backup_codes_encrypted,
  });

  if (error) {
    throw new Error(error.message);
  }

  const row = data as { email: string; updated_at: string };
  return {
    email: row.email,
    updatedAt: row.updated_at,
  };
}

export async function deleteAccountRecord(
  accountId: string,
  forceUnassign: boolean,
  localAccount?: GamingAccountWithMeta
): Promise<DeleteAccountResult> {
  if (!isSupabaseConfigured || !supabase) {
    const activeCount = localAccount?.occupiedSlotsCount ?? 0;
    if (activeCount > 0 && !forceUnassign) {
      return { status: 'ACTIVE_ASSIGNMENTS_EXIST', activeCount };
    }
    clearOfflinePreviewSecrets(accountId);
    return { status: 'SUCCESS', clearedAssignments: activeCount };
  }

  const { data, error } = await supabase.rpc('delete_gaming_account', {
    p_account_id: accountId,
    p_force_unassign: forceUnassign,
  });

  if (error) {
    throw new Error(error.message);
  }

  const result = data as {
    status: 'SUCCESS' | 'ACTIVE_ASSIGNMENTS_EXIST';
    active_count?: number;
    cleared_assignments?: number;
  };

  if (result.status === 'ACTIVE_ASSIGNMENTS_EXIST') {
    return {
      status: 'ACTIVE_ASSIGNMENTS_EXIST',
      activeCount: result.active_count ?? 0,
    };
  }

  return {
    status: 'SUCCESS',
    clearedAssignments: result.cleared_assignments ?? 0,
  };
}

/**
 * Option B: First Available Account Selection Algorithm
 * 1. Search strictly within selected gameId
 * 2. Order deterministically by created_at ASC, id ASC
 * 3. Select the FIRST account whose exact requested (platform, accountType) slot is empty
 */
export async function findFirstAvailableAccountForSlot(
  gameId: string,
  platform: PlayStationPlatform,
  accountType: AccountSlotType,
  gameAccounts: GamingAccountWithMeta[]
): Promise<GamingAccountWithMeta | null> {
  const slotKey = getSlotKey(platform, accountType);

  if (!isSupabaseConfigured || !supabase) {
    const sorted = [...gameAccounts]
      .filter((a) => a.gameId === gameId)
      .sort((a, b) => {
        const byCreated = a.createdAt.localeCompare(b.createdAt);
        if (byCreated !== 0) return byCreated;
        return a.id.localeCompare(b.id);
      });

    for (const candidate of sorted) {
      if (candidate[slotKey].trim().length === 0) {
        return candidate;
      }
    }
    return null;
  }

  const { data, error } = await supabase.rpc('find_first_available_account', {
    p_game_id: gameId,
    p_platform: platform,
    p_account_type: accountType,
  });

  if (error) {
    throw new Error(error.message);
  }

  const rpcPayload = data as {
    found: boolean;
    account?: {
      id: string;
      game_id: string;
      email: string;
      occupied_slots_count: number;
      created_at: string;
      updated_at: string;
    };
  };

  if (!rpcPayload.found || !rpcPayload.account) {
    return null;
  }

  const matchedInMemory = gameAccounts.find((a) => a.id === rpcPayload.account!.id);
  if (matchedInMemory && matchedInMemory[slotKey].trim().length === 0) {
    return matchedInMemory;
  }

  const occupiedCount = rpcPayload.account.occupied_slots_count ?? 0;
  return {
    id: rpcPayload.account.id,
    gameId: rpcPayload.account.game_id,
    email: rpcPayload.account.email,
    password: '••••••••••••',
    backup_codes: '••••••••••••',
    hasEncryptedCredentials: true,
    ps5_primary_account_name: '',
    ps5_secondary_account_name: '',
    ps5_offline_account_name: '',
    ps4_primary_account_name: '',
    ps4_secondary_account_name: '',
    ps4_offline_account_name: '',
    createdAt: rpcPayload.account.created_at,
    updatedAt: rpcPayload.account.updated_at,
    occupiedSlotsCount: occupiedCount,
    availableSlotsCount: ACCOUNT_SLOTS.length - occupiedCount,
    availabilityStatus:
      occupiedCount === 0
        ? 'available'
        : occupiedCount === ACCOUNT_SLOTS.length
        ? 'full'
        : 'partial',
  };
}

/**
 * Atomic slot assignment via assign_account_slot RPC.
 * Never overwrites an occupied slot silently: returns CONFLICT if another admin claimed it.
 */
export async function executeSlotAssignment(
  input: AssignSlotInput,
  targetAccount: GamingAccountWithMeta
): Promise<AssignSlotResult> {
  const customerError = validateCustomerName(input.customerName);
  if (customerError) {
    throw new Error(customerError);
  }

  const cleanName = cleanCustomerDisplayName(input.customerName);
  const slotKey = getSlotKey(input.platform, input.accountType);

  if (!isSupabaseConfigured || !supabase) {
    const existingOccupant = targetAccount[slotKey].trim();
    if (existingOccupant && !input.confirmOverwrite) {
      return {
        status: 'CONFLICT',
        previousCustomerName: existingOccupant,
      };
    }

    return {
      status: 'SUCCESS',
      accountId: targetAccount.id,
      accountEmail: targetAccount.email,
      customerName: cleanName,
      assignedAt: new Date().toISOString(),
    };
  }

  const { data, error } = await supabase.rpc('assign_account_slot', {
    p_account_id: input.accountId,
    p_customer_name: cleanName,
    p_platform: input.platform,
    p_account_type: input.accountType,
    p_confirm_overwrite: Boolean(input.confirmOverwrite),
  });

  if (error) {
    throw new Error(error.message);
  }

  const res = data as {
    status: 'SUCCESS' | 'OCCUPIED_CONFIRM_REQUIRED' | 'NO_CHANGE';
    customer_name?: string;
    previous_customer_name?: string;
  };

  if (res.status === 'OCCUPIED_CONFIRM_REQUIRED') {
    return {
      status: 'CONFLICT',
      previousCustomerName: res.previous_customer_name || 'another customer',
    };
  }

  return {
    status: 'SUCCESS',
    accountId: targetAccount.id,
    accountEmail: targetAccount.email,
    customerName: res.customer_name || cleanName,
    assignedAt: new Date().toISOString(),
  };
}

export function deriveCustomersFromAccounts(
  games: Game[],
  allAccounts: GamingAccountWithMeta[]
): CustomerWithAssignments[] {
  const gameNameMap = new Map(games.map((g) => [g.id, g.name]));
  const customerMap = new Map<string, CustomerWithAssignments>();

  for (const account of allAccounts) {
    const gameName = gameNameMap.get(account.gameId) ?? 'Unknown Game';

    for (const slot of ACCOUNT_SLOTS) {
      const displayName = cleanCustomerDisplayName(account[slot.key]);
      if (!displayName) continue;

      const normalized = normalizeCustomerName(displayName);
      const existing = customerMap.get(normalized);
      const detail: CustomerAssignmentDetail = {
        assignmentId: `${account.id}-${slot.key}`,
        accountId: account.id,
        accountEmail: account.email,
        gameId: account.gameId,
        gameName,
        platform: slot.platform,
        accountType: slot.accountType,
        assignedAt: account.updatedAt,
      };

      if (existing) {
        existing.assignments.push(detail);
        existing.activeAssignmentsCount = existing.assignments.length;
      } else {
        customerMap.set(normalized, {
          id: `cust-${normalized.replace(/\s+/g, '-')}`,
          name: displayName,
          normalizedName: normalized,
          createdAt: account.updatedAt,
          activeAssignmentsCount: 1,
          assignments: [detail],
        });
      }
    }
  }

  return Array.from(customerMap.values()).sort((a, b) =>
    a.name.localeCompare(b.name)
  );
}

export async function fetchCustomersDirectory(
  games: Game[],
  offlineAccounts: GamingAccountWithMeta[]
): Promise<CustomerWithAssignments[]> {
  if (!isSupabaseConfigured || !supabase) {
    return deriveCustomersFromAccounts(games, offlineAccounts);
  }

  const gameNameMap = new Map(games.map((g) => [g.id, g.name]));
  const { data, error } = await supabase
    .from('customers')
    .select(
      `
      id,
      name,
      normalized_name,
      created_at,
      assignments (
        id,
        platform,
        account_type,
        created_at,
        gaming_accounts (
          id,
          email,
          game_id
        )
      )
    `
    )
    .order('name', { ascending: true });

  if (error) {
    throw new Error(error.message);
  }

  interface SupabaseCustomerRow {
    id: string;
    name: string;
    normalized_name: string;
    created_at: string;
    assignments: Array<{
      id: string;
      platform: PlayStationPlatform;
      account_type: AccountSlotType;
      created_at: string;
      gaming_accounts:
        | { id: string; email: string; game_id: string }
        | { id: string; email: string; game_id: string }[]
        | null;
    }> | null;
  }

  return ((data ?? []) as unknown as SupabaseCustomerRow[]).map((row) => {
    const details: CustomerAssignmentDetail[] = [];

    for (const a of row.assignments ?? []) {
      const acct = Array.isArray(a.gaming_accounts)
        ? a.gaming_accounts[0]
        : a.gaming_accounts;
      if (!acct) continue;

      details.push({
        assignmentId: a.id,
        accountId: acct.id,
        accountEmail: acct.email,
        gameId: acct.game_id,
        gameName: gameNameMap.get(acct.game_id) ?? 'Unknown Game',
        platform: a.platform,
        accountType: a.account_type,
        assignedAt: a.created_at,
      });
    }

    return {
      id: row.id,
      name: row.name,
      normalizedName: row.normalized_name,
      createdAt: row.created_at,
      activeAssignmentsCount: details.length,
      assignments: details,
    };
  });
}

export async function fetchAssignmentHistory(
  games: Game[]
): Promise<AssignmentHistoryRecord[]> {
  if (!isSupabaseConfigured || !supabase) {
    return [];
  }

  const gameNameMap = new Map(games.map((g) => [g.id, g.name]));

  const { data, error } = await supabase
    .from('assignment_history')
    .select(
      `
      id,
      account_id,
      account_email_snapshot,
      game_id,
      customer_id,
      previous_customer_id,
      platform,
      account_type,
      action,
      created_at,
      customer:customers!assignment_history_customer_id_fkey ( name ),
      previous_customer:customers!assignment_history_previous_customer_id_fkey ( name )
    `
    )
    .order('created_at', { ascending: false })
    .limit(100);

  if (error) {
    throw new Error(error.message);
  }

  interface HistoryRow {
    id: string;
    account_id: string | null;
    account_email_snapshot: string;
    game_id: string;
    customer_id: string | null;
    previous_customer_id: string | null;
    platform: PlayStationPlatform | null;
    account_type: AccountSlotType | null;
    action: AssignmentHistoryRecord['action'];
    created_at: string;
    customer: { name: string } | { name: string }[] | null;
    previous_customer: { name: string } | { name: string }[] | null;
  }

  return ((data ?? []) as unknown as HistoryRow[]).map((row) => {
    const cust = Array.isArray(row.customer) ? row.customer[0] : row.customer;
    const prevCust = Array.isArray(row.previous_customer)
      ? row.previous_customer[0]
      : row.previous_customer;

    return {
      id: row.id,
      accountId: row.account_id ?? '',
      accountEmail: row.account_email_snapshot,
      gameId: row.game_id,
      gameName: gameNameMap.get(row.game_id) ?? 'Unknown Game',
      customerId: row.customer_id,
      customerName: cust?.name ?? null,
      previousCustomerId: row.previous_customer_id,
      previousCustomerName: prevCust?.name ?? null,
      platform: row.platform,
      accountType: row.account_type,
      action: row.action,
      createdAt: row.created_at,
    };
  });
}
