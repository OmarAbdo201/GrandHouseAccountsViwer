import React from 'react';
import { Users } from 'lucide-react';
import { EmptyState } from '../components/common/EmptyState';

export function CustomersPage() {
  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-[#222834] bg-[#11141A] p-6">
        <h2 className="font-display text-lg font-semibold text-slate-100">Customers</h2>
        <p className="mt-1 text-sm text-slate-400">
          Normalized customer directory tracking all active PS5 and PS4 slot assignments across games.
        </p>
      </div>

      <EmptyState
        icon={Users}
        title="Customer Directory Ready for Phase 6"
        description="Phase 6 will aggregate normalized customer records, display all held slots per customer, and allow instant reassignment or unassignment."
      />
    </div>
  );
}
