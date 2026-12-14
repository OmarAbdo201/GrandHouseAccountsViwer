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
import { cleanCustomerDisplayName, computeAccountMeta } from '../utils/slotMapper';
import {
  normalizeEgyptianPhoneNumber,
  validateAccountCreateInput,
  validateAccountUpdateInput,
  validateCustomerName,
  validateEgyptianPhoneNumber,
} from '../utils/validators';
import { encryptAccountCredentials } from './credentialService';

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
      customerPhone: string | null;
      phoneUpdated?: boolean;
      assignedAt: string;
    }
  | {
      status: 'CONFLICT';
      previousCustomerName: string;
    }
  | {
      status: 'PHONE_CONFLICT';
      customerName: string;
      existingPhoneNumber: string;
      incomingPhoneNumber: string;
    };

function assertSupabaseReady(): NonNullable<typeof supabase> {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error(
      'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your environment.'
    );
  }
  return supabase;
}

export async function createAccountRecord(
  input: AccountFormInput,
  sameGameAccounts: GamingAccount[]
): Promise<GamingAccountWithMeta> {
  const validationError = validateAccountCreateInput(input, sameGameAccounts);
  if (validationError) {
    throw new Error(validationError);
  }

  const client = assertSupabaseReady();
  const cleanEmail = input.email.trim().toLowerCase();
  const encrypted = await encryptAccountCredentials({
    password: input.password,
    backup_codes: input.backup_codes,
  });

  if (!encrypted.password_encrypted || !encrypted.backup_codes_encrypted) {
    throw new Error('Failed to encrypt account credentials.');
  }

  const { data, error } = await client.rpc('create_gaming_account', {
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

  const client = assertSupabaseReady();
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

  const { data, error } = await client.rpc('update_gaming_account', {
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
  forceUnassign: boolean
): Promise<DeleteAccountResult> {
  const client = assertSupabaseReady();

  const { data, error } = await client.rpc('delete_gaming_account', {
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
  const client = assertSupabaseReady();

  const { data, error } = await client.rpc('find_first_available_account', {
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
  if (matchedInMemory) {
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
 * Never overwrites an occupied slot or a differing customer phone number silently.
 */
export async function executeSlotAssignment(
  input: AssignSlotInput,
  targetAccount: GamingAccountWithMeta
): Promise<AssignSlotResult> {
  const customerError = validateCustomerName(input.customerName);
  if (customerError) {
    throw new Error(customerError);
  }

  let normalizedPhone: string | null = null;
  if (input.customerPhone && input.customerPhone.trim().length > 0) {
    const phoneError = validateEgyptianPhoneNumber(input.customerPhone, {
      required: false,
    });
    if (phoneError) {
      throw new Error(phoneError);
    }
    normalizedPhone = normalizeEgyptianPhoneNumber(input.customerPhone);
  }

  const client = assertSupabaseReady();
  const cleanName = cleanCustomerDisplayName(input.customerName);

  const { data, error } = await client.rpc('assign_account_slot', {
    p_account_id: input.accountId,
    p_customer_name: cleanName,
    p_platform: input.platform,
    p_account_type: input.accountType,
    p_confirm_overwrite: Boolean(input.confirmOverwrite),
    p_customer_phone: normalizedPhone,
    p_confirm_phone_update: Boolean(input.confirmPhoneUpdate),
  });

  if (error) {
    throw new Error(error.message);
  }

  const res = data as {
    status:
      | 'SUCCESS'
      | 'OCCUPIED_CONFIRM_REQUIRED'
      | 'PHONE_UPDATE_CONFIRM_REQUIRED'
      | 'NO_CHANGE';
    customer_name?: string;
    customer_phone?: string | null;
    phone_updated?: boolean;
    previous_customer_name?: string;
    existing_phone_number?: string;
    incoming_phone_number?: string;
  };

  if (res.status === 'OCCUPIED_CONFIRM_REQUIRED') {
    return {
      status: 'CONFLICT',
      previousCustomerName: res.previous_customer_name || 'another customer',
    };
  }

  if (res.status === 'PHONE_UPDATE_CONFIRM_REQUIRED') {
    return {
      status: 'PHONE_CONFLICT',
      customerName: res.customer_name || cleanName,
      existingPhoneNumber: res.existing_phone_number || '',
      incomingPhoneNumber: res.incoming_phone_number || normalizedPhone || '',
    };
  }

  return {
    status: 'SUCCESS',
    accountId: targetAccount.id,
    accountEmail: targetAccount.email,
    customerName: res.customer_name || cleanName,
    customerPhone: res.customer_phone ?? normalizedPhone ?? null,
    phoneUpdated: Boolean(res.phone_updated),
    assignedAt: new Date().toISOString(),
  };
}

export async function fetchCustomersDirectory(
  games: Game[]
): Promise<CustomerWithAssignments[]> {
  const client = assertSupabaseReady();
  const gameNameMap = new Map(games.map((g) => [g.id, g.name]));

  const { data, error } = await client
    .from('customers')
    .select(
      `
      id,
      name,
      normalized_name,
      phone_number,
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
    phone_number: string | null;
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
      phoneNumber: row.phone_number ?? null,
      createdAt: row.created_at,
      activeAssignmentsCount: details.length,
      assignments: details,
    };
  });
}

export async function fetchAssignmentHistory(
  games: Game[]
): Promise<AssignmentHistoryRecord[]> {
  const client = assertSupabaseReady();
  const gameNameMap = new Map(games.map((g) => [g.id, g.name]));

  const { data, error } = await client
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
      customer:customers!assignment_history_customer_id_fkey ( name, phone_number ),
      previous_customer:customers!assignment_history_previous_customer_id_fkey ( name, phone_number )
    `
    )
    .order('created_at', { ascending: false })
    .limit(200);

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
    customer:
      | { name: string; phone_number?: string | null }
      | { name: string; phone_number?: string | null }[]
      | null;
    previous_customer:
      | { name: string; phone_number?: string | null }
      | { name: string; phone_number?: string | null }[]
      | null;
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
      customerPhone: cust?.phone_number ?? null,
      previousCustomerId: row.previous_customer_id,
      previousCustomerName: prevCust?.name ?? null,
      previousCustomerPhone: prevCust?.phone_number ?? null,
      platform: row.platform,
      accountType: row.account_type,
      action: row.action,
      createdAt: row.created_at,
    };
  });
}
