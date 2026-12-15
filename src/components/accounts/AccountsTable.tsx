import React from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Copy, Eye, Pencil, Trash2, UserPlus } from 'lucide-react';
import { ACCOUNT_SLOTS } from '../../config/slots.config';
import { usePreferences } from '../../context/PreferencesContext';
import { useToast } from '../../context/ToastContext';
import { AccountSortField, SortDirection } from '../../hooks/useAccountsQuery';
import {
  AccountAvailabilityStatus,
  AccountSlotType,
  GamingAccountWithMeta,
  PlayStationPlatform,
} from '../../types';
import { copyToClipboard } from '../../utils/clipboard';
import { getSlotCustomerPhone } from '../../utils/slotMapper';
import { MaskedField } from '../common/MaskedField';
import { SlotCell } from './SlotCell';

interface AccountsTableProps {
  accounts: GamingAccountWithMeta[];
  sortField: AccountSortField;
  sortDirection: SortDirection;
  onSort: (field: AccountSortField) => void;
  onViewAccount: (account: GamingAccountWithMeta) => void;
  onEditAccount?: (account: GamingAccountWithMeta) => void;
  onDeleteAccount?: (account: GamingAccountWithMeta) => void;
  onAssignSlot: (
    account: GamingAccountWithMeta,
    platform?: PlayStationPlatform,
    accountType?: AccountSlotType
  ) => void;
}

const STATUS_DISPLAY: Record<
  AccountAvailabilityStatus,
  { label: string; textClass: string }
> = {
  available: { label: 'Available', textClass: 'text-emerald-400' },
  partial: { label: 'Partial', textClass: 'text-sky-400' },
  full: { label: 'Full', textClass: 'text-amber-400' },
};

function SortIcon({
  field,
  activeField,
  direction,
}: {
  field: AccountSortField;
  activeField: AccountSortField;
  direction: SortDirection;
}) {
  if (field !== activeField) {
    return <ArrowUpDown className="h-3.5 w-3.5 text-slate-600" />;
  }
  return direction === 'asc' ? (
    <ArrowUp className="h-3.5 w-3.5 text-emerald-400" />
  ) : (
    <ArrowDown className="h-3.5 w-3.5 text-emerald-400" />
  );
}

export function AccountsTable({
  accounts,
  sortField,
  sortDirection,
  onSort,
  onViewAccount,
  onEditAccount,
  onDeleteAccount,
  onAssignSlot,
}: AccountsTableProps) {
  const { showToast } = useToast();
  const { t } = usePreferences();

  async function handleCopyEmail(email: string) {
    const ok = await copyToClipboard(email);
    if (ok) {
      showToast({
        variant: 'success',
        title: t('Email copied'),
        description: email,
      });
    }
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[1180px] border-collapse text-start text-sm">
        <thead>
          <tr className="border-b border-[#1F2530] bg-[#0D1016] text-xs font-medium text-slate-400">
            <th className="px-4 py-3">
              <button
                type="button"
                onClick={() => onSort('email')}
                className="inline-flex items-center gap-1.5 text-slate-300 hover:text-slate-100 whitespace-nowrap"
              >
                <span>{t('Account Email')}</span>
                <SortIcon field="email" activeField={sortField} direction={sortDirection} />
              </button>
            </th>
            <th className="px-3 py-3 whitespace-nowrap">{t('Password')}</th>
            <th className="px-3 py-3 whitespace-nowrap">{t('Backup Codes')}</th>
            {ACCOUNT_SLOTS.map((slot) => (
              <th key={slot.key} className="px-2.5 py-3 whitespace-nowrap">
                {t(slot.shortLabel)}
              </th>
            ))}
            <th className="px-3 py-3">
              <button
                type="button"
                onClick={() => onSort('availabilityStatus')}
                className="inline-flex items-center gap-1.5 text-slate-300 hover:text-slate-100 whitespace-nowrap"
              >
                <span>{t('Status')}</span>
                <SortIcon
                  field="availabilityStatus"
                  activeField={sortField}
                  direction={sortDirection}
                />
              </button>
            </th>
            <th className="px-3 py-3 text-end">
              <button
                type="button"
                onClick={() => onSort('occupiedSlotsCount')}
                className="inline-flex items-center gap-1.5 text-slate-300 hover:text-slate-100 whitespace-nowrap"
              >
                <span>{t('Slots')}</span>
                <SortIcon
                  field="occupiedSlotsCount"
                  activeField={sortField}
                  direction={sortDirection}
                />
              </button>
            </th>
            <th className="px-4 py-3 text-end whitespace-nowrap">{t('Actions')}</th>
          </tr>
        </thead>

        <tbody className="divide-y divide-[#1A202B]">
          {accounts.map((account) => {
            const status = STATUS_DISPLAY[account.availabilityStatus];

            return (
              <tr key={account.id} className="transition-colors hover:bg-[#151922]">
                {/* Email */}
                <td className="px-4 py-3 whitespace-nowrap">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onViewAccount(account)}
                      className="font-mono text-xs font-medium text-slate-100 hover:text-emerald-300 transition-colors text-start"
                    >
                      {account.email}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopyEmail(account.email)}
                      title={t('Copy email')}
                      aria-label={t('Copy {email}', { email: account.email })}
                      className="rounded p-1 text-slate-500 transition-colors hover:bg-[#1E2430] hover:text-slate-200"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </td>

                {/* Masked Password */}
                <td className="px-3 py-3 whitespace-nowrap">
                  <MaskedField
                    label={t('Password')}
                    resetKey={account.id}
                    compact
                    value={account.password}
                  />
                </td>

                {/* Masked Backup Codes */}
                <td className="px-3 py-3 whitespace-nowrap">
                  <MaskedField
                    label={t('Backup Codes')}
                    resetKey={account.id}
                    compact
                    value={account.backup_codes}
                  />
                </td>

                {/* 6 Independent Slots */}
                {ACCOUNT_SLOTS.map((slot) => (
                  <td key={slot.key} className="px-2.5 py-3 whitespace-nowrap">
                    <SlotCell
                      customerName={account[slot.key]}
                      customerPhone={getSlotCustomerPhone(
                        account,
                        slot.platform,
                        slot.accountType
                      )}
                      platform={slot.platform}
                      accountType={slot.accountType}
                      onSelectOpenSlot={() =>
                        onAssignSlot(account, slot.platform, slot.accountType)
                      }
                      onSelectOccupiedSlot={() => onViewAccount(account)}
                    />
                  </td>
                ))}

                {/* Availability Status */}
                <td className="px-3 py-3 whitespace-nowrap">
                  <span className={`text-xs font-medium ${status.textClass}`}>
                    {t(status.label)}
                  </span>
                </td>

                {/* Slot Occupancy */}
                <td className="px-3 py-3 text-end font-mono text-xs tabular-nums text-slate-300 whitespace-nowrap">
                  {account.occupiedSlotsCount}/6
                </td>

                {/* Actions */}
                <td className="px-4 py-3 text-end whitespace-nowrap">
                  <div className="inline-flex items-center justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => onViewAccount(account)}
                      className="inline-flex items-center gap-1 rounded-md border border-[#262D3A] bg-[#161A22] px-2.5 py-1 text-xs font-medium text-slate-200 transition-colors hover:bg-[#1E2430] whitespace-nowrap"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      <span>{t('View')}</span>
                    </button>
                    {onEditAccount ? (
                      <button
                        type="button"
                        onClick={() => onEditAccount(account)}
                        title={t('Edit account')}
                        aria-label={t('Edit {email}', { email: account.email })}
                        className="inline-flex items-center gap-1 rounded-md border border-[#262D3A] bg-[#161A22] px-2 py-1 text-xs font-medium text-slate-300 transition-colors hover:bg-[#1E2430] hover:text-slate-100 whitespace-nowrap"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        <span>{t('Edit')}</span>
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => onAssignSlot(account)}
                      className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-300 transition-colors hover:bg-emerald-500/20 whitespace-nowrap"
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      <span>{t('Assign')}</span>
                    </button>
                    {onDeleteAccount ? (
                      <button
                        type="button"
                        onClick={() => onDeleteAccount(account)}
                        title={t('Delete account')}
                        aria-label={t('Delete {email}', { email: account.email })}
                        className="inline-flex items-center rounded-md border border-red-500/25 bg-red-500/5 p-1.5 text-red-400 transition-colors hover:bg-red-500/15 hover:text-red-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    ) : null}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
