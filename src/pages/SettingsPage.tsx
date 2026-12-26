import React, { useEffect, useState } from 'react';
import { CheckCircle2, Gamepad2, Lock, Merge, Pencil, Server } from 'lucide-react';
import { useAccountsContext } from '../context/AccountsContext';
import { usePreferences } from '../context/PreferencesContext';
import { fetchGameAccountCounts } from '../services/gameService';
import { groupGames } from '../utils/gameClassification';
import type { Game } from '../types';

export function SettingsPage() {
  const { t } = usePreferences();
  const { isSupabaseReady, games, error } = useAccountsContext();

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-[#222834] bg-[#11141A] p-6">
        <h2 className="font-display text-lg font-semibold text-slate-100">
          {t('Architecture & Supabase Settings')}
        </h2>
        <p className="mt-1 text-sm text-slate-400">
          {t(
            'Environment configuration status, database schema migrations, and security posture.'
          )}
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
            <span>{t('Supabase Connection Status')}</span>
          </div>
          <p className="mt-2 text-sm text-slate-400">
            {isSupabaseReady
              ? t('Public Supabase URL and anon key detected via environment variables.')
              : t('Waiting for VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your .env file.')}
          </p>
          <div className="mt-4 space-y-2 border-t border-[#1F2530] pt-4 text-xs text-slate-300">
            <div className="flex items-center justify-between">
              <span className="text-slate-400">{t('Latest Migration')}</span>
              <span className="font-mono text-slate-200" dir="ltr">
                supabase/migrations/011_rename_merge_games.sql
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">{t('Edge Functions')}</span>
              <span className="font-mono text-slate-200">{t('None — Supabase Auth login')}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">{t('Active Games Loaded')}</span>
              <span className="font-mono tabular-nums text-slate-200">{games.length}</span>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-[#222834] bg-[#11141A] p-5">
          <div className="flex items-center gap-2.5 text-sm font-semibold text-slate-100">
            <Lock className="h-4 w-4 text-sky-400" />
            <span>{t('Credential Access Architecture')}</span>
          </div>
          <ul className="mt-3 space-y-2.5 text-sm text-slate-400">
            <li className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              <span>
                {t(
                  'Credentials are stored in PostgreSQL and accessible only to authenticated admins.'
                )}
              </span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              <span>
                {t(
                  'Row Level Security (RLS) restricts all tables to verified entries in admin_users.'
                )}
              </span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              <span>
                {t(
                  'All games, accounts, customers, and audit history are read live from Supabase with zero mock fallback data.'
                )}
              </span>
            </li>
          </ul>
        </div>
      </div>

      <GamesManagementSection />
    </div>
  );
}

function GamesManagementSection() {
  const { t } = usePreferences();
  const { games, renameGame, mergeGames, setGamePackage } = useAccountsContext();
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [mergingId, setMergingId] = useState<string | null>(null);
  const [mergeTargetId, setMergeTargetId] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [conflictGame, setConflictGame] = useState<Game | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (games.length === 0) return;
    fetchGameAccountCounts(games)
      .then((result) => {
        if (!cancelled) setCounts(result);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [games]);

  const startRename = (game: Game) => {
    setRenamingId(game.id);
    setRenameValue(game.name);
    setMergingId(null);
    setConflictGame(null);
    setErrorText(null);
    setMessage(null);
  };

  const startMerge = (game: Game, target?: Game) => {
    setMergingId(game.id);
    setMergeTargetId(target?.id ?? '');
    setRenamingId(null);
    setConflictGame(null);
    setErrorText(null);
    setMessage(null);
  };

  const submitRename = async (game: Game) => {
    setBusy(true);
    setErrorText(null);
    try {
      const renamed = await renameGame(game.id, renameValue);
      setRenamingId(null);
      setMessage(t('Renamed to "{name}".', { name: renamed.name }));
    } catch (err) {
      const text = err instanceof Error ? err.message : t('Could not save. Try again.');
      setErrorText(text);
      const clash = games.find(
        (g) =>
          g.id !== game.id &&
          g.name.trim().toLowerCase() === renameValue.trim().toLowerCase()
      );
      setConflictGame(clash ?? null);
    } finally {
      setBusy(false);
    }
  };

  const submitMerge = async (game: Game) => {
    const target = games.find((g) => g.id === mergeTargetId);
    if (!target) return;
    setBusy(true);
    setErrorText(null);
    try {
      await mergeGames(game.id, target.id);
      setMergingId(null);
      setMessage(
        t('Merged "{source}" into "{target}".', {
          source: game.name,
          target: target.name,
        })
      );
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : t('Could not save. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  const submitMove = async (game: Game) => {
    setBusy(true);
    setErrorText(null);
    try {
      await setGamePackage(game.id, !game.isPackage);
      setMessage(
        t('Moved "{name}" to {section}.', {
          name: game.name,
          section: t(game.isPackage ? 'Games' : 'Packages'),
        })
      );
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : t('Could not save. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-[#222834] bg-[#11141A] p-5">
      <div className="flex items-center gap-2.5 text-sm font-semibold text-slate-100">
        <Gamepad2 className="h-4 w-4 text-emerald-400" />
        <span>{t('Games & Packages')}</span>
      </div>
      <p className="mt-2 text-sm text-slate-400">
        {t(
          'Rename a game/package, or merge it into another one. Accounts, slots and history move with it.'
        )}
      </p>

      {message ? (
        <div className="mt-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-300">
          {message}
        </div>
      ) : null}
      {errorText ? (
        <div className="mt-3 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">
          {errorText}
        </div>
      ) : null}

      {[
        { label: 'Games', items: groupGames(games).games },
        { label: 'Packages', items: groupGames(games).packages },
      ]
        .filter((s) => s.items.length > 0)
        .map((section) => (
          <div key={section.label} className="mt-4">
            <h3 className="text-xs font-semibold text-slate-400">{t(section.label)}</h3>
            <ul className="divide-y divide-[#1F2530]">
              {section.items.map((game) => (
          <li key={game.id} className="py-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-100" dir="auto">
                {game.name}
              </span>
              <span className="text-xs text-slate-400">
                {t('{count} accounts', { count: counts[game.id] ?? 0 })}
              </span>
              <button
                type="button"
                onClick={() => startRename(game)}
                className="inline-flex items-center gap-1 rounded-lg border border-[#2A3140] px-2.5 py-1.5 text-xs text-slate-200 hover:bg-[#1A1F29]"
              >
                <Pencil className="h-3.5 w-3.5" />
                {t('Rename')}
              </button>
              <button
                type="button"
                onClick={() => startMerge(game)}
                disabled={games.length < 2}
                className="inline-flex items-center gap-1 rounded-lg border border-[#2A3140] px-2.5 py-1.5 text-xs text-slate-200 hover:bg-[#1A1F29] disabled:opacity-40"
              >
                <Merge className="h-3.5 w-3.5" />
                {t('Merge')}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => submitMove(game)}
                className="inline-flex items-center gap-1 rounded-lg border border-[#2A3140] px-2.5 py-1.5 text-xs text-slate-200 hover:bg-[#1A1F29] disabled:opacity-40"
              >
                {game.isPackage ? t('Move to Games') : t('Move to Packages')}
              </button>
            </div>

            {renamingId === game.id ? (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <input
                  value={renameValue}
                  onChange={(e) => setRenameValue(e.target.value)}
                  dir="auto"
                  className="min-w-56 flex-1 rounded-lg border border-[#2A3140] bg-[#0D1016] px-3 py-2 text-sm text-slate-100"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => submitRename(game)}
                  className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
                >
                  {busy ? t('Saving...') : t('Save')}
                </button>
                <button
                  type="button"
                  onClick={() => setRenamingId(null)}
                  className="rounded-lg border border-[#2A3140] px-3 py-2 text-xs text-slate-200"
                >
                  {t('Cancel')}
                </button>
                {conflictGame ? (
                  <button
                    type="button"
                    onClick={() => startMerge(game, conflictGame)}
                    className="rounded-lg border border-amber-500/40 px-3 py-2 text-xs text-amber-300"
                  >
                    {t('Merge into "{name}" instead', { name: conflictGame.name })}
                  </button>
                ) : null}
              </div>
            ) : null}

            {mergingId === game.id ? (
              <div className="mt-2 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={mergeTargetId}
                    onChange={(e) => setMergeTargetId(e.target.value)}
                    className="min-w-56 flex-1 rounded-lg border border-[#2A3140] bg-[#0D1016] px-3 py-2 text-sm text-slate-100"
                  >
                    <option value="">{t('Merge into...')}</option>
                    {games
                      .filter((g) => g.id !== game.id)
                      .map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name}
                        </option>
                      ))}
                  </select>
                  <button
                    type="button"
                    disabled={busy || !mergeTargetId}
                    onClick={() => submitMerge(game)}
                    className="rounded-lg bg-amber-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
                  >
                    {busy ? t('Saving...') : t('Yes, merge')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setMergingId(null)}
                    className="rounded-lg border border-[#2A3140] px-3 py-2 text-xs text-slate-200"
                  >
                    {t('Cancel')}
                  </button>
                </div>
                {mergeTargetId ? (
                  <p className="text-xs text-amber-300">
                    {t(
                      'All {count} account(s) in "{source}" will move to "{target}", and "{source}" will disappear. Slots, customers and history stay as they are. This cannot be undone.',
                      {
                        count: counts[game.id] ?? 0,
                        source: game.name,
                        target: games.find((g) => g.id === mergeTargetId)?.name ?? '',
                      }
                    )}
                  </p>
                ) : null}
              </div>
            ) : null}
          </li>
              ))}
            </ul>
          </div>
        ))}
    </div>
  );
}
