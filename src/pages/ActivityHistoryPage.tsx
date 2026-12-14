import React from 'react';
import { History } from 'lucide-react';
import { EmptyState } from '../components/common/EmptyState';
import { useAccountsContext } from '../context/AccountsContext';

export function ActivityHistoryPage() {
  const { history } = useAccountsContext();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#222834] bg-[#11141A] p-6">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-100">
            Activity History
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            Append-only audit trail for account creation, updates, deletion, and slot assignments.
          </p>
        </div>
        <span className="font-mono text-xs tabular-nums text-slate-300">
          {history.length} recorded events
        </span>
      </div>

      {history.length === 0 ? (
        <EmptyState
          icon={History}
          title="No recorded events yet"
          description="Create, edit, delete, or assign a gaming account to generate immutable audit records here."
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
                    {entry.previousCustomerName && entry.customerName
                      ? `${entry.previousCustomerName} -> ${entry.customerName}`
                      : entry.customerName
                      ? entry.customerName
                      : entry.previousCustomerName
                      ? `Cleared (${entry.previousCustomerName})`
                      : '—'}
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
