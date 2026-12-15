import React from 'react';
import { usePreferences } from '../../context/PreferencesContext';
import { AccountSlotType, PlayStationPlatform } from '../../types';

interface SlotMatrixPickerProps {
  platform: PlayStationPlatform;
  accountType: AccountSlotType;
  onChangePlatform: (platform: PlayStationPlatform) => void;
  onChangeAccountType: (accountType: AccountSlotType) => void;
}

const PLATFORMS: Array<{ value: PlayStationPlatform; label: string }> = [
  { value: PlayStationPlatform.PS5, label: 'PlayStation 5 (PS5)' },
  { value: PlayStationPlatform.PS4, label: 'PlayStation 4 (PS4)' },
];

const ACCOUNT_TYPES: Array<{
  value: AccountSlotType;
  label: string;
  description: string;
}> = [
  {
    value: AccountSlotType.PRIMARY,
    label: 'Primary',
    description: 'Console sharing enabled',
  },
  {
    value: AccountSlotType.SECONDARY,
    label: 'Secondary',
    description: 'Play on account profile',
  },
  {
    value: AccountSlotType.OFFLINE,
    label: 'Offline',
    description: 'Offline activation slot',
  },
];

export function SlotMatrixPicker({
  platform,
  accountType,
  onChangePlatform,
  onChangeAccountType,
}: SlotMatrixPickerProps) {
  const { t } = usePreferences();
  return (
    <div className="space-y-4">
      {/* Platform Selector */}
      <div>
        <span className="block text-xs font-medium text-slate-300">{t('Platform')}</span>
        <div className="mt-1.5 grid grid-cols-2 gap-2.5">
          {PLATFORMS.map((item) => {
            const active = platform === item.value;
            return (
              <button
                key={item.value}
                type="button"
                onClick={() => onChangePlatform(item.value)}
                className={`rounded-lg border px-3.5 py-2.5 text-start text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-300'
                    : 'border-[#262D3A] bg-[#0B0E13] text-slate-300 hover:border-[#343E50] hover:text-slate-100'
                }`}
              >
                {t(item.label)}
              </button>
            );
          })}
        </div>
      </div>

      {/* Account Type Selector */}
      <div>
        <span className="block text-xs font-medium text-slate-300">{t('Account Type')}</span>
        <div className="mt-1.5 grid gap-2.5 sm:grid-cols-3">
          {ACCOUNT_TYPES.map((item) => {
            const active = accountType === item.value;
            return (
              <button
                key={item.value}
                type="button"
                onClick={() => onChangeAccountType(item.value)}
                className={`rounded-lg border px-3.5 py-2.5 text-start transition-colors ${
                  active
                    ? 'border-emerald-500/50 bg-emerald-500/10'
                    : 'border-[#262D3A] bg-[#0B0E13] hover:border-[#343E50]'
                }`}
              >
                <p
                  className={`text-sm font-medium ${
                    active ? 'text-emerald-300' : 'text-slate-200'
                  }`}
                >
                  {t(item.label)}
                </p>
                <p className="mt-0.5 text-xs text-slate-500">{t(item.description)}</p>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
