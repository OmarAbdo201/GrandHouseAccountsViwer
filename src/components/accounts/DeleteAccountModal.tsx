import React, { useEffect, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { ACCOUNT_SLOTS } from '../../config/slots.config';
import { usePreferences } from '../../context/PreferencesContext';
import { GamingAccountWithMeta } from '../../types';

interface DeleteAccountModalProps {
  account: GamingAccountWithMeta | null;
  gameName?: string;
  onClose: () => void;
  onConfirmDelete: (accountId: string, forceUnassign: boolean) => Promise<void>;
}

export function DeleteAccountModal({
  account,
  gameName,
  onClose,
  onConfirmDelete,
}: DeleteAccountModalProps) {
  const { t } = usePreferences();
  const [confirmClearAssignments, setConfirmClearAssignments] = useState(false);
  const [typedEmail, setTypedEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    setConfirmClearAssignments(false);
    setTypedEmail('');
    setError(null);
  }, [account]);

  if (!account) return null;

  const activeSlots = ACCOUNT_SLOTS.filter((slot) => account[slot.key].trim().length > 0).map(
    (slot) => ({
      label: slot.label,
      customer: account[slot.key].trim(),
    })
  );

  const hasActiveAssignments = activeSlots.length > 0;
  const emailMatches = typedEmail.trim().toLowerCase() === account.email.toLowerCase();
  const canDelete = emailMatches && (!hasActiveAssignments || confirmClearAssignments);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!account || !canDelete) return;

    setIsSubmitting(true);
    setError(null);
    try {
      await onConfirmDelete(account.id, hasActiveAssignments);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('Unable to delete account.'));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-account-title"
    >
      <div className="w-full max-w-lg rounded-xl border border-red-500/30 bg-[#11141A] p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-red-500/30 bg-red-500/10 text-red-400">
              <AlertTriangle className="h-4 w-4" />
            </div>
            <div>
              <h2 id="delete-account-title" className="text-base font-semibold text-slate-100">
                {t('Delete Gaming Account')}
              </h2>
              <p className="mt-1 text-xs text-slate-400">
                {t('Game:')} <span className="text-slate-200">{gameName ?? t('Game Sheet')}</span> · {t('Audit history is preserved.')}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-[#1A202B] hover:text-slate-100"
            aria-label={t('Close delete confirmation')}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div className="rounded-lg border border-[#222834] bg-[#0B0E13] px-3.5 py-2.5">
            <p className="text-xs text-slate-400">{t('Target Account')}</p>
            <p className="mt-0.5 font-mono text-sm font-medium text-slate-100">
              {account.email}
            </p>
          </div>

          {hasActiveAssignments ? (
            <div className="space-y-3 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3.5">
              <p className="text-xs font-medium text-amber-300">
                {activeSlots.length === 1
                  ? t('Warning: This account has {count} active customer assignment.', {
                      count: activeSlots.length,
                    })
                  : t('Warning: This account has {count} active customer assignments.', {
                      count: activeSlots.length,
                    })}
              </p>
              <div className="space-y-1.5">
                {activeSlots.map((slot) => (
                  <div
                    key={slot.label}
                    className="flex items-center justify-between text-xs text-slate-300"
                  >
                    <span className="text-slate-400">{t(slot.label)}</span>
                    <span className="font-medium text-slate-100">{slot.customer}</span>
                  </div>
                ))}
              </div>
              <label className="flex items-start gap-2.5 pt-1 text-xs text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={confirmClearAssignments}
                  onChange={(e) => setConfirmClearAssignments(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-[#333C4B] bg-[#0B0E13] accent-amber-500"
                />
                <span>
                  {t('I understand these active slots will be unassigned (each logged as')}{' '}
                  <span className="font-mono text-amber-300">UNASSIGNED</span>{' '}
                  {t('in audit history) before removing the account.')}
                </span>
              </label>
            </div>
          ) : (
            <p className="text-xs text-slate-400">
              {t('This account currently has 0 active assignments. Deleting it logs')}{' '}
              <span className="font-mono text-slate-300">ACCOUNT_DELETED</span>{' '}
              {t('and preserves all historical audit entries.')}
            </p>
          )}

          <div>
            <label htmlFor="confirm-delete-email" className="block text-xs font-medium text-slate-300">
              {t('Type')} <span className="font-mono text-slate-100">{account.email}</span>{' '}
              {t('to confirm deletion')}
            </label>
            <input
              id="confirm-delete-email"
              type="text"
              value={typedEmail}
              onChange={(e) => setTypedEmail(e.target.value)}
              placeholder={account.email}
              className="mt-1.5 w-full rounded-lg border border-[#262D3A] bg-[#0B0E13] px-3.5 py-2 font-mono text-xs text-slate-100 placeholder:text-slate-600 focus:border-red-500 focus:outline-none"
            />
          </div>

          {error ? (
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
              {error}
            </div>
          ) : null}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="rounded-lg border border-[#262D3A] px-4 py-2 text-sm font-medium text-slate-300 transition-colors hover:bg-[#1A202B] whitespace-nowrap"
            >
              {t('Cancel')}
            </button>
            <button
              type="submit"
              disabled={!canDelete || isSubmitting}
              className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
            >
              {isSubmitting ? t('Deleting...') : t('Delete Account')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
