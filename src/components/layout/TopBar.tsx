import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Menu, Search, UserPlus, X } from 'lucide-react';
import { useAccountsContext } from '../../context/AccountsContext';

interface TopBarProps {
  onOpenMobileMenu: () => void;
}

const ROUTE_TITLES: Record<string, string> = {
  '/': 'Dashboard',
  '/assign': 'Assign Account',
  '/accounts': 'Manage Accounts',
  '/customers': 'Customers',
  '/history': 'Activity History',
  '/settings': 'Settings',
};

export function TopBar({ onOpenMobileMenu }: TopBarProps) {
  const location = useLocation();
  const { activeGame, searchQuery, setSearchQuery } = useAccountsContext();
  const pageTitle = ROUTE_TITLES[location.pathname] ?? 'Dashboard';

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-[#1F2530] bg-[#090B0E]/95 px-4 backdrop-blur-sm sm:px-6">
      {/* Left: Mobile Trigger + Breadcrumb */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="rounded-lg border border-[#222834] bg-[#11141A] p-2 text-slate-300 hover:bg-[#181D27] lg:hidden"
          aria-label="Open navigation menu"
        >
          <Menu className="h-4 w-4" />
        </button>

        <div className="flex items-center gap-2 text-sm min-w-0">
          <span className="hidden text-slate-500 sm:inline whitespace-nowrap">Inventory</span>
          <span className="hidden text-slate-600 sm:inline">/</span>
          <h1 className="font-display font-semibold text-slate-100 truncate">{pageTitle}</h1>
          {activeGame ? (
            <>
              <span className="text-slate-600">/</span>
              <span className="text-slate-300 truncate">{activeGame.name}</span>
            </>
          ) : null}
        </div>
      </div>

      {/* Center: Global Search */}
      <div className="relative hidden max-w-md flex-1 md:block">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder={
            activeGame
              ? `Search ${activeGame.name} by email or customer...`
              : 'Search accounts or customers...'
          }
          className="w-full rounded-lg border border-[#222834] bg-[#11141A] py-2 pl-9 pr-9 text-sm text-slate-100 placeholder:text-slate-500 focus:border-emerald-500/60 focus:outline-none"
        />
        {searchQuery ? (
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-200"
            aria-label="Clear search"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        ) : null}
      </div>

      {/* Right: Primary Action */}
      <div className="flex items-center shrink-0">
        <Link
          to="/assign"
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-emerald-500 whitespace-nowrap shrink-0"
        >
          <UserPlus className="h-4 w-4" />
          <span>Assign Account</span>
        </Link>
      </div>
    </header>
  );
}
