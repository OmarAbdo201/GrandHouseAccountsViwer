import React, { useState } from 'react';
import { AlertCircle, Trash2, Users } from 'lucide-react';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { EmptyState } from '../components/common/EmptyState';
import { useAccountsContext } from '../context/AccountsContext';
import { usePreferences } from '../context/PreferencesContext';
import { formatSubscriptionDuration } from '../utils/subscriptionDuration';

export function CustomersPage() {
  const { t, lang } = usePreferences();
  const {
    customers,
    isLoadingCustomers,
    error,
    isSupabaseReady,
    deleteInactiveCustomers,
  } = useAccountsContext();
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Only customers holding at least one active slot are listed and counted.
  // Customers whose subscription was cancelled (0 active slots) are hidden
  // here and can be permanently deleted with the button below.
  const activeCustomers = customers.filter((c) => c.activeAssignmentsCount > 0);
  const inactiveCount = customers.length - activeCustomers.length;

  const handleDeleteInactive = async () => {
    setIsDeleting(true);
    setDeleteError(null);
    try {
      await deleteInactiveCustomers();
      setIsDeleteConfirmOpen(false);
    } catch (err) {
      setDeleteError(
        err instanceof Error ? err.message : t('Failed to delete inactive customers.')
      );
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#222834] bg-[#11141A] p-6">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-100">{t('Customers')}</h2>
          <p className="mt-1 text-sm text-slate-400">
            {t(
              'Normalized customer directory reflecting live slot assignments across all games in Supabase.'
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {inactiveCount > 0 ? (
            <button
              type="button"
              onClick={() => setIsDeleteConfirmOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-1.5 text-xs font-medium text-red-300 transition-colors hover:bg-red-500/20"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {t('Delete {count} customers with no active slots', { count: inactiveCount })}
            </button>
          ) : null}
          <span className="font-mono text-xs tabular-nums text-slate-300">
            {t('{count} total customers', { count: activeCustomers.length })}
          </span>
        </div>
      </div>

      {error ? (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
          {error}
        </div>
      ) : null}

      {deleteError ? (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
          {deleteError}
        </div>
      ) : null}

      {isLoadingCustomers ? (
        <div className="space-y-3 rounded-xl border border-[#222834] bg-[#11141A] p-5">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-12 animate-pulse rounded-lg bg-[#161A22]" />
          ))}
        </div>
      ) : !isSupabaseReady ? (
        <EmptyState
          icon={AlertCircle}
          title={t('Supabase connection required')}
          description={t(
            'Configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to load customer records.'
          )}
        />
      ) : activeCustomers.length === 0 ? (
        <EmptyState
          icon={Users}
          title={t('No customers assigned yet')}
          description={t(
            'Import a game CSV or assign a PlayStation slot from Quick Assignment to create and track normalized customer records.'
          )}
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[#222834] bg-[#11141A]">
          <table className="w-full text-start text-sm">
            <thead>
              <tr className="border-b border-[#1F2530] bg-[#0D1016] text-xs font-medium text-slate-400">
                <th className="px-5 py-3">{t('Customer')}</th>
                <th className="px-4 py-3">{t('Customer Number')}</th>
                <th className="px-4 py-3">{t('Subscribed For')}</th>
                <th className="px-4 py-3 text-end">{t('Active Slots')}</th>
                <th className="px-5 py-3">{t('Assigned Accounts')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1A202B]">
              {activeCustomers.map((customer) => (
                <tr key={customer.id} className="hover:bg-[#151922]">
                  <td className="px-5 py-3.5 font-medium text-slate-100 whitespace-nowrap">
                    <span dir="auto">{customer.name}</span>
                  </td>
                  <td className="px-4 py-3.5 font-mono text-xs tabular-nums whitespace-nowrap">
                    {customer.phoneNumber ? (
                      <span dir="ltr" className="text-slate-200">
                        {customer.phoneNumber}
                      </span>
                    ) : (
                      <span className="text-slate-500">—</span>
                    )}
                  </td>
                  <td
                    className="px-4 py-3.5 text-xs text-slate-200 whitespace-nowrap"
                    title={
                      customer.subscriptionStartedAt
                        ? `${t('Since')} ${new Date(
                            customer.subscriptionStartedAt
                          ).toLocaleDateString(lang === 'ar' ? 'ar-EG' : 'en-GB')}`
                        : undefined
                    }
                  >
                    {formatSubscriptionDuration(customer.subscriptionStartedAt, lang)}
                  </td>
                  <td className="px-4 py-3.5 text-end font-mono text-xs tabular-nums text-emerald-400 whitespace-nowrap">
                    {customer.activeAssignmentsCount}
                  </td>
                  <td className="px-5 py-3.5">
                    <div className="flex flex-wrap gap-2">
                      {customer.assignments.map((item) => (
                        <div
                          key={item.assignmentId}
                          className="rounded-md border border-[#262E3D] bg-[#0B0E13] px-2.5 py-1 text-xs text-slate-300"
                        >
                          <span className="font-medium text-slate-100" dir="auto">{item.gameName}</span>
                          <span className="mx-1.5 text-slate-600">·</span>
                          <span className="font-mono text-slate-300" dir="ltr">{item.accountEmail}</span>
                          <span className="mx-1.5 text-slate-600">·</span>
                          <span className="capitalize text-emerald-300">
                            {item.platform} {t(item.accountType)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmDialog
        isOpen={isDeleteConfirmOpen}
        title={t('Delete customers with no active slots?')}
        description={t(
          'This permanently deletes {count} customer records that hold no active slot. Their assignment history rows are kept. This cannot be undone.',
          { count: inactiveCount }
        )}
        confirmLabel={t('Delete')}
        cancelLabel={t('Cancel')}
        variant="danger"
        isSubmitting={isDeleting}
        onConfirm={handleDeleteInactive}
        onCancel={() => setIsDeleteConfirmOpen(false)}
      />
    </div>
  );
}
