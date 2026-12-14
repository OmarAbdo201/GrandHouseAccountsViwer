import React from 'react';
import { UserPlus } from 'lucide-react';
import { useAccountsContext } from '../context/AccountsContext';
import { EmptyState } from '../components/common/EmptyState';

export function AssignAccountPage() {
  const { activeGame } = useAccountsContext();

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-[#222834] bg-[#11141A] p-6">
        <h2 className="font-display text-lg font-semibold text-slate-100">Assign Account</h2>
        <p className="mt-1 text-sm text-slate-400">
          Dedicated 6-slot customer assignment workflow for{' '}
          <span className="text-slate-200">{activeGame?.name ?? 'selected game'}</span>.
        </p>
      </div>

      <EmptyState
        icon={UserPlus}
        title="Assignment Workflow Ready for Phase 5"
        description="This route will host the step-by-step account picker, 15-second auto-masked credential panel, 2×3 PS5/PS4 slot matrix, and overwrite confirmation guard."
      />
    </div>
  );
}
