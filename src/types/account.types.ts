import { AccountSlotType, PlayStationPlatform } from './assignment.types';

export type AccountAvailabilityStatus = 'available' | 'partial' | 'full';

export interface AccountSlots {
  ps5_primary_account_name: string;
  ps5_secondary_account_name: string;
  ps5_offline_account_name: string;
  ps4_primary_account_name: string;
  ps4_secondary_account_name: string;
  ps4_offline_account_name: string;
}

export interface AccountSlotAssignment {
  id: string;
  customerId: string;
  platform: PlayStationPlatform;
  accountType: AccountSlotType;
  customer: {
    id: string;
    name: string;
    phoneNumber: string | null;
  };
}

export interface GamingAccount extends AccountSlots {
  id: string;
  gameId: string;
  email: string;
  /** Masked placeholder in UI unless explicitly decrypted on server for authorized admin reveal */
  password: string;
  backup_codes: string;
  hasEncryptedCredentials: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface GamingAccountWithMeta extends GamingAccount {
  occupiedSlotsCount: number;
  availableSlotsCount: number;
  availabilityStatus: AccountAvailabilityStatus;
  assignments: AccountSlotAssignment[];
}

export interface AccountFormInput {
  gameId: string;
  email: string;
  password: string;
  backup_codes: string;
  slots?: Partial<AccountSlots>;
}

export interface DashboardStats {
  totalAccounts: number;
  availableAccounts: number;
  partialAccounts: number;
  fullAccounts: number;
  totalAssignedSlots: number;
  totalCapacitySlots: number;
  totalCustomers: number;
}
