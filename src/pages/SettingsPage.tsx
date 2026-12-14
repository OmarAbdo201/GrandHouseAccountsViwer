import React from 'react';
import { CheckCircle2, Lock, Server } from 'lucide-react';
import { useAccountsContext } from '../context/AccountsContext';

export function SettingsPage() {
  const { isSupabaseReady, games, error } = useAccountsContext();

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-[#222834] bg-[#11141A] p-6">
        <h2 className="font-display text-lg font-semibold text-slate-100">
          Architecture & Supabase Settings
        </h2>
        <p className="mt-1 text-sm text-slate-400">
          Environment configuration status, database schema migrations, and security posture.
        </p>
      </div>

      {error ? (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
          {error}
        </div>
      ) : null}

      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-[#222834] bg-[#11141A] p-5">
          <div className="flex items-center gap-2.5 text-sm font-semibold text-slate-100">
            <Server className="h-4 w-4 text-emerald-400" />
            <span>Supabase Connection Status</span>
          </div>
          <p className="mt-2 text-sm text-slate-400">
            {isSupabaseReady
              ? 'Public Supabase URL and anon key detected via environment variables.'
              : 'Waiting for VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your .env file.'}
          </p>
          <div className="mt-4 space-y-2 border-t border-[#1F2530] pt-4 text-xs text-slate-300">
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Latest Migration</span>
              <span className="font-mono text-slate-200">
                supabase/migrations/005_auto_game_csv_import.sql
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Edge Functions</span>
              <span className="font-mono text-slate-200">
                credentials-crypto · csv-bulk-import
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Active Games Loaded</span>
              <span className="font-mono tabular-nums text-slate-200">{games.length}</span>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-[#222834] bg-[#11141A] p-5">
          <div className="flex items-center gap-2.5 text-sm font-semibold text-slate-100">
            <Lock className="h-4 w-4 text-sky-400" />
            <span>Credential Protection Architecture</span>
          </div>
          <ul className="mt-3 space-y-2.5 text-sm text-slate-400">
            <li className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              <span>AES-256-GCM encryption runs exclusively inside server-side Edge Functions.</span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              <span>Row Level Security (RLS) restricts all tables to verified entries in admin_users.</span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              <span>All games, accounts, customers, and audit history are read live from Supabase with zero mock fallback data.</span>
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
}
