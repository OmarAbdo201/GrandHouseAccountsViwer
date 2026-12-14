import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { DEMO_ACCOUNTS } from '../config/games.config';
import { ACCOUNT_SLOTS } from '../config/slots.config';
import { isSupabaseConfigured } from '../lib/supabase';
import {
  AssignSlotResult,
  DeleteAccountResult,
  UpdateAccountInput,
  executeSlotAssignment,
  createAccountRecord,
  deleteAccountRecord,
  deriveCustomersFromAccounts,
  fetchAssignmentHistory,
  fetchCustomersDirectory,
  findFirstAvailableAccountForSlot,
  updateAccountRecord,
} from '../services/accountService';
import {
  CsvImportProgress,
  runBulkCsvImportOffline,
  runBulkCsvImportSupabase,
} from '../services/csvService';
import { createGame, fetchAccountsByGame, fetchGames } from '../services/gameService';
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
import {
  cleanCustomerDisplayName,
  computeAccountMeta,
  getSlotKey,
} from '../utils/slotMapper';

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
    gameId: string;
    rows: CsvRowPreview[];
    conflictPolicy: CsvConflictPolicy;
    allowSlotOverwrite: boolean;
    onProgress?: (progress: CsvImportProgress) => void;
  }) => Promise<CsvImportSummary>;
  refreshActiveGameAccounts: () => Promise<void>;
  refreshCustomersAndHistory: () => Promise<void>;
}

const AccountsContext = createContext<AccountsContextValue | undefined>(undefined);

function buildInitialOfflineAccounts(): GamingAccountWithMeta[] {
  return DEMO_ACCOUNTS.map(computeAccountMeta);
}

export function AccountsProvider({ children }: { children: React.ReactNode }) {
  const [games, setGames] = useState<Game[]>([]);
  const [activeGameId, setActiveGameIdState] = useState<string>('');
  const [supabaseAccounts, setSupabaseAccounts] = useState<GamingAccountWithMeta[]>([]);
  const [offlineInventory, setOfflineInventory] = useState<GamingAccountWithMeta[]>(
    buildInitialOfflineAccounts
  );
  const [supabaseCustomers, setSupabaseCustomers] = useState<CustomerWithAssignments[]>([]);
  const [history, setHistory] = useState<AssignmentHistoryRecord[]>([]);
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

  const refreshCustomersAndHistory = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    try {
      const [custList, historyList] = await Promise.all([
        fetchCustomersDirectory(games, []),
        fetchAssignmentHistory(games),
      ]);
      setSupabaseCustomers(custList);
      setHistory(historyList);
    } catch {
      // Non-blocking refresh if RLS/auth is not yet active
    }
  }, [games]);

  const loadAccountsForGame = useCallback(async (gameId: string) => {
    if (!gameId) {
      setSupabaseAccounts([]);
      return;
    }
    if (!isSupabaseConfigured) return;

    setIsLoadingAccounts(true);
    setError(null);
    try {
      const gameAccounts = await fetchAccountsByGame(gameId);
      setSupabaseAccounts(gameAccounts);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to load accounts for selected game.'
      );
      setSupabaseAccounts([]);
    } finally {
      setIsLoadingAccounts(false);
    }
  }, []);

  useEffect(() => {
    if (activeGameId && isSupabaseConfigured) {
      loadAccountsForGame(activeGameId);
    }
  }, [activeGameId, loadAccountsForGame]);

  useEffect(() => {
    if (games.length > 0 && isSupabaseConfigured) {
      refreshCustomersAndHistory();
    }
  }, [games, refreshCustomersAndHistory]);

  const accounts = useMemo(() => {
    if (isSupabaseConfigured) return supabaseAccounts;
    return offlineInventory
      .filter((a) => a.gameId === activeGameId)
      .sort((a, b) => {
        const byCreated = a.createdAt.localeCompare(b.createdAt);
        if (byCreated !== 0) return byCreated;
        return a.id.localeCompare(b.id);
      });
  }, [supabaseAccounts, offlineInventory, activeGameId]);

  const customers = useMemo(() => {
    if (isSupabaseConfigured) return supabaseCustomers;
    return deriveCustomersFromAccounts(games, offlineInventory);
  }, [supabaseCustomers, games, offlineInventory]);

  const appendOfflineHistory = useCallback(
    (entry: Omit<AssignmentHistoryRecord, 'id' | 'createdAt' | 'gameName'>) => {
      const gameName = games.find((g) => g.id === entry.gameId)?.name ?? 'Unknown Game';
      const newEntry: AssignmentHistoryRecord = {
        ...entry,
        id: `hist-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        gameName,
        createdAt: new Date().toISOString(),
      };
      setHistory((prev) => [newEntry, ...prev]);
    },
    [games]
  );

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

  const createAccount = useCallback(
    async (input: AccountFormInput): Promise<GamingAccountWithMeta> => {
      const sameGameAccounts = isSupabaseConfigured
        ? input.gameId === activeGameId
          ? supabaseAccounts
          : await fetchAccountsByGame(input.gameId)
        : offlineInventory.filter((a) => a.gameId === input.gameId);

      const created = await createAccountRecord(input, sameGameAccounts);

      if (!isSupabaseConfigured) {
        setOfflineInventory((prev) => [...prev, created]);
        appendOfflineHistory({
          accountId: created.id,
          accountEmail: created.email,
          gameId: created.gameId,
          customerId: null,
          customerName: null,
          previousCustomerId: null,
          previousCustomerName: null,
          platform: null,
          accountType: null,
          action: 'ACCOUNT_CREATED',
        });
      } else {
        if (input.gameId === activeGameId) {
          await loadAccountsForGame(activeGameId);
        } else {
          setActiveGameIdState(input.gameId);
        }
        await refreshCustomersAndHistory();
      }

      return created;
    },
    [
      activeGameId,
      supabaseAccounts,
      offlineInventory,
      appendOfflineHistory,
      loadAccountsForGame,
      refreshCustomersAndHistory,
    ]
  );

  const updateAccount = useCallback(
    async (accountId: string, input: UpdateAccountInput): Promise<void> => {
      const target = isSupabaseConfigured
        ? supabaseAccounts.find((a) => a.id === accountId)
        : offlineInventory.find((a) => a.id === accountId);

      if (!target) {
        throw new Error('Account not found.');
      }

      const sameGameAccounts = isSupabaseConfigured
        ? supabaseAccounts
        : offlineInventory.filter((a) => a.gameId === target.gameId);

      const updated = await updateAccountRecord(accountId, input, sameGameAccounts);

      if (!isSupabaseConfigured) {
        setOfflineInventory((prev) =>
          prev.map((acc) =>
            acc.id === accountId
              ? computeAccountMeta({
                  ...acc,
                  email: updated.email,
                  updatedAt: updated.updatedAt,
                })
              : acc
          )
        );
        appendOfflineHistory({
          accountId,
          accountEmail: updated.email,
          gameId: target.gameId,
          customerId: null,
          customerName: null,
          previousCustomerId: null,
          previousCustomerName: null,
          platform: null,
          accountType: null,
          action: 'CREDENTIALS_UPDATED',
        });
      } else {
        await loadAccountsForGame(activeGameId);
        await refreshCustomersAndHistory();
      }
    },
    [
      supabaseAccounts,
      offlineInventory,
      activeGameId,
      appendOfflineHistory,
      loadAccountsForGame,
      refreshCustomersAndHistory,
    ]
  );

  const deleteAccount = useCallback(
    async (accountId: string, forceUnassign: boolean): Promise<DeleteAccountResult> => {
      const target = isSupabaseConfigured
        ? supabaseAccounts.find((a) => a.id === accountId)
        : offlineInventory.find((a) => a.id === accountId);

      if (!target) {
        throw new Error('Account not found.');
      }

      const result = await deleteAccountRecord(accountId, forceUnassign, target);
      if (result.status !== 'SUCCESS') {
        return result;
      }

      if (!isSupabaseConfigured) {
        for (const slot of ACCOUNT_SLOTS) {
          const occupant = target[slot.key].trim();
          if (occupant) {
            appendOfflineHistory({
              accountId: target.id,
              accountEmail: target.email,
              gameId: target.gameId,
              customerId: null,
              customerName: null,
              previousCustomerId: null,
              previousCustomerName: occupant,
              platform: slot.platform,
              accountType: slot.accountType,
              action: 'UNASSIGNED',
            });
          }
        }
        appendOfflineHistory({
          accountId: '',
          accountEmail: target.email,
          gameId: target.gameId,
          customerId: null,
          customerName: null,
          previousCustomerId: null,
          previousCustomerName: null,
          platform: null,
          accountType: null,
          action: 'ACCOUNT_DELETED',
        });
        setOfflineInventory((prev) => prev.filter((a) => a.id !== accountId));
      } else {
        await loadAccountsForGame(activeGameId);
        await refreshCustomersAndHistory();
      }

      return result;
    },
    [
      supabaseAccounts,
      offlineInventory,
      activeGameId,
      appendOfflineHistory,
      loadAccountsForGame,
      refreshCustomersAndHistory,
    ]
  );

  const findFirstAvailableAccount = useCallback(
    async (
      gameId: string,
      platform: PlayStationPlatform,
      accountType: AccountSlotType
    ): Promise<GamingAccountWithMeta | null> => {
      const gameAccounts = isSupabaseConfigured
        ? gameId === activeGameId
          ? supabaseAccounts
          : await fetchAccountsByGame(gameId)
        : offlineInventory.filter((a) => a.gameId === gameId);

      return findFirstAvailableAccountForSlot(gameId, platform, accountType, gameAccounts);
    },
    [activeGameId, supabaseAccounts, offlineInventory]
  );

  const assignAccountSlot = useCallback(
    async (
      input: AssignSlotInput,
      targetAccount: GamingAccountWithMeta
    ): Promise<AssignSlotResult> => {
      const latestAccount = isSupabaseConfigured
        ? targetAccount
        : offlineInventory.find((a) => a.id === input.accountId) ?? targetAccount;

      const result = await executeSlotAssignment(input, latestAccount);
      if (result.status !== 'SUCCESS') {
        return result;
      }

      if (!isSupabaseConfigured) {
        const slotKey = getSlotKey(input.platform, input.accountType);
        const cleanName = cleanCustomerDisplayName(input.customerName);
        const previousCustomer = latestAccount[slotKey].trim() || null;

        setOfflineInventory((prev) =>
          prev.map((acc) =>
            acc.id === input.accountId
              ? computeAccountMeta({
                  ...acc,
                  [slotKey]: cleanName,
                  updatedAt: result.assignedAt,
                })
              : acc
          )
        );

        appendOfflineHistory({
          accountId: latestAccount.id,
          accountEmail: latestAccount.email,
          gameId: latestAccount.gameId,
          customerId: null,
          customerName: cleanName,
          previousCustomerId: null,
          previousCustomerName: previousCustomer,
          platform: input.platform,
          accountType: input.accountType,
          action: previousCustomer ? 'REASSIGNED' : 'ASSIGNED',
        });
      } else {
        if (input.gameId === activeGameId) {
          await loadAccountsForGame(activeGameId);
        }
        await refreshCustomersAndHistory();
      }

      return result;
    },
    [
      offlineInventory,
      activeGameId,
      appendOfflineHistory,
      loadAccountsForGame,
      refreshCustomersAndHistory,
    ]
  );

  const getAccountsForGame = useCallback(
    async (gameId: string): Promise<GamingAccountWithMeta[]> => {
      if (!gameId) return [];
      if (!isSupabaseConfigured) {
        return offlineInventory.filter((a) => a.gameId === gameId);
      }
      if (gameId === activeGameId) {
        return supabaseAccounts;
      }
      return fetchAccountsByGame(gameId);
    },
    [offlineInventory, activeGameId, supabaseAccounts]
  );

  const importCsvForGame = useCallback(
    async (params: {
      gameId: string;
      rows: CsvRowPreview[];
      conflictPolicy: CsvConflictPolicy;
      allowSlotOverwrite: boolean;
      onProgress?: (progress: CsvImportProgress) => void;
    }): Promise<CsvImportSummary> => {
      const { gameId, rows, conflictPolicy, allowSlotOverwrite, onProgress } = params;

      if (!isSupabaseConfigured) {
        const existingGameAccounts = offlineInventory.filter((a) => a.gameId === gameId);
        const output = await runBulkCsvImportOffline({
          gameId,
          rows,
          existingGameAccounts,
          conflictPolicy,
          allowSlotOverwrite,
          onProgress,
        });

        setOfflineInventory((prev) => [
          ...prev.filter((a) => a.gameId !== gameId),
          ...output.nextGameAccounts,
        ]);

        for (const entry of output.historyEntries) {
          appendOfflineHistory(entry);
        }

        return output.summary;
      }

      const summary = await runBulkCsvImportSupabase({
        gameId,
        rows,
        conflictPolicy,
        allowSlotOverwrite,
        onProgress,
      });

      if (gameId === activeGameId) {
        await loadAccountsForGame(activeGameId);
      }
      await refreshCustomersAndHistory();

      return summary;
    },
    [
      offlineInventory,
      activeGameId,
      appendOfflineHistory,
      loadAccountsForGame,
      refreshCustomersAndHistory,
    ]
  );

  const refreshActiveGameAccounts = useCallback(async () => {
    if (activeGameId && isSupabaseConfigured) {
      await loadAccountsForGame(activeGameId);
      await refreshCustomersAndHistory();
    }
  }, [activeGameId, loadAccountsForGame, refreshCustomersAndHistory]);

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
