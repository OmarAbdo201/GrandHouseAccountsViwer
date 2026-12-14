import React from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, UserPlus } from 'lucide-react';
import { useAccountsContext } from '../context/AccountsContext';
import { EmptyState } from '../components/common/EmptyState';

export function AssignAccountPage() {
  const [searchParams] = useSearchParams();
  const { activeGame, accounts } = useAccountsContext();

  const preselectedAccountId = searchParams.get('accountId');
  const preselectedPlatform = searchParams.get('platform');
  const preselectedType = searchParams.get('type');
  const preselectedAccount = accounts.find((a) => a.id === preselectedAccountId) ?? null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#222834] bg-[#11141A] p-6">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-100">Assign Account</h2>
          <p className="mt-1 text-sm text-slate-400">
            Dedicated 6-slot customer assignment workflow for{' '}
            <span className="text-slate-200">{activeGame?.name ?? 'selected game'}</span>.
          </p>
        </div>

        <Link
          to="/"
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#262D3A] bg-[#161A22] px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-[#1E2430] whitespace-nowrap"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Dashboard</span>
        </Link>
      </div>

      {preselectedAccount ? (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 px-5 py-4 text-sm text-slate-200">
          Pre-selected account:{' '}
          <span className="font-mono text-emerald-300">{preselectedAccount.email}</span>
          {preselectedPlatform && preselectedType ? (
            <span className="ml-2 text-slate-400">
              ({preselectedPlatform} · {preselectedType})
            </span>
          ) : null}
        </div>
      ) : null}

      <EmptyState
        icon={UserPlus}
        title="Assignment Workflow Ready for Phase 5"
        description="Phase 5 will wire the interactive account picker, 15-second auto-masked credential panel, 2×3 PS5/PS4 slot matrix, and overwrite confirmation guard."
      />
    </div>
  );
}
