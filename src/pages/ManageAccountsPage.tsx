import React from 'react';
import { Database } from 'lucide-react';
import { useAccountsContext } from '../context/AccountsContext';
import { EmptyState } from '../components/common/EmptyState';

export function ManageAccountsPage() {
  const { activeGame } = useAccountsContext();

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-[#222834] bg-[#11141A] p-6">
        <h2 className="font-display text-lg font-semibold text-slate-100">Manage Accounts</h2>
        <p className="mt-1 text-sm text-slate-400">
          Add, edit, delete, and bulk import/export accounts for{' '}
          <span className="text-slate-200">{activeGame?.name ?? 'selected game'}</span>.
        </p>
      </div>

      <EmptyState
        icon={Database}
        title="Full 6-Slot Table & CRUD Ready for Phases 3–4 & 7"
        description="Phase 3 adds the interactive 6-slot table with reveal/copy controls and pagination; Phase 4 adds account CRUD; Phase 7 adds 9-column CSV import and formula-safe export."
      />
    </div>
  );
}
