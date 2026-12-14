import { ACCOUNT_SLOTS, SLOT_KEY_MAP } from '../config/slots.config';
import {
  AccountAvailabilityStatus,
  AccountSlotAssignment,
  AccountSlotKey,
  AccountSlotType,
  DashboardStats,
  GamingAccount,
  GamingAccountWithMeta,
  PlayStationPlatform,
} from '../types';

export function getSlotKey(
  platform: PlayStationPlatform,
  accountType: AccountSlotType
): AccountSlotKey {
  return SLOT_KEY_MAP[platform][accountType];
}

export function normalizeCustomerName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function cleanCustomerDisplayName(name: string): string {
  return name.trim().replace(/\s+/g, ' ');
}

export function getSlotCustomerPhone(
  account: GamingAccountWithMeta,
  platform: PlayStationPlatform,
  accountType: AccountSlotType
): string | null {
  const matched = account.assignments.find(
    (a) => a.platform === platform && a.accountType === accountType
  );
  return matched?.customer.phoneNumber?.trim() || null;
}

export function computeAccountMeta(
  account: GamingAccount,
  assignments: AccountSlotAssignment[] = []
): GamingAccountWithMeta {
  const occupiedSlotsCount = ACCOUNT_SLOTS.reduce((count, slot) => {
    return account[slot.key].trim().length > 0 ? count + 1 : count;
  }, 0);

  const availableSlotsCount = ACCOUNT_SLOTS.length - occupiedSlotsCount;

  let availabilityStatus: AccountAvailabilityStatus = 'partial';
  if (occupiedSlotsCount === 0) {
    availabilityStatus = 'available';
  } else if (occupiedSlotsCount === ACCOUNT_SLOTS.length) {
    availabilityStatus = 'full';
  }

  return {
    ...account,
    occupiedSlotsCount,
    availableSlotsCount,
    availabilityStatus,
    assignments,
  };
}

export function computeDashboardStats(accounts: GamingAccountWithMeta[]): DashboardStats {
  const customerSet = new Set<string>();
  let availableAccounts = 0;
  let partialAccounts = 0;
  let fullAccounts = 0;
  let totalAssignedSlots = 0;

  for (const account of accounts) {
    if (account.availabilityStatus === 'available') availableAccounts += 1;
    else if (account.availabilityStatus === 'partial') partialAccounts += 1;
    else fullAccounts += 1;

    totalAssignedSlots += account.occupiedSlotsCount;

    for (const slot of ACCOUNT_SLOTS) {
      const occupant = account[slot.key].trim();
      if (occupant) {
        customerSet.add(normalizeCustomerName(occupant));
      }
    }
  }

  return {
    totalAccounts: accounts.length,
    availableAccounts,
    partialAccounts,
    fullAccounts,
    totalAssignedSlots,
    totalCapacitySlots: accounts.length * ACCOUNT_SLOTS.length,
    totalCustomers: customerSet.size,
  };
}
