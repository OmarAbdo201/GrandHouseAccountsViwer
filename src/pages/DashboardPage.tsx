import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, Database, Plus, Search, Upload } from 'lucide-react';
import { AccountDrawer } from '../components/accounts/AccountDrawer';
import { AccountFormModal } from '../components/accounts/AccountFormModal';
import { AccountsTable } from '../components/accounts/AccountsTable';
import { CsvImportModal } from '../components/accounts/CsvImportModal';
import { DeleteAccountModal } from '../components/accounts/DeleteAccountModal';
import { EmptyState } from '../components/common/EmptyState';
import { Pagination } from '../components/common/Pagination';
import { StatCard } from '../components/common/StatCard';
import { GameSelector } from '../components/games/GameSelector';
import { useAccountsContext } from '../context/AccountsContext';
import { useToast } from '../context/ToastContext';
import { useAccountsQuery } from '../hooks/useAccountsQuery';
import { useAccountStats } from '../hooks/useAccountStats';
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

export function DashboardPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const {
    games,
    activeGameId,
    activeGame,
    accounts,
    searchQuery,
    setSearchQuery,
    isLoadingGames,
    isLoadingAccounts,
    error,
    isSupabaseReady,
    setActiveGameId,
    addGame,
    createAccount,
    updateAccount,
    deleteAccount,
  } = useAccountsContext();

  const [availabilityFilter, setAvailabilityFilter] = useState<
    AccountAvailabilityStatus | 'all'
  >('all');
  const [selectedAccount, setSelectedAccount] = useState<GamingAccountWithMeta | null>(null);
  const [formState, setFormState] = useState<{
    isOpen: boolean;
    mode: 'create' | 'edit';
    target: GamingAccountWithMeta | null;
  }>({ isOpen: false, mode: 'create', target: null });
  const [accountToDelete, setAccountToDelete] = useState<GamingAccountWithMeta | null>(null);
  const [isCsvImportOpen, setIsCsvImportOpen] = useState(false);

  const stats = useAccountStats(accounts);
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

  async function handleAddGame(name: string) {
    await addGame({ name });
  }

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

  async function handleCreateAccount(input: {
    gameId: string;
    email: string;
    password: string;
    backup_codes: string;
  }) {
    const created = await createAccount(input);
    showToast({
      variant: 'success',
      title: 'Account created',
      description: `${created.email} encrypted and saved.`,
    });
  }

  async function handleUpdateAccount(
    accountId: string,
    input: { email: string; password?: string; backup_codes?: string }
  ) {
    await updateAccount(accountId, input);
    showToast({
      variant: 'success',
      title: 'Account updated',
      description: `${input.email} credentials updated.`,
    });
  }

  async function handleConfirmDelete(accountId: string, forceUnassign: boolean) {
    const res = await deleteAccount(accountId, forceUnassign);
    if (res.status === 'ACTIVE_ASSIGNMENTS_EXIST') {
      throw new Error(
        `This account still has ${res.activeCount} active assignments. Confirm clearing active slots first.`
      );
    }
    showToast({
      variant: 'success',
      title: 'Account deleted',
      description: 'Account removed while preserving audit history.',
    });
  }

  return (
    <div className="space-y-6">
      {!isSupabaseReady ? (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm">
          <div className="flex items-center gap-3 text-red-200">
            <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
            <span>
              Supabase connection is not configured. Set{' '}
              <span className="font-mono">VITE_SUPABASE_URL</span> and{' '}
              <span className="font-mono">VITE_SUPABASE_ANON_KEY</span> to load live data.
            </span>
          </div>
          <Link
            to="/settings"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-red-200 hover:text-white whitespace-nowrap"
          >
            <span>View connection setup</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      ) : null}

      {/* Mobile Search Input */}
      <div className="relative md:hidden">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search email or customer..."
          className="w-full rounded-lg border border-[#222834] bg-[#11141A] py-2 pl-9 pr-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-emerald-500/60 focus:outline-none"
        />
      </div>

      {/* Game Selector */}
      <GameSelector
        games={games}
        activeGameId={activeGameId}
        onSelectGame={setActiveGameId}
        onAddGame={handleAddGame}
        isLoading={isLoadingGames}
      />

      {/* 6 KPI Statistics Cards */}
      <section aria-label="Game inventory statistics">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-6">
          <StatCard label="Total Accounts" value={stats.totalAccounts} />
          <StatCard
            label="Available Accounts"
            value={stats.availableAccounts}
            sublabel="0/6 used"
            tone="emerald"
          />
          <StatCard
            label="Partially Assigned"
            value={stats.partialAccounts}
            sublabel="1-5/6 used"
            tone="sky"
          />
          <StatCard
            label="Fully Assigned"
            value={stats.fullAccounts}
            sublabel="6/6 used"
            tone="amber"
          />
          <StatCard
            label="Total Assigned Slots"
            value={`${stats.totalAssignedSlots}/${stats.totalCapacitySlots}`}
          />
          <StatCard label="Total Customers" value={stats.totalCustomers} />
        </div>
      </section>

      {error ? (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
          {error}
        </div>
      ) : null}

      {/* Accounts Table */}
      <section className="rounded-xl border border-[#222834] bg-[#11141A]">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#1F2530] px-5 py-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-100">
              {activeGame ? `${activeGame.name} Accounts` : 'Account Inventory'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Showing {filteredTotal} of {accounts.length} accounts · Credentials auto-hide after 15 seconds
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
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

            <button
              type="button"
              disabled={!isSupabaseReady}
              onClick={() => setIsCsvImportOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#262D3A] bg-[#161A22] px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-[#1C222D] disabled:opacity-40 whitespace-nowrap"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Import CSV</span>
            </button>

            <button
              type="button"
              disabled={!isSupabaseReady || games.length === 0}
              onClick={() => setFormState({ isOpen: true, mode: 'create', target: null })}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#262D3A] bg-[#161A22] px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-[#1C222D] disabled:opacity-40 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Account</span>
            </button>
          </div>
        </div>

        {isLoadingGames || isLoadingAccounts ? (
          <div className="space-y-3 p-5">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-12 animate-pulse rounded-lg bg-[#161A22]" />
            ))}
          </div>
        ) : !isSupabaseReady ? (
          <div className="p-6">
            <EmptyState
              icon={AlertCircle}
              title="Supabase connection required"
              description="Configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to connect PlayVault Admin to your database."
            />
          </div>
        ) : games.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={Database}
              title="No games in Supabase yet"
              description="Upload a game CSV file (e.g. FC27.csv) to create its game sheet and import accounts automatically."
              actionLabel="Import Game CSV"
              onAction={() => setIsCsvImportOpen(true)}
            />
          </div>
        ) : paginatedAccounts.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={Database}
              title={
                searchQuery || availabilityFilter !== 'all'
                  ? 'No matching accounts'
                  : 'No accounts in this game sheet'
              }
              description={
                searchQuery || availabilityFilter !== 'all'
                  ? `No accounts matched your current search or filter in ${activeGame?.name ?? 'this game'}.`
                  : `Import a CSV or add your first PlayStation account for ${activeGame?.name ?? 'this game'}.`
              }
              actionLabel={
                searchQuery || availabilityFilter !== 'all'
                  ? 'Reset Filters'
                  : 'Add Account'
              }
              onAction={
                searchQuery || availabilityFilter !== 'all'
                  ? () => {
                      setSearchQuery('');
                      setAvailabilityFilter('all');
                    }
                  : () => setFormState({ isOpen: true, mode: 'create', target: null })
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
              onEditAccount={(account) =>
                setFormState({ isOpen: true, mode: 'edit', target: account })
              }
              onDeleteAccount={setAccountToDelete}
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
        onEditAccount={(account) =>
          setFormState({ isOpen: true, mode: 'edit', target: account })
        }
        onDeleteAccount={setAccountToDelete}
        onAssignSlot={handleAssignSlot}
      />

      <AccountFormModal
        isOpen={formState.isOpen}
        mode={formState.mode}
        games={games}
        defaultGameId={activeGameId}
        initialAccount={formState.target}
        onClose={() => setFormState({ isOpen: false, mode: 'create', target: null })}
        onCreate={handleCreateAccount}
        onUpdate={handleUpdateAccount}
      />

      <DeleteAccountModal
        account={accountToDelete}
        gameName={games.find((g) => g.id === accountToDelete?.gameId)?.name}
        onClose={() => setAccountToDelete(null)}
        onConfirmDelete={handleConfirmDelete}
      />

      <CsvImportModal
        isOpen={isCsvImportOpen}
        onClose={() => setIsCsvImportOpen(false)}
      />
    </div>
  );
}
