import React from 'react';
import { AlertCircle, History } from 'lucide-react';
import { EmptyState } from '../components/common/EmptyState';
import { useAccountsContext } from '../context/AccountsContext';

export function ActivityHistoryPage() {
  const { history, isLoadingHistory, error, isSupabaseReady } = useAccountsContext();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#222834] bg-[#11141A] p-6">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-100">
            Activity History
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            Append-only audit trail for account creation, CSV imports, updates, deletion, and slot assignments.
          </p>
        </div>
        <span className="font-mono text-xs tabular-nums text-slate-300">
          {history.length} recorded events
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
          title="Supabase connection required"
          description="Configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to load immutable audit logs."
        />
      ) : history.length === 0 ? (
        <EmptyState
          icon={History}
          title="No recorded events yet"
          description="Import a CSV or create, edit, delete, or assign a gaming account to generate immutable audit records here."
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[#222834] bg-[#11141A]">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[#1F2530] bg-[#0D1016] text-xs font-medium text-slate-400">
                <th className="px-5 py-3">Timestamp</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Game</th>
                <th className="px-4 py-3">Account</th>
                <th className="px-4 py-3">Slot</th>
                <th className="px-5 py-3">Customer Change</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1A202B]">
              {history.map((entry) => (
                <tr key={entry.id} className="hover:bg-[#151922]">
                  <td className="px-5 py-3 font-mono text-xs tabular-nums text-slate-400 whitespace-nowrap">
                    {new Date(entry.createdAt).toLocaleString()}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs font-medium text-emerald-300 whitespace-nowrap">
                    {entry.action}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-200 whitespace-nowrap">
                    {entry.gameName}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-300 whitespace-nowrap">
                    {entry.accountEmail}
                  </td>
                  <td className="px-4 py-3 text-xs capitalize text-slate-300 whitespace-nowrap">
                    {entry.platform && entry.accountType
                      ? `${entry.platform} ${entry.accountType}`
                      : '—'}
                  </td>
                  <td className="px-5 py-3 text-xs text-slate-300 whitespace-nowrap">
                    {entry.previousCustomerName && entry.customerName ? (
                      <>
                        <span>
                          {entry.previousCustomerName}
                          {entry.previousCustomerPhone ? ` (${entry.previousCustomerPhone})` : ''}
                        </span>
                        <span className="mx-1.5 text-slate-500">{'->'}</span>
                        <span>
                          {entry.customerName}
                          {entry.customerPhone ? ` (${entry.customerPhone})` : ''}
                        </span>
                      </>
                    ) : entry.customerName ? (
                      <span>
                        {entry.customerName}
                        {entry.customerPhone ? ` (${entry.customerPhone})` : ''}
                      </span>
                    ) : entry.previousCustomerName ? (
                      <span>
                        Cleared ({entry.previousCustomerName}
                        {entry.previousCustomerPhone ? ` · ${entry.previousCustomerPhone}` : ''})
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
