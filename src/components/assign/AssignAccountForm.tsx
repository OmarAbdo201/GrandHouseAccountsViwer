import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  RefreshCw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { useAccountsContext } from '../../context/AccountsContext';
import { useToast } from '../../context/ToastContext';
import { decryptAccountCredentials } from '../../services/credentialService';
import {
  AccountSlotType,
  GamingAccountWithMeta,
  PlayStationPlatform,
} from '../../types';
import { copyToClipboard } from '../../utils/clipboard';
import { cleanCustomerDisplayName } from '../../utils/slotMapper';
import { validateCustomerName } from '../../utils/validators';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { MaskedField } from '../common/MaskedField';
import { SlotMatrixPicker } from './SlotMatrixPicker';

interface AssignAccountFormProps {
  initialGameId?: string;
  initialPlatform?: PlayStationPlatform;
  initialAccountType?: AccountSlotType;
}

interface AssignmentReceipt {
  customerName: string;
  gameName: string;
  accountEmail: string;
  platform: PlayStationPlatform;
  accountType: AccountSlotType;
  assignedAt: string;
}

export function AssignAccountForm({
  initialGameId,
  initialPlatform,
  initialAccountType,
}: AssignAccountFormProps) {
  const {
    games,
    activeGameId,
    customers,
    findFirstAvailableAccount,
    assignAccountSlot,
    setActiveGameId,
  } = useAccountsContext();
  const { showToast } = useToast();

  const [customerName, setCustomerName] = useState('');
  const [gameId, setGameId] = useState(initialGameId || activeGameId || '');
  const [platform, setPlatform] = useState<PlayStationPlatform>(
    initialPlatform ?? PlayStationPlatform.PS5
  );
  const [accountType, setAccountType] = useState<AccountSlotType>(
    initialAccountType ?? AccountSlotType.PRIMARY
  );

  const [isSearching, setIsSearching] = useState(false);
  const [matchedAccount, setMatchedAccount] = useState<GamingAccountWithMeta | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [conflictMessage, setConflictMessage] = useState<string | null>(null);
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [isAssigning, setIsAssigning] = useState(false);
  const [receipt, setReceipt] = useState<AssignmentReceipt | null>(null);
  const [receiptCopied, setReceiptCopied] = useState(false);

  useEffect(() => {
    if (!gameId && (initialGameId || activeGameId || games[0]?.id)) {
      setGameId(initialGameId || activeGameId || games[0]?.id || '');
    }
  }, [gameId, initialGameId, activeGameId, games]);

  const selectedGame = games.find((g) => g.id === gameId) ?? null;

  function resetSearchResult() {
    setMatchedAccount(null);
    setSearchError(null);
    setConflictMessage(null);
  }

  async function handleFindAccount(e: React.FormEvent) {
    e.preventDefault();
    setSearchError(null);
    setConflictMessage(null);
    setReceipt(null);

    const customerError = validateCustomerName(customerName);
    if (customerError) {
      setSearchError(customerError);
      return;
    }

    if (!gameId) {
      setSearchError('Please select a game.');
      return;
    }

    setIsSearching(true);
    try {
      const candidate = await findFirstAvailableAccount(gameId, platform, accountType);
      if (!candidate) {
        setMatchedAccount(null);
        setSearchError(
          `No accounts in ${selectedGame?.name ?? 'this game'} currently have an open ${platform} ${accountType} slot.`
        );
        return;
      }
      setMatchedAccount(candidate);
    } catch (err) {
      setSearchError(
        err instanceof Error ? err.message : 'Unable to search available accounts.'
      );
    } finally {
      setIsSearching(false);
    }
  }

  async function handleConfirmAssignment() {
    if (!matchedAccount || !selectedGame) return;

    setIsAssigning(true);
    setConflictMessage(null);
    try {
      const result = await assignAccountSlot(
        {
          gameId,
          accountId: matchedAccount.id,
          customerName: cleanCustomerDisplayName(customerName),
          platform,
          accountType,
          confirmOverwrite: false,
        },
        matchedAccount
      );

      if (result.status === 'CONFLICT') {
        setIsConfirmOpen(false);
        setMatchedAccount(null);
        const msg = `Slot conflict: ${matchedAccount.email} (${platform} ${accountType}) was just claimed by ${result.previousCustomerName}. Please search again for the next available account.`;
        setConflictMessage(msg);
        showToast({
          variant: 'warning',
          title: 'Slot already claimed',
          description: `Claimed by ${result.previousCustomerName}. Search again to pick the next match.`,
        });
        return;
      }

      setIsConfirmOpen(false);
      setActiveGameId(gameId);
      setReceipt({
        customerName: result.customerName,
        gameName: selectedGame.name,
        accountEmail: result.accountEmail,
        platform,
        accountType,
        assignedAt: result.assignedAt,
      });
      setMatchedAccount(null);
      showToast({
        variant: 'success',
        title: 'Slot assigned',
        description: `${result.customerName} assigned to ${result.accountEmail} (${platform} ${accountType}).`,
      });
    } catch (err) {
      setIsConfirmOpen(false);
      setSearchError(err instanceof Error ? err.message : 'Assignment failed.');
    } finally {
      setIsAssigning(false);
    }
  }

  async function handleCopyReceipt() {
    if (!receipt) return;
    const text = [
      `Customer: ${receipt.customerName}`,
      `Game: ${receipt.gameName}`,
      `Account Email: ${receipt.accountEmail}`,
      `Platform: ${receipt.platform}`,
      `Account Type: ${receipt.accountType}`,
      `Assigned Date: ${new Date(receipt.assignedAt).toLocaleString()}`,
    ].join('\n');

    const ok = await copyToClipboard(text);
    if (ok) {
      setReceiptCopied(true);
      showToast({
        variant: 'success',
        title: 'Assignment receipt copied',
        description: 'Order summary copied without credentials.',
      });
      window.setTimeout(() => setReceiptCopied(false), 1800);
    }
  }

  function handleStartNewOrder() {
    setCustomerName('');
    setReceipt(null);
    resetSearchResult();
  }

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Left: Quick Assignment Request Form */}
      <form
        onSubmit={handleFindAccount}
        className="space-y-5 rounded-xl border border-[#222834] bg-[#11141A] p-6 lg:col-span-6"
      >
        <div>
          <h3 className="font-display text-base font-semibold text-slate-100">
            Customer Request
          </h3>
          <p className="mt-1 text-xs text-slate-400">
            Selects the first account ordered deterministically (<span className="font-mono">created_at ASC</span>) whose requested slot is open.
          </p>
        </div>

        {/* Customer Name */}
        <div>
          <label htmlFor="quick-customer-name" className="block text-xs font-medium text-slate-300">
            Customer Name
          </label>
          <input
            id="quick-customer-name"
            type="text"
            list="existing-customers-list"
            value={customerName}
            onChange={(e) => {
              setCustomerName(e.target.value);
              if (receipt) setReceipt(null);
            }}
            placeholder="Enter customer full name (e.g. Ahmed)"
            className="mt-1.5 w-full rounded-lg border border-[#262D3A] bg-[#0B0E13] px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
            required
          />
          <datalist id="existing-customers-list">
            {customers.map((c) => (
              <option key={c.id} value={c.name} />
            ))}
          </datalist>
        </div>

        {/* Game Selector */}
        <div>
          <label htmlFor="quick-game-select" className="block text-xs font-medium text-slate-300">
            Game
          </label>
          <select
            id="quick-game-select"
            value={gameId}
            onChange={(e) => {
              setGameId(e.target.value);
              resetSearchResult();
              setReceipt(null);
            }}
            className="mt-1.5 w-full rounded-lg border border-[#262D3A] bg-[#0B0E13] px-3.5 py-2.5 text-sm text-slate-100 focus:border-emerald-500 focus:outline-none"
          >
            {games.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </div>

        {/* Platform & Account Type Matrix */}
        <SlotMatrixPicker
          platform={platform}
          accountType={accountType}
          onChangePlatform={(nextPlatform) => {
            setPlatform(nextPlatform);
            resetSearchResult();
            setReceipt(null);
          }}
          onChangeAccountType={(nextType) => {
            setAccountType(nextType);
            resetSearchResult();
            setReceipt(null);
          }}
        />

        {searchError ? (
          <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300">
            {searchError}
          </div>
        ) : null}

        {conflictMessage ? (
          <div className="flex items-start gap-2.5 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3.5 py-3 text-xs text-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <span>{conflictMessage}</span>
          </div>
        ) : null}

        <button
          type="submit"
          disabled={isSearching}
          className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-emerald-500 disabled:opacity-50"
        >
          <Search className="h-4 w-4" />
          <span>{isSearching ? 'Searching Inventory...' : 'Find Available Account'}</span>
        </button>
      </form>

      {/* Right: Account Preview OR Post-Assignment Receipt */}
      <div className="lg:col-span-6">
        {receipt ? (
          <div className="rounded-xl border border-emerald-500/35 bg-[#11141A] p-6 space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-400">
                  <CheckCircle2 className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="font-display text-base font-semibold text-slate-100">
                    Assignment Receipt
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-400">
                    Slot locked, assigned atomically, and recorded in audit history.
                  </p>
                </div>
              </div>
            </div>

            <div className="divide-y divide-[#1E2430] rounded-lg border border-[#222834] bg-[#0B0E13] px-4 text-xs">
              <div className="flex items-center justify-between py-2.5">
                <span className="text-slate-400">Customer Name</span>
                <span className="font-medium text-slate-100">{receipt.customerName}</span>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <span className="text-slate-400">Game</span>
                <span className="font-medium text-slate-100">{receipt.gameName}</span>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <span className="text-slate-400">Account Email</span>
                <span className="font-mono text-emerald-300">{receipt.accountEmail}</span>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <span className="text-slate-400">Platform</span>
                <span className="font-medium text-slate-100">{receipt.platform}</span>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <span className="text-slate-400">Account Type</span>
                <span className="font-medium capitalize text-slate-100">{receipt.accountType}</span>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <span className="text-slate-400">Assignment Date</span>
                <span className="font-mono tabular-nums text-slate-300">
                  {new Date(receipt.assignedAt).toLocaleString()}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <button
                type="button"
                onClick={handleCopyReceipt}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#262D3A] bg-[#161A22] px-4 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-[#1E2430] whitespace-nowrap"
              >
                {receiptCopied ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>{receiptCopied ? 'Receipt Copied' : 'Copy Receipt'}</span>
              </button>

              <button
                type="button"
                onClick={handleStartNewOrder}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-emerald-500 whitespace-nowrap"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Assign Another Customer</span>
              </button>
            </div>
          </div>
        ) : matchedAccount ? (
          <div className="rounded-xl border border-[#222834] bg-[#11141A] p-6 space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-100">
                  Matched Account Preview
                </h3>
                <p className="mt-1 text-xs text-slate-400">
                  First available match in <span className="text-slate-200">{selectedGame?.name}</span> · Credentials stay masked until explicitly revealed.
                </p>
              </div>
              <span className="font-mono text-xs tabular-nums text-emerald-400">
                {matchedAccount.availableSlotsCount}/6 slots open
              </span>
            </div>

            <div className="divide-y divide-[#1E2430] rounded-lg border border-[#222834] bg-[#0B0E13] px-4 text-xs">
              <div className="flex items-center justify-between py-2.5">
                <span className="text-slate-400">Customer Name</span>
                <span className="font-medium text-slate-100">
                  {cleanCustomerDisplayName(customerName)}
                </span>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <span className="text-slate-400">Game</span>
                <span className="font-medium text-slate-100">{selectedGame?.name}</span>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <span className="text-slate-400">Account Email</span>
                <span className="font-mono text-slate-100">{matchedAccount.email}</span>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <span className="text-slate-400">Target Slot</span>
                <span className="font-medium capitalize text-emerald-300">
                  {platform} · {accountType}
                </span>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <span className="text-slate-400">Availability</span>
                <span className="capitalize text-slate-200">
                  {matchedAccount.availabilityStatus} ({matchedAccount.occupiedSlotsCount}/6 occupied)
                </span>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <span className="text-slate-400">Account ID</span>
                <span className="font-mono text-slate-400">{matchedAccount.id}</span>
              </div>
            </div>

            <div className="space-y-3">
              <MaskedField
                label="Password"
                resetKey={matchedAccount.id}
                onFetchSecret={async () => {
                  const creds = await decryptAccountCredentials(matchedAccount.id);
                  return creds.password;
                }}
              />
              <MaskedField
                label="Backup Codes"
                resetKey={matchedAccount.id}
                isBackupCodes
                onFetchSecret={async () => {
                  const creds = await decryptAccountCredentials(matchedAccount.id);
                  return creds.backup_codes;
                }}
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={resetSearchResult}
                className="rounded-lg border border-[#262D3A] px-4 py-2 text-sm font-medium text-slate-300 transition-colors hover:bg-[#1A202B] whitespace-nowrap"
              >
                Clear
              </button>
              <button
                type="button"
                onClick={() => setIsConfirmOpen(true)}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-emerald-500 whitespace-nowrap"
              >
                <ShieldCheck className="h-4 w-4" />
                <span>Confirm & Assign Slot</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="flex h-full min-h-[320px] flex-col items-center justify-center rounded-xl border border-dashed border-[#262D3A] bg-[#11141A]/60 p-8 text-center">
            <Search className="h-6 w-6 text-slate-500" />
            <h3 className="mt-3 text-sm font-semibold text-slate-200">
              No Account Selected Yet
            </h3>
            <p className="mt-1 max-w-sm text-xs text-slate-400">
              Enter the customer name, select the game, platform, and slot type, then click{' '}
              <span className="text-slate-200">Find Available Account</span> to preview the first open match.
            </p>
          </div>
        )}
      </div>

      <ConfirmDialog
        isOpen={isConfirmOpen}
        title="Confirm Slot Assignment"
        description={`Assign ${cleanCustomerDisplayName(customerName)} to ${matchedAccount?.email ?? ''} (${platform} ${accountType})?`}
        confirmLabel="Assign Slot"
        isSubmitting={isAssigning}
        onConfirm={handleConfirmAssignment}
        onCancel={() => setIsConfirmOpen(false)}
      >
        <div className="rounded-lg border border-[#222834] bg-[#0B0E13] px-3.5 py-2.5 text-xs text-slate-300">
          Executed atomically via <span className="font-mono text-emerald-300">assign_account_slot</span>. Concurrent claims on the same slot are automatically rejected.
        </div>
      </ConfirmDialog>
    </div>
  );
}
