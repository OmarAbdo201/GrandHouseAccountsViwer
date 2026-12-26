import React, { useState } from 'react';
import { X } from 'lucide-react';
import { usePreferences } from '../../context/PreferencesContext';
import { toGameSlug, validateGameName } from '../../utils/validators';

interface AddGameModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (name: string, isPackage: boolean) => Promise<void>;
}

export function AddGameModal({ isOpen, onClose, onSubmit }: AddGameModalProps) {
  const { t } = usePreferences();
  const [name, setName] = useState('');
  const [isPackageChoice, setIsPackageChoice] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!isOpen) return null;

  const slugPreview = toGameSlug(name);

  async function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    const validation = validateGameName(name);
    if (validation) {
      setError(validation);
      return;
    }
    setIsSubmitting(true);
    setError(null);
    try {
      await onSubmit(name.trim(), isPackageChoice ?? name.includes('+'));
      setName('');
      setIsPackageChoice(null);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('Unable to create game.'));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-game-title"
    >
      <div className="w-full max-w-md rounded-xl border border-[#262D3A] bg-[#11141A] p-6 shadow-2xl">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 id="add-game-title" className="text-lg font-semibold text-slate-100">
              {t('Add New Game Sheet')}
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              {t('Creates an isolated inventory sheet for a PlayStation title.')}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-[#1A202B] hover:text-slate-100"
            aria-label={t('Close dialog')}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleFormSubmit} className="mt-5 space-y-4">
          <div>
            <label htmlFor="game-name-input" className="block text-sm font-medium text-slate-200">
              {t('Game Title')}
            </label>
            <input
              id="game-name-input"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('e.g. Elden Ring, Spider-Man 2')}
              className="mt-1.5 w-full rounded-lg border border-[#262D3A] bg-[#0B0E13] px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
              autoFocus
            />
            <p className="mt-1.5 text-xs text-slate-500">
              {t('Slug identifier:')}{' '}
              <span className="font-mono text-slate-300">{slugPreview || t('auto-generated')}</span>
            </p>
          </div>

          <label className="flex items-center gap-2 text-sm text-slate-200">
            <input
              type="checkbox"
              checked={isPackageChoice ?? name.includes('+')}
              onChange={(e) => setIsPackageChoice(e.target.checked)}
              className="h-4 w-4 accent-emerald-500"
            />
            {t('This is a package (shown under Packages, not Games)')}
          </label>

          {error ? (
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
              {error}
            </div>
          ) : null}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#262D3A] px-4 py-2 text-sm font-medium text-slate-300 transition-colors hover:bg-[#1A202B] whitespace-nowrap"
            >
              {t('Cancel')}
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-emerald-500 disabled:opacity-50 whitespace-nowrap"
            >
              {isSubmitting ? t('Creating...') : t('Create Game Sheet')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
