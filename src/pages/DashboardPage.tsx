import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, ArrowRight, Database, Search } from 'lucide-react';
import { ACCOUNT_SLOTS } from '../config/slots.config';
import { useAccountsContext } from '../context/AccountsContext';
import { useAccountStats } from '../hooks/useAccountStats';
import { StatCard } from '../components/common/StatCard';
import { EmptyState } from '../components/common/EmptyState';
import { GameSelector } from '../components/games/GameSelector';

export function DashboardPage() {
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
  } = useAccountsContext();

  const stats = useAccountStats(accounts);

  const filteredAccounts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return accounts;

    return accounts.filter((account) => {
      if (account.email.toLowerCase().includes(q)) return true;
      return ACCOUNT_SLOTS.some((slot) => account[slot.key].toLowerCase().includes(q));
    });
  }, [accounts, searchQuery]);

  async function handleAddGame(name: string) {
    await addGame({ name });
  }

  return (
    <div className="space-y-6">
      {/* Supabase Configuration Notice (shown only when env vars are not yet set) */}
      {!isSupabaseReady ? (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-sky-500/25 bg-sky-500/5 px-4 py-3 text-sm">
          <div className="flex items-center gap-3 text-slate-300">
            <AlertCircle className="h-4 w-4 shrink-0 text-sky-400" />
            <span>
              Supabase environment keys are not configured yet. Showing isolated development seed data for{' '}
              <strong className="font-medium text-slate-100">FC27, GTA VI, and PES19</strong>.
            </span>
          </div>
          <Link
            to="/settings"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-300 hover:text-sky-200 whitespace-nowrap"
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

      {/* Error State */}
      {error ? (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
          {error}
        </div>
      ) : null}

      {/* Phase 2 Scoped Inventory Preview */}
      <section className="rounded-xl border border-[#222834] bg-[#11141A]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1F2530] px-5 py-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-100">
              {activeGame ? `${activeGame.name} Inventory Overview` : 'Account Inventory'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Showing {filteredAccounts.length} of {accounts.length} accounts · Credentials remain masked by default
            </p>
          </div>
          <Link
            to="/accounts"
            className="rounded-lg border border-[#262D3A] bg-[#161A22] px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-[#1C222D] whitespace-nowrap"
          >
            Manage Accounts
          </Link>
        </div>

        {isLoadingAccounts ? (
          <div className="space-y-3 p-5">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-12 animate-pulse rounded-lg bg-[#161A22]" />
            ))}
          </div>
        ) : filteredAccounts.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={Database}
              title={searchQuery ? 'No matching accounts' : 'No accounts in this game sheet'}
              description={
                searchQuery
                  ? `No accounts or assigned customers matched "${searchQuery}" in ${activeGame?.name ?? 'this game'}.`
                  : `Add your first PlayStation account or import a 9-column CSV file for ${activeGame?.name ?? 'this game'}.`
              }
              actionLabel={searchQuery ? 'Clear Search' : undefined}
              onAction={searchQuery ? () => setSearchQuery('') : undefined}
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#1F2530] text-xs font-medium text-slate-400">
                  <th className="px-5 py-3">Account Email</th>
                  <th className="px-4 py-3">Credentials</th>
                  <th className="px-4 py-3">PS5 Slots</th>
                  <th className="px-4 py-3">PS4 Slots</th>
                  <th className="px-4 py-3 text-right">Occupancy</th>
                  <th className="px-5 py-3 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1A202B]">
                {filteredAccounts.map((acc) => {
                  const ps5Occupied = [
                    acc.ps5_primary_account_name,
                    acc.ps5_secondary_account_name,
                    acc.ps5_offline_account_name,
                  ].filter((v) => v.trim().length > 0).length;

                  const ps4Occupied = [
                    acc.ps4_primary_account_name,
                    acc.ps4_secondary_account_name,
                    acc.ps4_offline_account_name,
                  ].filter((v) => v.trim().length > 0).length;

                  const statusLabel =
                    acc.availabilityStatus === 'available'
                      ? 'Available'
                      : acc.availabilityStatus === 'partial'
                      ? 'Partial'
                      : 'Full';

                  const statusTextClass =
                    acc.availabilityStatus === 'available'
                      ? 'text-emerald-400'
                      : acc.availabilityStatus === 'partial'
                      ? 'text-sky-400'
                      : 'text-amber-400';

                  return (
                    <tr key={acc.id} className="transition-colors hover:bg-[#151922]">
                      <td className="px-5 py-3.5 font-mono text-xs text-slate-200 whitespace-nowrap">
                        {acc.email}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs text-slate-500 whitespace-nowrap">
                        ••••••••••••
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs text-slate-300 tabular-nums whitespace-nowrap">
                        {ps5Occupied}/3 used
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs text-slate-300 tabular-nums whitespace-nowrap">
                        {ps4Occupied}/3 used
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-xs text-slate-200 tabular-nums whitespace-nowrap">
                        {acc.occupiedSlotsCount}/6
                      </td>
                      <td className={`px-5 py-3.5 text-right text-xs font-medium whitespace-nowrap ${statusTextClass}`}>
                        {statusLabel}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
