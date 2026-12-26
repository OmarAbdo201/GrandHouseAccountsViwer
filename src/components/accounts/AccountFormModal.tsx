import React, { useEffect, useState } from 'react';
import { groupGames } from '../../utils/gameClassification';
import { Eye, EyeOff, Lock, X } from 'lucide-react';
import { usePreferences } from '../../context/PreferencesContext';
import { Game, GamingAccountWithMeta } from '../../types';
import { isValidEmail } from '../../utils/validators';

interface AccountFormModalProps {
  isOpen: boolean;
  mode: 'create' | 'edit';
  games: Game[];
  defaultGameId: string;
  initialAccount?: GamingAccountWithMeta | null;
  onClose: () => void;
  onCreate: (input: {
    gameId: string;
    email: string;
    password: string;
    backup_codes: string;
  }) => Promise<void>;
  onUpdate: (
    accountId: string,
    input: { email: string; password?: string; backup_codes?: string }
  ) => Promise<void>;
}

export function AccountFormModal({
  isOpen,
  mode,
  games,
  defaultGameId,
  initialAccount,
  onClose,
  onCreate,
  onUpdate,
}: AccountFormModalProps) {
  const { t } = usePreferences();
  const [gameId, setGameId] = useState(defaultGameId);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [backupCodes, setBackupCodes] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setShowPassword(false);

    if (mode === 'edit' && initialAccount) {
      setGameId(initialAccount.gameId);
      setEmail(initialAccount.email);
      setPassword('');
      setBackupCodes('');
    } else {
      setGameId(defaultGameId || (games[0]?.id ?? ''));
      setEmail('');
      setPassword('');
      setBackupCodes('');
    }
  }, [isOpen, mode, initialAccount, defaultGameId, games]);

  if (!isOpen) return null;

  const gameName = games.find((g) => g.id === gameId)?.name ?? t('Selected Game');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !isValidEmail(trimmedEmail)) {
      setError(t('Please enter a valid PlayStation account email address.'));
      return;
    }

    if (mode === 'create') {
      if (!gameId) {
        setError(t('Please select a game.'));
        return;
      }
      if (password.trim().length < 6) {
        setError(t('Password must be at least 6 characters.'));
        return;
      }
      if (!backupCodes.trim()) {
        setError(t('Backup codes are required.'));
        return;
      }
    } else if (password.trim().length > 0 && password.trim().length < 6) {
      setError(t('New password must be at least 6 characters.'));
      return;
    }

    setIsSubmitting(true);
    try {
      if (mode === 'create') {
        await onCreate({
          gameId,
          email: trimmedEmail,
          password: password.trim(),
          backup_codes: backupCodes.trim(),
        });
      } else if (initialAccount) {
        await onUpdate(initialAccount.id, {
          email: trimmedEmail,
          password: password.trim() || undefined,
          backup_codes: backupCodes.trim() || undefined,
        });
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('Unable to save account.'));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="account-form-title"
    >
      <div className="w-full max-w-lg rounded-xl border border-[#262D3A] bg-[#11141A] p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="account-form-title" className="text-lg font-semibold text-slate-100">
              {mode === 'create' ? t('Add Gaming Account') : t('Edit Account Credentials')}
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              {mode === 'create'
                ? t('Credentials are stored in Supabase and only visible to admins.')
                : t(
                    'Updating {gameName} account · Leave password or backup codes blank to keep existing secrets.',
                    { gameName }
                  )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-[#1A202B] hover:text-slate-100"
            aria-label={t('Close modal')}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {/* Game Selector */}
          <div>
            <label htmlFor="account-game-select" className="block text-xs font-medium text-slate-300">
              {t('Game Sheet')}
            </label>
            {mode === 'create' ? (
              <select
                id="account-game-select"
                value={gameId}
                onChange={(e) => setGameId(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-[#262D3A] bg-[#0B0E13] px-3.5 py-2.5 text-sm text-slate-100 focus:border-emerald-500 focus:outline-none"
              >
                {[
                  { label: 'Games', items: groupGames(games).games },
                  { label: 'Packages', items: groupGames(games).packages },
                ]
                  .filter((s) => s.items.length > 0)
                  .map((section) => (
                    <optgroup key={section.label} label={t(section.label)}>
                      {section.items.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name}
                        </option>
                      ))}
                    </optgroup>
                  ))}
              </select>
            ) : (
              <div className="mt-1.5 rounded-lg border border-[#222834] bg-[#0B0E13] px-3.5 py-2.5 text-sm text-slate-300">
                {gameName} <span className="ms-2 text-xs text-slate-500">{t('(Slot assignments preserved)')}</span>
              </div>
            )}
          </div>

          {/* Account Email */}
          <div>
            <label htmlFor="account-email-input" className="block text-xs font-medium text-slate-300">
              {t('Account Email')}
            </label>
            <input
              id="account-email-input"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="account@example.com"
              className="mt-1.5 w-full rounded-lg border border-[#262D3A] bg-[#0B0E13] px-3.5 py-2.5 font-mono text-sm text-slate-100 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
              required
            />
          </div>

          {/* Password */}
          <div>
            <label htmlFor="account-password-input" className="block text-xs font-medium text-slate-300">
              {mode === 'create' ? t('Password') : t('New Password (optional)')}
            </label>
            <div className="relative mt-1.5">
              <input
                id="account-password-input"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={
                  mode === 'create'
                    ? t('Enter PSN password')
                    : t('Leave blank to preserve existing password')
                }
                autoComplete="new-password"
                className="w-full rounded-lg border border-[#262D3A] bg-[#0B0E13] py-2.5 ps-3.5 pe-10 font-mono text-sm text-slate-100 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                required={mode === 'create'}
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute end-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-200"
                aria-label={showPassword ? t('Hide password input') : t('Show password input')}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {/* Backup Codes */}
          <div>
            <label htmlFor="account-backup-input" className="block text-xs font-medium text-slate-300">
              {mode === 'create' ? t('Backup Codes') : t('New Backup Codes (optional)')}
            </label>
            <textarea
              id="account-backup-input"
              rows={3}
              value={backupCodes}
              onChange={(e) => setBackupCodes(e.target.value)}
              placeholder={
                mode === 'create'
                  ? t('e.g. CODE-1001; CODE-1002; CODE-1003')
                  : t('Leave blank to preserve existing backup codes')
              }
              className="mt-1.5 w-full rounded-lg border border-[#262D3A] bg-[#0B0E13] px-3.5 py-2.5 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
              required={mode === 'create'}
            />
          </div>

          <div className="flex items-center gap-2 rounded-lg border border-[#222834] bg-[#0B0E13] px-3 py-2 text-xs text-slate-400">
            <Lock className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
            <span>{t('Plaintext credentials are never sent directly to database tables.')}</span>
          </div>

          {error ? (
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
              {error}
            </div>
          ) : null}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="rounded-lg border border-[#262D3A] px-4 py-2 text-sm font-medium text-slate-300 transition-colors hover:bg-[#1A202B] whitespace-nowrap"
            >
              {t('Cancel')}
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-emerald-500 disabled:opacity-50 whitespace-nowrap"
            >
              {isSubmitting
                ? t('Encrypting & Saving...')
                : mode === 'create'
                ? t('Save Account')
                : t('Save Changes')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
