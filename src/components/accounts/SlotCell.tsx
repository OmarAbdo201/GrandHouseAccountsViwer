import React from 'react';
import { usePreferences } from '../../context/PreferencesContext';
import { AccountSlotType, PlayStationPlatform } from '../../types';

interface SlotCellProps {
  customerName: string;
  customerPhone?: string | null;
  platform: PlayStationPlatform;
  accountType: AccountSlotType;
  onSelectOpenSlot?: () => void;
  onSelectOccupiedSlot?: () => void;
}

export function SlotCell({
  customerName,
  customerPhone,
  platform,
  accountType,
  onSelectOpenSlot,
  onSelectOccupiedSlot,
}: SlotCellProps) {
  const { t } = usePreferences();
  const occupied = customerName.trim().length > 0;

  if (occupied) {
    return (
      <button
        type="button"
        onClick={onSelectOccupiedSlot}
        title={`${platform} ${t(accountType)}: ${customerName}${customerPhone ? ` / ${customerPhone}` : ''}`}
        className="w-full max-w-[132px] truncate rounded-md border border-[#262E3D] bg-[#161C26] px-2.5 py-1 text-start text-xs font-medium text-slate-200 transition-colors hover:border-[#364156] hover:bg-[#1B2230]"
      >
        {customerPhone ? `${customerName} / ${customerPhone}` : customerName}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onSelectOpenSlot}
      title={t('Assign {platform} {accountType} slot', { platform, accountType: t(accountType) })}
      className="w-full max-w-[132px] rounded-md border border-dashed border-emerald-500/30 bg-emerald-500/5 px-2.5 py-1 text-start text-xs font-medium text-emerald-400/90 transition-colors hover:border-emerald-500/50 hover:bg-emerald-500/10 whitespace-nowrap"
    >
      {t('Available')}
    </button>
  );
}
