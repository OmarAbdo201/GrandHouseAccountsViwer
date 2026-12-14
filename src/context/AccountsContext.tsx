import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { isSupabaseConfigured } from '../lib/supabase';
import { createGame, fetchAccountsByGame, fetchGames } from '../services/gameService';
import { CreateGameInput, Game, GamingAccountWithMeta } from '../types';

interface AccountsContextValue {
  games: Game[];
  activeGameId: string;
  activeGame: Game | null;
  accounts: GamingAccountWithMeta[];
  searchQuery: string;
  isLoadingGames: boolean;
  isLoadingAccounts: boolean;
  error: string | null;
  isSupabaseReady: boolean;
  setActiveGameId: (gameId: string) => void;
  setSearchQuery: (query: string) => void;
  addGame: (input: CreateGameInput) => Promise<Game>;
  refreshActiveGameAccounts: () => Promise<void>;
}

const AccountsContext = createContext<AccountsContextValue | undefined>(undefined);

export function AccountsProvider({ children }: { children: React.ReactNode }) {
  const [games, setGames] = useState<Game[]>([]);
  const [activeGameId, setActiveGameIdState] = useState<string>('');
  const [accounts, setAccounts] = useState<GamingAccountWithMeta[]>([]);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isLoadingGames, setIsLoadingGames] = useState<boolean>(true);
  const [isLoadingAccounts, setIsLoadingAccounts] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;

    async function loadInitialGames() {
      setIsLoadingGames(true);
      setError(null);
      try {
        const loadedGames = await fetchGames();
        if (!isMounted) return;
        setGames(loadedGames);
        if (loadedGames.length > 0) {
          setActiveGameIdState((prev) => prev || loadedGames[0].id);
        }
      } catch (err) {
        if (!isMounted) return;
        setError(err instanceof Error ? err.message : 'Failed to load games catalog.');
      } finally {
        if (isMounted) setIsLoadingGames(false);
      }
    }

    loadInitialGames();
    return () => {
      isMounted = false;
    };
  }, []);

  const loadAccountsForGame = useCallback(async (gameId: string) => {
    if (!gameId) {
      setAccounts([]);
      return;
    }
    setIsLoadingAccounts(true);
    setError(null);
    try {
      const gameAccounts = await fetchAccountsByGame(gameId);
      setAccounts(gameAccounts);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load accounts for selected game.');
      setAccounts([]);
    } finally {
      setIsLoadingAccounts(false);
    }
  }, []);

  useEffect(() => {
    if (activeGameId) {
      loadAccountsForGame(activeGameId);
    }
  }, [activeGameId, loadAccountsForGame]);

  const setActiveGameId = useCallback((gameId: string) => {
    setActiveGameIdState(gameId);
  }, []);

  const addGame = useCallback(
    async (input: CreateGameInput): Promise<Game> => {
      const created = await createGame(input, games);
      setGames((prev) => [...prev, created]);
      setActiveGameIdState(created.id);
      return created;
    },
    [games]
  );

  const refreshActiveGameAccounts = useCallback(async () => {
    if (activeGameId) {
      await loadAccountsForGame(activeGameId);
    }
  }, [activeGameId, loadAccountsForGame]);

  const activeGame = games.find((g) => g.id === activeGameId) ?? null;

  return (
    <AccountsContext.Provider
      value={{
        games,
        activeGameId,
        activeGame,
        accounts,
        searchQuery,
        isLoadingGames,
        isLoadingAccounts,
        error,
        isSupabaseReady: isSupabaseConfigured,
        setActiveGameId,
        setSearchQuery,
        addGame,
        refreshActiveGameAccounts,
      }}
    >
      {children}
    </AccountsContext.Provider>
  );
}

export function useAccountsContext(): AccountsContextValue {
  const ctx = useContext(AccountsContext);
  if (!ctx) {
    throw new Error('useAccountsContext must be used inside AccountsProvider.');
  }
  return ctx;
}
