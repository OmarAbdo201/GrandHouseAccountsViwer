export enum PlayStationPlatform {
  PS5 = 'PS5',
  PS4 = 'PS4',
}

export enum AccountSlotType {
  PRIMARY = 'primary',
  SECONDARY = 'secondary',
  OFFLINE = 'offline',
}

export type AccountSlotKey =
  | 'ps5_primary_account_name'
  | 'ps5_secondary_account_name'
  | 'ps5_offline_account_name'
  | 'ps4_primary_account_name'
  | 'ps4_secondary_account_name'
  | 'ps4_offline_account_name';

export type AssignmentActionType =
  | 'ACCOUNT_CREATED'
  | 'ACCOUNT_DELETED'
  | 'CREDENTIALS_UPDATED'
  | 'ASSIGNED'
  | 'REASSIGNED'
  | 'UNASSIGNED'
  | 'CSV_IMPORTED';

export interface AssignmentRecord {
  id: string;
  accountId: string;
  customerId: string;
  customerName: string;
  platform: PlayStationPlatform;
  accountType: AccountSlotType;
  createdAt: string;
  updatedAt: string;
}

export interface AssignmentHistoryRecord {
  id: string;
  accountId: string;
  accountEmail: string;
  gameId: string;
  gameName: string;
  customerId: string | null;
  customerName: string | null;
  previousCustomerId: string | null;
  previousCustomerName: string | null;
  platform: PlayStationPlatform | null;
  accountType: AccountSlotType | null;
  action: AssignmentActionType;
  createdAt: string;
}

export interface AssignSlotInput {
  gameId: string;
  accountId: string;
  customerName: string;
  customerPhone?: string;
  platform: PlayStationPlatform;
  accountType: AccountSlotType;
  confirmOverwrite?: boolean;
  confirmPhoneUpdate?: boolean;
}
