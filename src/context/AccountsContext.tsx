import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import { isSupabaseConfigured } from '../lib/supabase';
import { translateStored as tr } from '../i18n/language';
import {
  AssignSlotResult,
  DeleteAccountResult,
  UpdateAccountInput,
  createAccountRecord,
  deleteAccountRecord,
  deleteCustomersWithoutActiveSlots,
  executeSlotAssignment,
  fetchAssignmentHistory,
  fetchCustomersDirectory,
  findFirstAvailableAccountForSlot,
  unassignAccountSlot,
  updateAccountRecord,
  updateCustomerDetails,
} from '../services/accountService';
import { CsvImportProgress, runBulkCsvImportSupabase } from '../services/csvService';
import {
  createGame,
  fetchAccountsByGame,
  fetchGames,
  findGameByNormalizedName,
  mergeGames as mergeGamesRpc,
  renameGame as renameGameRpc,
  setGamePackage as setGamePackageRpc,
} from '../services/gameService';
import {
  AccountFormInput,
  AccountSlotType,
  AssignSlotInput,
  AssignmentHistoryRecord,
  CreateGameInput,
  CsvConflictPolicy,
  CsvImportSummary,
  CsvRowPreview,
  CustomerWithAssignments,
  Game,
  GamingAccountWithMeta,
  PlayStationPlatform,
} from '../types';

interface AccountsContextValue {
  games: Game[];
  activeGameId: string;
  activeGame: Game | null;
  accounts: GamingAccountWithMeta[];
  customers: CustomerWithAssignments[];
  history: AssignmentHistoryRecord[];
  searchQuery: string;
  isLoadingGames: boolean;
  isLoadingAccounts: boolean;
  isLoadingCustomers: boolean;
  isLoadingHistory: boolean;
  error: string | null;
  isSupabaseReady: boolean;
  setActiveGameId: (gameId: string) => void;
  setSearchQuery: (query: string) => void;
  addGame: (input: CreateGameInput) => Promise<Game>;
  createAccount: (input: AccountFormInput) => Promise<GamingAccountWithMeta>;
  updateAccount: (accountId: string, input: UpdateAccountInput) => Promise<void>;
  deleteAccount: (
    accountId: string,
    forceUnassign: boolean
  ) => Promise<DeleteAccountResult>;
  findFirstAvailableAccount: (
    gameId: string,
    platform: PlayStationPlatform,
    accountType: AccountSlotType
  ) => Promise<GamingAccountWithMeta | null>;
  assignAccountSlot: (
    input: AssignSlotInput,
    targetAccount: GamingAccountWithMeta
  ) => Promise<AssignSlotResult>;
  getAccountsForGame: (gameId: string) => Promise<GamingAccountWithMeta[]>;
  importCsvForGame: (params: {
    gameName: string;
    rows: CsvRowPreview[];
    conflictPolicy: CsvConflictPolicy;
    allowSlotOverwrite: boolean;
    isPackageFile?: boolean;
    onProgress?: (progress: CsvImportProgress) => void;
  }) => Promise<CsvImportSummary>;
  refreshActiveGameAccounts: () => Promise<void>;
  refreshCustomersAndHistory: (gamesOverride?: Game[]) => Promise<void>;
  deleteInactiveCustomers: () => Promise<number>;
  updateCustomer: (
    customerId: string,
    input: { name: string; phoneNumber: string }
  ) => Promise<void>;
  cancelSlotReservation: (
    accountId: string,
    platform: PlayStationPlatform,
    accountType: AccountSlotType
  ) => Promise<void>;
  renameGame: (gameId: string, newName: string) => Promise<Game>;
  mergeGames: (sourceId: string, targetId: string) => Promise<void>;
  setGamePackage: (gameId: string, isPackage: boolean) => Promise<void>;
}

const AccountsContext = createContext<AccountsContextValue | undefined>(undefined);

const supabaseConfigError = () =>
  tr(
    'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to connect to your database.'
  );

export function AccountsProvider({ children }: { children: React.ReactNode }) {
  const [games, setGames] = useState<Game[]>([]);
  const [activeGameId, setActiveGameIdState] = useState<string>('');
  const [accounts, setAccounts] = useState<GamingAccountWithMeta[]>([]);
  const [customers, setCustomers] = useState<CustomerWithAssignments[]>([]);
  const [history, setHistory] = useState<AssignmentHistoryRecord[]>([]);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isLoadingGames, setIsLoadingGames] = useState<boolean>(true);
  const [isLoadingAccounts, setIsLoadingAccounts] = useState<boolean>(false);
  const [isLoadingCustomers, setIsLoadingCustomers] = useState<boolean>(false);
  const [isLoadingHistory, setIsLoadingHistory] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(
    isSupabaseConfigured ? null : supabaseConfigError()
  );

  const refreshCustomersAndHistory = useCallback(
    async (gamesOverride?: Game[]) => {
      if (!isSupabaseConfigured) {
        setCustomers([]);
        setHistory([]);
        setError(supabaseConfigError());
        return;
      }

      const catalog = gamesOverride ?? games;
      setIsLoadingCustomers(true);
      setIsLoadingHistory(true);
      try {
        const [custList, historyList] = await Promise.all([
          fetchCustomersDirectory(catalog),
          fetchAssignmentHistory(catalog),
        ]);
        setCustomers(custList);
        setHistory(historyList);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : tr('Failed to load customers and audit history from Supabase.')
        );
      } finally {
        setIsLoadingCustomers(false);
        setIsLoadingHistory(false);
      }
    },
    [games]
  );

  const loadAccountsForGame = useCallback(async (gameId: string) => {
    if (!gameId || !isSupabaseConfigured) {
      setAccounts([]);
      return;
    }

    setIsLoadingAccounts(true);
    setError(null);
    try {
      const gameAccounts = await fetchAccountsByGame(gameId);
      setAccounts(gameAccounts);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : tr('Failed to load accounts for selected game from Supabase.')
      );
      setAccounts([]);
    } finally {
      setIsLoadingAccounts(false);
    }
  }, []);

  useEffect(() => {
    let isMounted = true;

    async function loadInitialGames() {
      if (!isSupabaseConfigured) {
        setGames([]);
        setAccounts([]);
        setCustomers([]);
        setHistory([]);
        setIsLoadingGames(false);
        setError(supabaseConfigError());
        return;
      }

      setIsLoadingGames(true);
      setError(null);
      try {
        const loadedGames = await fetchGames();
        if (!isMounted) return;
        setGames(loadedGames);
        if (loadedGames.length > 0) {
          setActiveGameIdState((prev) =>
            prev && loadedGames.some((g) => g.id === prev) ? prev : loadedGames[0].id
          );
        } else {
          setActiveGameIdState('');
          setAccounts([]);
        }
        await refreshCustomersAndHistory(loadedGames);
      } catch (err) {
        if (!isMounted) return;
        setError(
          err instanceof Error
            ? err.message
            : tr('Failed to load games catalog from Supabase.')
        );
      } finally {
        if (isMounted) setIsLoadingGames(false);
      }
    }

    loadInitialGames();
    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    if (activeGameId && isSupabaseConfigured) {
      loadAccountsForGame(activeGameId);
    } else if (!activeGameId) {
      setAccounts([]);
    }
  }, [activeGameId, loadAccountsForGame]);

  const setActiveGameId = useCallback((gameId: string) => {
    setActiveGameIdState(gameId);
  }, []);

  const addGame = useCallback(
    async (input: CreateGameInput): Promise<Game> => {
      const created = await createGame(input, games);
      const updatedGames = [...games, created];
      setGames(updatedGames);
      setActiveGameIdState(created.id);
      return created;
    },
    [games]
  );

  const createAccount = useCallback(
    async (input: AccountFormInput): Promise<GamingAccountWithMeta> => {
      const sameGameAccounts =
        input.gameId === activeGameId
          ? accounts
          : await fetchAccountsByGame(input.gameId);

      const created = await createAccountRecord(input, sameGameAccounts);

      if (input.gameId === activeGameId) {
        await loadAccountsForGame(activeGameId);
      } else {
        setActiveGameIdState(input.gameId);
      }
      await refreshCustomersAndHistory();

      return created;
    },
    [activeGameId, accounts, loadAccountsForGame, refreshCustomersAndHistory]
  );

  const updateAccount = useCallback(
    async (accountId: string, input: UpdateAccountInput): Promise<void> => {
      const target = accounts.find((a) => a.id === accountId);
      if (!target) {
        throw new Error(tr('Account not found.'));
      }

      await updateAccountRecord(accountId, input, accounts);
      await loadAccountsForGame(activeGameId);
      await refreshCustomersAndHistory();
    },
    [accounts, activeGameId, loadAccountsForGame, refreshCustomersAndHistory]
  );

  const deleteAccount = useCallback(
    async (
      accountId: string,
      forceUnassign: boolean
    ): Promise<DeleteAccountResult> => {
      const result = await deleteAccountRecord(accountId, forceUnassign);
      if (result.status !== 'SUCCESS') {
        return result;
      }

      await loadAccountsForGame(activeGameId);
      await refreshCustomersAndHistory();
      return result;
    },
    [activeGameId, loadAccountsForGame, refreshCustomersAndHistory]
  );

  const findFirstAvailableAccount = useCallback(
    async (
      gameId: string,
      platform: PlayStationPlatform,
      accountType: AccountSlotType
    ): Promise<GamingAccountWithMeta | null> => {
      const gameAccounts =
        gameId === activeGameId ? accounts : await fetchAccountsByGame(gameId);

      return findFirstAvailableAccountForSlot(
        gameId,
        platform,
        accountType,
        gameAccounts
      );
    },
    [activeGameId, accounts]
  );

  const assignAccountSlot = useCallback(
    async (
      input: AssignSlotInput,
      targetAccount: GamingAccountWithMeta
    ): Promise<AssignSlotResult> => {
      const result = await executeSlotAssignment(input, targetAccount);
      if (result.status !== 'SUCCESS') {
        return result;
      }

      if (input.gameId === activeGameId) {
        await loadAccountsForGame(activeGameId);
      }
      await refreshCustomersAndHistory();

      return result;
    },
    [activeGameId, loadAccountsForGame, refreshCustomersAndHistory]
  );

  const getAccountsForGame = useCallback(
    async (gameId: string): Promise<GamingAccountWithMeta[]> => {
      if (!gameId || !isSupabaseConfigured) return [];
      if (gameId === activeGameId) {
        return accounts;
      }
      return fetchAccountsByGame(gameId);
    },
    [activeGameId, accounts]
  );

  const importCsvForGame = useCallback(
    async (params: {
      gameName: string;
      rows: CsvRowPreview[];
      conflictPolicy: CsvConflictPolicy;
      allowSlotOverwrite: boolean;
      isPackageFile?: boolean;
      onProgress?: (progress: CsvImportProgress) => void;
    }): Promise<CsvImportSummary> => {
      const { gameName, rows, conflictPolicy, allowSlotOverwrite, isPackageFile, onProgress } = params;

      const latestGames = await fetchGames();
      const existingMatchedGame = findGameByNormalizedName(latestGames, gameName);

      const summary = await runBulkCsvImportSupabase({
        gameName,
        existingGame: existingMatchedGame,
        rows,
        conflictPolicy,
        allowSlotOverwrite,
        isPackageFile,
        onProgress,
      });

      const refreshedGames = await fetchGames();
      setGames(refreshedGames);
      setActiveGameIdState(summary.game.id);

      await Promise.all([
        loadAccountsForGame(summary.game.id),
        refreshCustomersAndHistory(refreshedGames),
      ]);

      return summary;
    },
    [loadAccountsForGame, refreshCustomersAndHistory]
  );

  const refreshActiveGameAccounts = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setError(supabaseConfigError());
      return;
    }
    const latestGames = await fetchGames();
    setGames(latestGames);
    if (activeGameId) {
      await loadAccountsForGame(activeGameId);
    }
    await refreshCustomersAndHistory(latestGames);
  }, [activeGameId, loadAccountsForGame, refreshCustomersAndHistory]);

  const deleteInactiveCustomers = useCallback(async (): Promise<number> => {
    const inactiveIds = customers
      .filter((c) => c.activeAssignmentsCount === 0)
      .map((c) => c.id);
    const deleted = await deleteCustomersWithoutActiveSlots(inactiveIds);
    await refreshCustomersAndHistory();
    return deleted;
  }, [customers, refreshCustomersAndHistory]);

  const updateCustomer = useCallback(
    async (
      customerId: string,
      input: { name: string; phoneNumber: string }
    ): Promise<void> => {
      await updateCustomerDetails(customerId, input);
      if (activeGameId) {
        await loadAccountsForGame(activeGameId);
      }
      await refreshCustomersAndHistory();
    },
    [activeGameId, loadAccountsForGame, refreshCustomersAndHistory]
  );

  const cancelSlotReservation = useCallback(
    async (
      accountId: string,
      platform: PlayStationPlatform,
      accountType: AccountSlotType
    ): Promise<void> => {
      await unassignAccountSlot(accountId, platform, accountType);
      if (activeGameId) {
        await loadAccountsForGame(activeGameId);
      }
      await refreshCustomersAndHistory();
    },
    [activeGameId, loadAccountsForGame, refreshCustomersAndHistory]
  );

  const renameGame = useCallback(
    async (gameId: string, newName: string): Promise<Game> => {
      const renamed = await renameGameRpc(gameId, newName);
      const refreshedGames = await fetchGames();
      setGames(refreshedGames);
      await refreshCustomersAndHistory(refreshedGames);
      return renamed;
    },
    [refreshCustomersAndHistory]
  );

  const mergeGames = useCallback(
    async (sourceId: string, targetId: string): Promise<void> => {
      await mergeGamesRpc(sourceId, targetId);
      const refreshedGames = await fetchGames();
      setGames(refreshedGames);
      const nextActiveId =
        activeGameId === sourceId ? targetId : activeGameId;
      if (nextActiveId) {
        setActiveGameIdState(nextActiveId);
        await loadAccountsForGame(nextActiveId);
      }
      await refreshCustomersAndHistory(refreshedGames);
    },
    [activeGameId, loadAccountsForGame, refreshCustomersAndHistory]
  );

  const setGamePackage = useCallback(
    async (gameId: string, isPackage: boolean): Promise<void> => {
      await setGamePackageRpc(gameId, isPackage);
      const refreshedGames = await fetchGames();
      setGames(refreshedGames);
      await refreshCustomersAndHistory(refreshedGames);
    },
    [refreshCustomersAndHistory]
  );

  const activeGame = games.find((g) => g.id === activeGameId) ?? null;

  return (
    <AccountsContext.Provider
      value={{
        games,
        activeGameId,
        activeGame,
        accounts,
        customers,
        history,
        searchQuery,
        isLoadingGames,
        isLoadingAccounts,
        isLoadingCustomers,
        isLoadingHistory,
        error,
        isSupabaseReady: isSupabaseConfigured,
        setActiveGameId,
        setSearchQuery,
        addGame,
        createAccount,
        updateAccount,
        deleteAccount,
        findFirstAvailableAccount,
        assignAccountSlot,
        getAccountsForGame,
        importCsvForGame,
        refreshActiveGameAccounts,
        refreshCustomersAndHistory,
        deleteInactiveCustomers,
        updateCustomer,
        cancelSlotReservation,
        renameGame,
        mergeGames,
        setGamePackage,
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
