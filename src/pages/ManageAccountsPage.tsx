import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Database } from 'lucide-react';
import { AccountDrawer } from '../components/accounts/AccountDrawer';
import { AccountsTable } from '../components/accounts/AccountsTable';
import { EmptyState } from '../components/common/EmptyState';
import { Pagination } from '../components/common/Pagination';
import { GameSelector } from '../components/games/GameSelector';
import { useAccountsContext } from '../context/AccountsContext';
import { useAccountsQuery } from '../hooks/useAccountsQuery';
import {
  AccountAvailabilityStatus,
  AccountSlotType,
  GamingAccountWithMeta,
  PlayStationPlatform,
} from '../types';

const AVAILABILITY_FILTERS: Array<{
  value: AccountAvailabilityStatus | 'all';
  label: string;
}> = [
  { value: 'all', label: 'All' },
  { value: 'available', label: 'Available' },
  { value: 'partial', label: 'Partial' },
  { value: 'full', label: 'Full' },
];

export function ManageAccountsPage() {
  const navigate = useNavigate();
  const {
    games,
    activeGameId,
    activeGame,
    accounts,
    searchQuery,
    setSearchQuery,
    isLoadingGames,
    isLoadingAccounts,
    setActiveGameId,
    addGame,
  } = useAccountsContext();

  const [availabilityFilter, setAvailabilityFilter] = useState<
    AccountAvailabilityStatus | 'all'
  >('all');
  const [selectedAccount, setSelectedAccount] = useState<GamingAccountWithMeta | null>(null);

  const {
    filteredTotal,
    paginatedAccounts,
    sortField,
    sortDirection,
    toggleSort,
    page,
    pageSize,
    setPage,
    setPageSize,
  } = useAccountsQuery({
    accounts,
    searchQuery,
    availabilityFilter,
  });

  function handleAssignSlot(
    account: GamingAccountWithMeta,
    platform?: PlayStationPlatform,
    accountType?: AccountSlotType
  ) {
    const params = new URLSearchParams({
      gameId: account.gameId,
      accountId: account.id,
    });
    if (platform) params.set('platform', platform);
    if (accountType) params.set('type', accountType);
    setSelectedAccount(null);
    navigate(`/assign?${params.toString()}`);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#222834] bg-[#11141A] p-6">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-100">
            Manage Accounts
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            Inspect credentials, six-slot occupancy, and availability for{' '}
            <span className="text-slate-200">{activeGame?.name ?? 'selected game'}</span>.
            Account creation, editing, deletion, and CSV tools unlock in Phases 4 & 7.
          </p>
        </div>
      </div>

      <GameSelector
        games={games}
        activeGameId={activeGameId}
        onSelectGame={setActiveGameId}
        onAddGame={(name) => addGame({ name }).then(() => undefined)}
        isLoading={isLoadingGames}
      />

      <section className="rounded-xl border border-[#222834] bg-[#11141A]">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#1F2530] px-5 py-4">
          <p className="text-xs text-slate-400 tabular-nums">
            Showing {filteredTotal} of {accounts.length} accounts in{' '}
            <span className="text-slate-200">{activeGame?.name ?? 'game'}</span>
          </p>

          <div className="flex items-center gap-1 rounded-lg border border-[#222834] bg-[#0B0E13] p-1">
            {AVAILABILITY_FILTERS.map((opt) => {
              const active = availabilityFilter === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setAvailabilityFilter(opt.value)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#1A202B] text-slate-100'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {isLoadingAccounts ? (
          <div className="space-y-3 p-5">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-12 animate-pulse rounded-lg bg-[#161A22]" />
            ))}
          </div>
        ) : paginatedAccounts.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={Database}
              title="No matching accounts"
              description="Try clearing your search or switching the availability filter."
              actionLabel={
                searchQuery || availabilityFilter !== 'all' ? 'Reset Filters' : undefined
              }
              onAction={
                searchQuery || availabilityFilter !== 'all'
                  ? () => {
                      setSearchQuery('');
                      setAvailabilityFilter('all');
                    }
                  : undefined
              }
            />
          </div>
        ) : (
          <>
            <AccountsTable
              accounts={paginatedAccounts}
              sortField={sortField}
              sortDirection={sortDirection}
              onSort={toggleSort}
              onViewAccount={setSelectedAccount}
              onAssignSlot={handleAssignSlot}
            />
            <Pagination
              page={page}
              pageSize={pageSize}
              totalItems={filteredTotal}
              onPageChange={setPage}
              onPageSizeChange={setPageSize}
            />
          </>
        )}
      </section>

      <AccountDrawer
        account={selectedAccount}
        gameName={activeGame?.name}
        onClose={() => setSelectedAccount(null)}
        onAssignSlot={handleAssignSlot}
      />
    </div>
  );
}
