import React from 'react';
import { AlertCircle, History } from 'lucide-react';
import { EmptyState } from '../components/common/EmptyState';
import { useAccountsContext } from '../context/AccountsContext';
import { usePreferences } from '../context/PreferencesContext';

export function ActivityHistoryPage() {
  const { t, lang } = usePreferences();
  const { history, isLoadingHistory, error, isSupabaseReady } = useAccountsContext();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#222834] bg-[#11141A] p-6">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-100">
            {t('Activity History')}
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            {t(
              'Append-only audit trail for account creation, CSV imports, updates, deletion, and slot assignments.'
            )}
          </p>
        </div>
        <span className="font-mono text-xs tabular-nums text-slate-300">
          {t('{count} recorded events', { count: history.length })}
        </span>
      </div>

      {error ? (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
          {error}
        </div>
      ) : null}

      {isLoadingHistory ? (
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
            'Configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to load immutable audit logs.'
          )}
        />
      ) : history.length === 0 ? (
        <EmptyState
          icon={History}
          title={t('No recorded events yet')}
          description={t(
            'Import a CSV or create, edit, delete, or assign a gaming account to generate immutable audit records here.'
          )}
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[#222834] bg-[#11141A]">
          <table className="w-full text-start text-sm">
            <thead>
              <tr className="border-b border-[#1F2530] bg-[#0D1016] text-xs font-medium text-slate-400">
                <th className="px-5 py-3">{t('Timestamp')}</th>
                <th className="px-4 py-3">{t('Action')}</th>
                <th className="px-4 py-3">{t('Game')}</th>
                <th className="px-4 py-3">{t('Account')}</th>
                <th className="px-4 py-3">{t('Slot')}</th>
                <th className="px-5 py-3">{t('Customer Change')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1A202B]">
              {history.map((entry) => (
                <tr key={entry.id} className="hover:bg-[#151922]">
                  <td className="px-5 py-3 font-mono text-xs tabular-nums text-slate-400 whitespace-nowrap">
                    {new Date(entry.createdAt).toLocaleString(
                      lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB'
                    )}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs font-medium text-emerald-300 whitespace-nowrap">
                    {t(entry.action)}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-200 whitespace-nowrap">
                    <span dir="auto">{entry.gameName}</span>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-300 whitespace-nowrap">
                    <span dir="ltr">{entry.accountEmail}</span>
                  </td>
                  <td className="px-4 py-3 text-xs capitalize text-slate-300 whitespace-nowrap">
                    {entry.platform && entry.accountType
                      ? `${entry.platform} ${t(entry.accountType)}`
                      : '—'}
                  </td>
                  <td className="px-5 py-3 text-xs text-slate-300 whitespace-nowrap">
                    {entry.previousCustomerName && entry.customerName ? (
                      <>
                        <span dir="auto">{entry.previousCustomerName}</span>
                        <span className="mx-1.5 inline-block text-slate-500 rtl:rotate-180">
                          {'->'}
                        </span>
                        <span dir="auto">{entry.customerName}</span>
                      </>
                    ) : entry.customerName ? (
                      <span dir="auto">{entry.customerName}</span>
                    ) : entry.previousCustomerName ? (
                      <span>
                        {t('Cleared ({name})', { name: entry.previousCustomerName })}
                      </span>
                    ) : (
                      '—'
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
