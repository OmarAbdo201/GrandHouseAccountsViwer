import React from 'react';
import { Copy, Pencil, Trash2, UserPlus, X } from 'lucide-react';
import { ACCOUNT_SLOTS } from '../../config/slots.config';
import { usePreferences } from '../../context/PreferencesContext';
import { useToast } from '../../context/ToastContext';
import {
  AccountSlotType,
  GamingAccountWithMeta,
  PlayStationPlatform,
} from '../../types';
import { copyToClipboard } from '../../utils/clipboard';
import { getSlotCustomerPhone } from '../../utils/slotMapper';
import { MaskedField } from '../common/MaskedField';

interface AccountDrawerProps {
  account: GamingAccountWithMeta | null;
  gameName?: string;
  onClose: () => void;
  onEditAccount?: (account: GamingAccountWithMeta) => void;
  onDeleteAccount?: (account: GamingAccountWithMeta) => void;
  onAssignSlot: (
    account: GamingAccountWithMeta,
    platform?: PlayStationPlatform,
    accountType?: AccountSlotType
  ) => void;
}

export function AccountDrawer({
  account,
  gameName,
  onClose,
  onEditAccount,
  onDeleteAccount,
  onAssignSlot,
}: AccountDrawerProps) {
  const { showToast } = useToast();
  const { t, lang } = usePreferences();
  const dateLocale = lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US';

  if (!account) return null;

  const ps5Slots = ACCOUNT_SLOTS.filter((s) => s.platform === PlayStationPlatform.PS5);
  const ps4Slots = ACCOUNT_SLOTS.filter((s) => s.platform === PlayStationPlatform.PS4);

  async function handleCopyEmail() {
    if (!account) return;
    const ok = await copyToClipboard(account.email);
    if (ok) {
      showToast({
        variant: 'success',
        title: t('Email copied'),
        description: account.email,
      });
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/65 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="account-drawer-title"
    >
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />

      <div className="relative z-10 flex h-full w-full max-w-lg flex-col border-s border-[#222834] bg-[#11141A] shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#1F2530] px-6 py-5">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <span>{gameName ?? t('Game Sheet')}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {t('{count}/6 slots occupied', { count: account.occupiedSlotsCount })}
              </span>
            </div>
            <div className="mt-1.5 flex items-center gap-2">
              <h2
                id="account-drawer-title"
                className="truncate font-mono text-base font-semibold text-slate-100"
              >
                {account.email}
              </h2>
              <button
                type="button"
                onClick={handleCopyEmail}
                className="rounded p-1 text-slate-400 transition-colors hover:bg-[#1C222D] hover:text-slate-100"
                title={t('Copy email')}
                aria-label={t('Copy email')}
              >
                <Copy className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-[#1A202B] hover:text-slate-100"
            aria-label={t('Close account details')}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
          {/* Encrypted Credentials */}
          <section className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              {t('Account Credentials')}
            </h3>

            <MaskedField
              label={t('Password')}
              resetKey={account.id}
              value={account.password}
            />

            <MaskedField
              label={t('Backup Codes')}
              resetKey={account.id}
              isBackupCodes
              value={account.backup_codes}
            />
          </section>

          {/* 6-Slot Breakdown */}
          <section className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              {t('PlayStation Assignment Slots')}
            </h3>

            <div className="grid gap-3 sm:grid-cols-2">
              {[
                { title: 'PlayStation 5', slots: ps5Slots },
                { title: 'PlayStation 4', slots: ps4Slots },
              ].map((group) => (
                <div
                  key={group.title}
                  className="rounded-xl border border-[#222834] bg-[#0B0E13] p-3.5"
                >
                  <p className="text-xs font-semibold text-slate-300">{group.title}</p>
                  <div className="mt-3 space-y-2.5">
                    {group.slots.map((slot) => {
                      const occupant = account[slot.key].trim();
                      const isOccupied = occupant.length > 0;
                      const occupantPhone = isOccupied
                        ? getSlotCustomerPhone(account, slot.platform, slot.accountType)
                        : null;
                      return (
                        <div
                          key={slot.key}
                          className="flex items-center justify-between gap-2 rounded-lg border border-[#1E2430] bg-[#11141A] px-3 py-2"
                        >
                          <div className="min-w-0">
                            <p className="text-[11px] font-medium capitalize text-slate-500">
                              {t(slot.accountType)}
                            </p>
                            <p
                              dir="auto"
                              className={`truncate text-xs font-medium ${
                                isOccupied ? 'text-slate-100' : 'text-emerald-400'
                              }`}
                            >
                              {isOccupied ? occupant : t('Available')}
                            </p>
                            {occupantPhone ? (
                              <p
                                dir="ltr"
                                className="mt-0.5 truncate font-mono text-[11px] tabular-nums text-slate-400"
                              >
                                {occupantPhone}
                              </p>
                            ) : null}
                          </div>

                          {!isOccupied ? (
                            <button
                              type="button"
                              onClick={() =>
                                onAssignSlot(account, slot.platform, slot.accountType)
                              }
                              className="rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-[11px] font-medium text-emerald-300 transition-colors hover:bg-emerald-500/20 whitespace-nowrap"
                            >
                              {t('Assign')}
                            </button>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Metadata */}
          <section className="rounded-xl border border-[#222834] bg-[#0B0E13] p-4 text-xs">
            <div className="flex items-center justify-between py-1">
              <span className="text-slate-500">{t('Availability')}</span>
              <span
                className={`font-medium capitalize ${
                  account.availabilityStatus === 'available'
                    ? 'text-emerald-400'
                    : account.availabilityStatus === 'partial'
                    ? 'text-sky-400'
                    : 'text-amber-400'
                }`}
              >
                {t('{status} ({count}/6 open)', {
                  status: t(account.availabilityStatus),
                  count: account.availableSlotsCount,
                })}
              </span>
            </div>
            <div className="flex items-center justify-between py-1">
              <span className="text-slate-500">{t('Account ID')}</span>
              <span className="font-mono text-slate-300">{account.id}</span>
            </div>
            <div className="flex items-center justify-between py-1">
              <span className="text-slate-500">{t('Created')}</span>
              <span className="font-mono tabular-nums text-slate-300">
                {new Date(account.createdAt).toLocaleDateString(dateLocale)}
              </span>
            </div>
            <div className="flex items-center justify-between py-1">
              <span className="text-slate-500">{t('Last Updated')}</span>
              <span className="font-mono tabular-nums text-slate-300">
                {new Date(account.updatedAt).toLocaleDateString(dateLocale)}
              </span>
            </div>
          </section>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#1F2530] px-6 py-4">
          <div className="flex items-center gap-2">
            {onEditAccount ? (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onEditAccount(account);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#262D3A] bg-[#161A22] px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-[#1E2430] whitespace-nowrap"
              >
                <Pencil className="h-3.5 w-3.5" />
                <span>{t('Edit')}</span>
              </button>
            ) : null}
            {onDeleteAccount ? (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onDeleteAccount(account);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs font-medium text-red-300 transition-colors hover:bg-red-500/20 whitespace-nowrap"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{t('Delete')}</span>
              </button>
            ) : null}
          </div>
          <button
            type="button"
            onClick={() => onAssignSlot(account)}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-emerald-500 whitespace-nowrap"
          >
            <UserPlus className="h-4 w-4" />
            <span>{t('Assign Account Slot')}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
