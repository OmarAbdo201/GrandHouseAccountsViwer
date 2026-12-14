import React from 'react';
import { Users } from 'lucide-react';
import { EmptyState } from '../components/common/EmptyState';
import { useAccountsContext } from '../context/AccountsContext';

export function CustomersPage() {
  const { customers } = useAccountsContext();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#222834] bg-[#11141A] p-6">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-100">Customers</h2>
          <p className="mt-1 text-sm text-slate-400">
            Normalized customer directory reflecting live slot assignments across all games.
          </p>
        </div>
        <span className="font-mono text-xs tabular-nums text-slate-300">
          {customers.length} total customers
        </span>
      </div>

      {customers.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No customers assigned yet"
          description="Assign a PlayStation slot from Quick Assignment to create and track normalized customer records."
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[#222834] bg-[#11141A]">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[#1F2530] bg-[#0D1016] text-xs font-medium text-slate-400">
                <th className="px-5 py-3">Customer</th>
                <th className="px-4 py-3 text-right">Active Slots</th>
                <th className="px-5 py-3">Assigned Accounts</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1A202B]">
              {customers.map((customer) => (
                <tr key={customer.id} className="hover:bg-[#151922]">
                  <td className="px-5 py-3.5 font-medium text-slate-100 whitespace-nowrap">
                    {customer.name}
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono text-xs tabular-nums text-emerald-400 whitespace-nowrap">
                    {customer.activeAssignmentsCount}
                  </td>
                  <td className="px-5 py-3.5">
                    <div className="flex flex-wrap gap-2">
                      {customer.assignments.map((item) => (
                        <div
                          key={item.assignmentId}
                          className="rounded-md border border-[#262E3D] bg-[#0B0E13] px-2.5 py-1 text-xs text-slate-300"
                        >
                          <span className="font-medium text-slate-100">{item.gameName}</span>
                          <span className="mx-1.5 text-slate-600">·</span>
                          <span className="font-mono text-slate-300">{item.accountEmail}</span>
                          <span className="mx-1.5 text-slate-600">·</span>
                          <span className="capitalize text-emerald-300">
                            {item.platform} {item.accountType}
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
    </div>
  );
}
