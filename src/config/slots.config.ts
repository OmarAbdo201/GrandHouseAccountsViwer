import { AccountSlotKey, AccountSlotType, PlayStationPlatform } from '../types';
import { translateStored as tr } from '../i18n/language';

export interface SlotDefinition {
  key: AccountSlotKey;
  platform: PlayStationPlatform;
  accountType: AccountSlotType;
  label: string;
  shortLabel: string;
}

export const ACCOUNT_SLOTS: readonly SlotDefinition[] = [
  {
    key: 'ps5_primary_account_name',
    platform: PlayStationPlatform.PS5,
    accountType: AccountSlotType.PRIMARY,
    get label() {
      return tr('PS5 Primary');
    },
    get shortLabel() {
      return tr('PS5 PRI');
    },
  },
  {
    key: 'ps5_secondary_account_name',
    platform: PlayStationPlatform.PS5,
    accountType: AccountSlotType.SECONDARY,
    get label() {
      return tr('PS5 Secondary');
    },
    get shortLabel() {
      return tr('PS5 SEC');
    },
  },
  {
    key: 'ps5_offline_account_name',
    platform: PlayStationPlatform.PS5,
    accountType: AccountSlotType.OFFLINE,
    get label() {
      return tr('PS5 Offline');
    },
    get shortLabel() {
      return tr('PS5 OFF');
    },
  },
  {
    key: 'ps4_primary_account_name',
    platform: PlayStationPlatform.PS4,
    accountType: AccountSlotType.PRIMARY,
    get label() {
      return tr('PS4 Primary');
    },
    get shortLabel() {
      return tr('PS4 PRI');
    },
  },
  {
    key: 'ps4_secondary_account_name',
    platform: PlayStationPlatform.PS4,
    accountType: AccountSlotType.SECONDARY,
    get label() {
      return tr('PS4 Secondary');
    },
    get shortLabel() {
      return tr('PS4 SEC');
    },
  },
  {
    key: 'ps4_offline_account_name',
    platform: PlayStationPlatform.PS4,
    accountType: AccountSlotType.OFFLINE,
    get label() {
      return tr('PS4 Offline');
    },
    get shortLabel() {
      return tr('PS4 OFF');
    },
  },
] as const;

export const SLOT_KEY_MAP: Record<
  PlayStationPlatform,
  Record<AccountSlotType, AccountSlotKey>
> = {
  [PlayStationPlatform.PS5]: {
    [AccountSlotType.PRIMARY]: 'ps5_primary_account_name',
    [AccountSlotType.SECONDARY]: 'ps5_secondary_account_name',
    [AccountSlotType.OFFLINE]: 'ps5_offline_account_name',
  },
  [PlayStationPlatform.PS4]: {
    [AccountSlotType.PRIMARY]: 'ps4_primary_account_name',
    [AccountSlotType.SECONDARY]: 'ps4_secondary_account_name',
    [AccountSlotType.OFFLINE]: 'ps4_offline_account_name',
  },
};
