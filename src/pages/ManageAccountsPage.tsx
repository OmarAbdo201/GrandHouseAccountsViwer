import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, Database, Plus, Search, Upload } from 'lucide-react';
import { AccountDrawer } from '../components/accounts/AccountDrawer';
import { AccountFormModal } from '../components/accounts/AccountFormModal';
import { AccountsTable } from '../components/accounts/AccountsTable';
import { CsvImportModal } from '../components/accounts/CsvImportModal';
import { DeleteAccountModal } from '../components/accounts/DeleteAccountModal';
import { EmptyState } from '../components/common/EmptyState';
import { Pagination } from '../components/common/Pagination';
import { GameSelector } from '../components/games/GameSelector';
import { useAccountsContext } from '../context/AccountsContext';
import { usePreferences } from '../context/PreferencesContext';
import { useToast } from '../context/ToastContext';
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
  const { t } = usePreferences();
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

  async function handleCreateAccount(input: {
    gameId: string;
    email: string;
    password: string;
    backup_codes: string;
  }) {
    const created = await createAccount(input);
    showToast({
      variant: 'success',
      title: t('Account created'),
      description: t('{email} added to inventory.', { email: created.email }),
    });
  }

  async function handleUpdateAccount(
    accountId: string,
    input: { email: string; password?: string; backup_codes?: string }
  ) {
    await updateAccount(accountId, input);
    showToast({
      variant: 'success',
      title: t('Account updated'),
      description: t('{email} updated without altering slot assignments.', {
        email: input.email,
      }),
    });
  }

  async function handleConfirmDelete(accountId: string, forceUnassign: boolean) {
    const res = await deleteAccount(accountId, forceUnassign);
    if (res.status === 'ACTIVE_ASSIGNMENTS_EXIST') {
      throw new Error(
        t(
          'This account still has {count} active assignments. Confirm clearing active slots first.',
          { count: res.activeCount }
        )
      );
    }
    showToast({
      variant: 'success',
      title: t('Account deleted'),
      description: t('Account removed while preserving audit history.'),
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#222834] bg-[#11141A] p-6">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-100">
            {t('Manage Accounts')}
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            {t('Add, inspect, edit, import CSVs, and safely delete gaming accounts for')}{' '}
            <span className="text-slate-200" dir="auto">
              {activeGame?.name ?? t('your games')}
            </span>
            .
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={!isSupabaseReady}
            onClick={() => setIsCsvImportOpen(true)}
            className="inline-flex items-center gap-2 rounded-lg border border-[#262D3A] bg-[#161A22] px-4 py-2 text-sm font-medium text-slate-200 transition-colors hover:bg-[#1E2430] disabled:opacity-40 whitespace-nowrap"
          >
            <Upload className="h-4 w-4" />
            <span>{t('Import CSV')}</span>
          </button>

          <button
            type="button"
            disabled={!isSupabaseReady || games.length === 0}
            onClick={() => setFormState({ isOpen: true, mode: 'create', target: null })}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-emerald-500 disabled:opacity-40 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            <span>{t('Add Account')}</span>
          </button>
        </div>
      </div>

      {error ? (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
          {error}
        </div>
      ) : null}

      <GameSelector
        games={games}
        activeGameId={activeGameId}
        onSelectGame={setActiveGameId}
        onAddGame={(name, isPackage) => addGame({ name, isPackage }).then(() => undefined)}
        isLoading={isLoadingGames}
      />

      <section className="rounded-xl border border-[#222834] bg-[#11141A]">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#1F2530] px-5 py-4">
          <div className="flex flex-wrap items-center gap-4">
            <p className="text-xs text-slate-400 tabular-nums">
              {t('Showing {filtered} of {total} accounts in', {
                filtered: filteredTotal,
                total: accounts.length,
              })}{' '}
              <span className="text-slate-200" dir="auto">
                {activeGame?.name ?? t('inventory')}
              </span>
            </p>

            <div className="relative">
              <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('Filter email or customer...')}
                className="w-56 rounded-lg border border-[#222834] bg-[#0B0E13] py-1.5 ps-8 pe-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-emerald-500/60 focus:outline-none"
              />
            </div>
          </div>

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
                  {t(opt.label)}
                </button>
              );
            })}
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
              title={t('Supabase connection required')}
              description={t(
                'Configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to manage live PlayStation accounts.'
              )}
            />
          </div>
        ) : games.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={Database}
              title={t('No games in Supabase yet')}
              description={t(
                'Click Import CSV to upload a file named after a game (e.g. FC27.csv) and create its accounts automatically.'
              )}
              actionLabel={t('Import Game CSV')}
              onAction={() => setIsCsvImportOpen(true)}
            />
          </div>
        ) : paginatedAccounts.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={Database}
              title={t('No matching accounts')}
              description={
                searchQuery || availabilityFilter !== 'all'
                  ? t('Try clearing your search or switching the availability filter.')
                  : t('No accounts exist yet for {game}.', {
                      game: activeGame?.name ?? t('this game'),
                    })
              }
              actionLabel={
                searchQuery || availabilityFilter !== 'all'
                  ? t('Reset Filters')
                  : t('Add First Account')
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
