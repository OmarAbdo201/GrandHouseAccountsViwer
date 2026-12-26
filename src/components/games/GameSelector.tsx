import React, { useState } from 'react';
import { Gamepad2, Plus } from 'lucide-react';
import { usePreferences } from '../../context/PreferencesContext';
import { Game } from '../../types';
import { AddGameModal } from './AddGameModal';
import { groupGames } from '../../utils/gameClassification';

interface GameSelectorProps {
  games: Game[];
  activeGameId: string;
  onSelectGame: (gameId: string) => void;
  onAddGame: (name: string, isPackage: boolean) => Promise<void>;
  isLoading?: boolean;
}

export function GameSelector({
  games,
  activeGameId,
  onSelectGame,
  onAddGame,
  isLoading = false,
}: GameSelectorProps) {
  const { t } = usePreferences();
  const [isAddOpen, setIsAddOpen] = useState(false);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#222834] bg-[#11141A] px-4 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="me-2 flex items-center gap-2 text-xs font-medium text-slate-400">
          <Gamepad2 className="h-4 w-4 text-slate-400" />
          <span className="whitespace-nowrap">{t('Game Sheet')}</span>
        </div>

        {isLoading ? (
          <div className="flex items-center gap-2">
            <div className="h-8 w-20 animate-pulse rounded-lg bg-[#1A202B]" />
            <div className="h-8 w-20 animate-pulse rounded-lg bg-[#1A202B]" />
            <div className="h-8 w-20 animate-pulse rounded-lg bg-[#1A202B]" />
          </div>
        ) : (
          <div className="flex flex-col gap-2" role="tablist" aria-label={t('Games')}>
            {[
              { label: 'Games', items: groupGames(games).games },
              { label: 'Packages', items: groupGames(games).packages },
            ]
              .filter((s) => s.items.length > 0)
              .map((section) => (
                <div key={section.label} className="flex flex-wrap items-center gap-1.5">
                  <span className="me-1 text-xs font-medium text-slate-500">
                    {t(section.label)}
                  </span>
                  {section.items.map((game) => {
                    const isActive = game.id === activeGameId;
                    return (
                      <button
                        key={game.id}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        onClick={() => onSelectGame(game.id)}
                        className={`rounded-lg px-3.5 py-1.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                          isActive
                            ? 'bg-emerald-600/15 text-emerald-300 border border-emerald-500/40'
                            : 'border border-transparent text-slate-400 hover:bg-[#1A202B] hover:text-slate-100'
                        }`}
                      >
                        {game.name}
                      </button>
                    );
                  })}
                </div>
              ))}
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={() => setIsAddOpen(true)}
        className="inline-flex items-center gap-1.5 rounded-lg border border-[#262D3A] bg-[#161A22] px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-[#343E50] hover:bg-[#1C222C] whitespace-nowrap shrink-0"
      >
        <Plus className="h-3.5 w-3.5" />
        <span>{t('Add Game')}</span>
      </button>

      <AddGameModal
        isOpen={isAddOpen}
        onClose={() => setIsAddOpen(false)}
        onSubmit={onAddGame}
      />
    </div>
  );
}
