import React from 'react';
import { History } from 'lucide-react';
import { EmptyState } from '../components/common/EmptyState';

export function ActivityHistoryPage() {
  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-[#222834] bg-[#11141A] p-6">
        <h2 className="font-display text-lg font-semibold text-slate-100">Activity History</h2>
        <p className="mt-1 text-sm text-slate-400">
          Append-only audit trail for assignments, reassignments, unassignments, credential updates, and CSV imports.
        </p>
      </div>

      <EmptyState
        icon={History}
        title="Audit Trail Ready for Phase 5"
        description="Every slot change and account operation is logged immutably in PostgreSQL assignment_history and will render here."
      />
    </div>
  );
}
