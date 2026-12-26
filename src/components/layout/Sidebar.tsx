import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  UserPlus,
  Database,
  Users,
  History,
  Settings,
  Shield,
  LogOut,
  X,
} from 'lucide-react';
import { useAccountsContext } from '../../context/AccountsContext';
import { usePreferences } from '../../context/PreferencesContext';
import { supabase } from '../../lib/supabase';
import { groupGames } from '../../utils/gameClassification';

interface SidebarProps {
  isOpenMobile: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/assign', label: 'Assign Account', icon: UserPlus, end: false },
  { to: '/accounts', label: 'Manage Accounts', icon: Database, end: false },
  { to: '/customers', label: 'Customers', icon: Users, end: false },
  { to: '/history', label: 'Activity History', icon: History, end: false },
  { to: '/settings', label: 'Settings', icon: Settings, end: false },
];

export function Sidebar({ isOpenMobile, onCloseMobile }: SidebarProps) {
  const { games, activeGameId, setActiveGameId } = useAccountsContext();
  const { t } = usePreferences();

  const content = (
    <div className="flex h-full w-64 flex-col border-e border-[#1F2530] bg-[#0C0F14]">
      {/* Brand Wordmark */}
      <div className="flex h-16 items-center justify-between border-b border-[#1F2530] px-5">
        <NavLink
          to="/"
          onClick={onCloseMobile}
          className="flex items-center gap-2.5 whitespace-nowrap shrink-0"
        >
          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-400">
            <Shield className="h-4 w-4" />
          </div>
          <span className="font-display text-base font-semibold tracking-tight text-slate-100">
            Grand House
          </span>
        </NavLink>

        <button
          type="button"
          onClick={onCloseMobile}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-[#161B24] hover:text-slate-100 lg:hidden"
          aria-label={t('Close navigation menu')}
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Primary Navigation */}
      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label={t('Main navigation')}>
        <p className="px-3 pb-2 text-xs font-medium text-slate-500">{t('Workspace')}</p>
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={onCloseMobile}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-[#171C26] text-slate-100 border border-[#262E3D]'
                    : 'border border-transparent text-slate-400 hover:bg-[#131720] hover:text-slate-200'
                }`
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{t(item.label)}</span>
            </NavLink>
          );
        })}

        {/* Quick Game / Package Selector */}
        {(() => {
          const grouped = groupGames(games);
          const sections = [
            { label: 'Games', items: grouped.games },
            { label: 'Packages', items: grouped.packages },
          ].filter((s) => s.items.length > 0);
          return sections.map((section) => (
            <div key={section.label} className="pt-6">
              <p className="px-3 pb-2 text-xs font-medium text-slate-500">
                {t(section.label)}
              </p>
              <div className="space-y-1">
                {section.items.map((game) => {
                  const isSelected = game.id === activeGameId;
                  return (
                    <button
                      key={game.id}
                      type="button"
                      onClick={() => {
                        setActiveGameId(game.id);
                        onCloseMobile();
                      }}
                      className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-start text-sm transition-colors ${
                        isSelected
                          ? 'bg-emerald-500/10 text-emerald-300 font-medium'
                          : 'text-slate-400 hover:bg-[#131720] hover:text-slate-200'
                      }`}
                    >
                      <span className="truncate">{game.name}</span>
                      <span className="font-mono text-xs text-slate-500">{game.slug}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ));
        })()}
      </nav>

      {/* Footer: sign out of Supabase Auth */}
      <div className="border-t border-[#1F2530] px-3 py-3">
        <button
          type="button"
          onClick={() => supabase?.auth.signOut()}
          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-start text-sm text-slate-400 transition-colors hover:bg-[#131720] hover:text-slate-200"
        >
          <LogOut className="h-4 w-4 rtl:-scale-x-100" />
          {t('Logout')}
        </button>
        <p className="px-2.5 pt-1 text-xs text-slate-500">
          {t('PlayStation Account Manager')}
        </p>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop fixed sidebar */}
      <aside className="hidden lg:block lg:shrink-0">{content}</aside>

      {/* Mobile / Tablet slide-over */}
      {isOpenMobile ? (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex h-full">{content}</aside>
        </div>
      ) : null}
    </>
  );
}
