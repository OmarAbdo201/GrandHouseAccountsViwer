import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Phone,
  RefreshCw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { useAccountsContext } from '../../context/AccountsContext';
import { useToast } from '../../context/ToastContext';
import { decryptAccountCredentialField } from '../../services/credentialService';
import {
  AccountSlotType,
  GamingAccountWithMeta,
  PlayStationPlatform,
} from '../../types';
import { copyToClipboard } from '../../utils/clipboard';
import {
  cleanCustomerDisplayName,
  normalizeCustomerName,
} from '../../utils/slotMapper';
import {
  normalizeEgyptianPhoneNumber,
  validateCustomerName,
  validateEgyptianPhoneNumber,
} from '../../utils/validators';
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
  customerPhone: string | null;
  phoneUpdated?: boolean;
  gameName: string;
  accountEmail: string;
  platform: PlayStationPlatform;
  accountType: AccountSlotType;
  assignedAt: string;
}

interface PhoneConflictState {
  customerName: string;
  existingPhoneNumber: string;
  incomingPhoneNumber: string;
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
  const [customerPhone, setCustomerPhone] = useState('');
  const [phoneError, setPhoneError] = useState<string | null>(null);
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
  const [phoneConflict, setPhoneConflict] = useState<PhoneConflictState | null>(null);
  const [isAssigning, setIsAssigning] = useState(false);
  const [receipt, setReceipt] = useState<AssignmentReceipt | null>(null);
  const [receiptCopied, setReceiptCopied] = useState(false);

  useEffect(() => {
    if (!gameId && (initialGameId || activeGameId || games[0]?.id)) {
      setGameId(initialGameId || activeGameId || games[0]?.id || '');
    }
  }, [gameId, initialGameId, activeGameId, games]);

  const selectedGame = games.find((g) => g.id === gameId) ?? null;

  const matchedExistingCustomer = useMemo(() => {
    const normalized = normalizeCustomerName(customerName);
    if (normalized.length < 2) return null;
    return customers.find((c) => c.normalizedName === normalized) ?? null;
  }, [customers, customerName]);

  const normalizedPhoneInput = normalizeEgyptianPhoneNumber(customerPhone);

  function resetSearchResult() {
    setMatchedAccount(null);
    setSearchError(null);
    setConflictMessage(null);
  }

  function handlePhoneBlur() {
    if (!customerPhone.trim()) return;
    const err = validateEgyptianPhoneNumber(customerPhone, { required: true });
    setPhoneError(err);
    if (!err) {
      setCustomerPhone(normalizeEgyptianPhoneNumber(customerPhone));
    }
  }

  async function handleFindAccount(e: React.FormEvent) {
    e.preventDefault();
    setSearchError(null);
    setPhoneError(null);
    setConflictMessage(null);
    setReceipt(null);

    const customerError = validateCustomerName(customerName);
    if (customerError) {
      setSearchError(customerError);
      return;
    }

    const nextPhoneError = validateEgyptianPhoneNumber(customerPhone, {
      required: true,
    });
    if (nextPhoneError) {
      setPhoneError(nextPhoneError);
      setSearchError(nextPhoneError);
      return;
    }

    const cleanPhone = normalizeEgyptianPhoneNumber(customerPhone);
    setCustomerPhone(cleanPhone);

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

  async function executeAssignmentRequest(options?: {
    phoneToUse?: string;
    confirmPhoneUpdate?: boolean;
  }) {
    if (!matchedAccount || !selectedGame) return;

    const cleanName = cleanCustomerDisplayName(customerName);
    const phoneToUse = options?.phoneToUse ?? normalizeEgyptianPhoneNumber(customerPhone);
    const nextPhoneError = validateEgyptianPhoneNumber(phoneToUse, {
      required: true,
    });
    if (nextPhoneError) {
      setPhoneError(nextPhoneError);
      setSearchError(nextPhoneError);
      setIsConfirmOpen(false);
      return;
    }

    setIsAssigning(true);
    setConflictMessage(null);
    try {
      const result = await assignAccountSlot(
        {
          gameId,
          accountId: matchedAccount.id,
          customerName: cleanName,
          customerPhone: phoneToUse,
          platform,
          accountType,
          confirmOverwrite: false,
          confirmPhoneUpdate: Boolean(options?.confirmPhoneUpdate),
        },
        matchedAccount
      );

      if (result.status === 'CONFLICT') {
        setIsConfirmOpen(false);
        setPhoneConflict(null);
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

      if (result.status === 'PHONE_CONFLICT') {
        setIsConfirmOpen(false);
        setPhoneConflict({
          customerName: result.customerName,
          existingPhoneNumber: result.existingPhoneNumber,
          incomingPhoneNumber: result.incomingPhoneNumber,
        });
        return;
      }

      setIsConfirmOpen(false);
      setPhoneConflict(null);
      setCustomerPhone(result.customerPhone ?? phoneToUse);
      setActiveGameId(gameId);
      setReceipt({
        customerName: result.customerName,
        customerPhone: result.customerPhone,
        phoneUpdated: result.phoneUpdated,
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
        description: `${result.customerName} (${result.customerPhone ?? phoneToUse}) assigned to ${result.accountEmail} (${platform} ${accountType}).`,
      });
    } catch (err) {
      setIsConfirmOpen(false);
      setPhoneConflict(null);
      setSearchError(err instanceof Error ? err.message : 'Assignment failed.');
    } finally {
      setIsAssigning(false);
    }
  }

  async function handleCopyReceipt() {
    if (!receipt) return;
    const text = [
      `Customer: ${receipt.customerName}`,
      `Customer Number: ${receipt.customerPhone || 'N/A'}`,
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
    setCustomerPhone('');
    setPhoneError(null);
    setReceipt(null);
    setPhoneConflict(null);
    resetSearchResult();
  }

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Left: Quick Assignment Request Form */}
      <form
        onSubmit={handleFindAccount}
        noValidate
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
              if (searchError) setSearchError(null);
              if (receipt) setReceipt(null);
            }}
            placeholder="Enter customer full name (e.g. Ahmed)"
            className="mt-1.5 w-full rounded-lg border border-[#262D3A] bg-[#0B0E13] px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
            required
          />
          <datalist id="existing-customers-list">
            {customers.map((c) => (
              <option key={c.id} value={c.name}>
                {c.phoneNumber ? `${c.name} (${c.phoneNumber})` : c.name}
              </option>
            ))}
          </datalist>
        </div>

        {/* Customer Number */}
        <div>
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="quick-customer-phone"
              className="block text-xs font-medium text-slate-300"
            >
              Customer Number
            </label>
            {matchedExistingCustomer?.phoneNumber &&
            matchedExistingCustomer.phoneNumber !== normalizedPhoneInput ? (
              <button
                type="button"
                onClick={() => {
                  setCustomerPhone(matchedExistingCustomer.phoneNumber ?? '');
                  setPhoneError(null);
                  setSearchError(null);
                }}
                className="text-[11px] font-medium text-emerald-400 hover:text-emerald-300"
              >
                Use saved ({matchedExistingCustomer.phoneNumber})
              </button>
            ) : null}
          </div>
          <input
            id="quick-customer-phone"
            type="tel"
            inputMode="tel"
            dir="ltr"
            value={customerPhone}
            onChange={(e) => {
              setCustomerPhone(e.target.value);
              if (phoneError) setPhoneError(null);
              if (searchError) setSearchError(null);
              if (receipt) setReceipt(null);
            }}
            onBlur={handlePhoneBlur}
            placeholder="01xxxxxxxxx"
            className={`mt-1.5 w-full rounded-lg border bg-[#0B0E13] px-3.5 py-2.5 font-mono text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none ${
              phoneError
                ? 'border-red-500/60 focus:border-red-500'
                : 'border-[#262D3A] focus:border-emerald-500'
            }`}
            required
          />
          {phoneError ? (
            <p className="mt-1.5 text-xs text-red-400">{phoneError}</p>
          ) : matchedExistingCustomer ? (
            matchedExistingCustomer.phoneNumber ? (
              <p className="mt-1.5 text-[11px] text-slate-400">
                Existing customer · Saved number:{' '}
                <span className="font-mono text-slate-200">
                  {matchedExistingCustomer.phoneNumber}
                </span>
                {normalizedPhoneInput &&
                normalizedPhoneInput !== matchedExistingCustomer.phoneNumber ? (
                  <span className="text-amber-300">
                    {' '}
                    (entering a different number will ask for update confirmation)
                  </span>
                ) : null}
              </p>
            ) : (
              <p className="mt-1.5 text-[11px] text-sky-300/90">
                Existing customer without a saved phone number · New number will be attached.
              </p>
            )
          ) : (
            <p className="mt-1.5 text-[11px] text-slate-500">
              Egyptian mobile format: 11 digits starting with 010, 011, 012, or 015.
            </p>
          )}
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
                <span className="text-slate-400">Customer Number</span>
                <span className="font-mono tabular-nums text-slate-100">
                  {receipt.customerPhone || '—'}
                </span>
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
                <span className="text-slate-400">Customer Number</span>
                <span className="font-mono tabular-nums text-slate-100">
                  {normalizedPhoneInput}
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
                onFetchSecret={() =>
                  decryptAccountCredentialField(matchedAccount.id, 'password')
                }
              />
              <MaskedField
                label="Backup Codes"
                resetKey={matchedAccount.id}
                isBackupCodes
                onFetchSecret={() =>
                  decryptAccountCredentialField(matchedAccount.id, 'backup_codes')
                }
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
              Enter the customer name and number, select the game, platform, and slot type, then click{' '}
              <span className="text-slate-200">Find Available Account</span> to preview the first open match.
            </p>
          </div>
        )}
      </div>

      <ConfirmDialog
        isOpen={isConfirmOpen}
        title="Confirm Slot Assignment"
        description={`Assign ${cleanCustomerDisplayName(customerName)} (${normalizedPhoneInput}) to ${matchedAccount?.email ?? ''} (${platform} ${accountType})?`}
        confirmLabel="Assign Slot"
        isSubmitting={isAssigning}
        onConfirm={() => executeAssignmentRequest()}
        onCancel={() => setIsConfirmOpen(false)}
      >
        <div className="rounded-lg border border-[#222834] bg-[#0B0E13] px-3.5 py-2.5 text-xs text-slate-300">
          Executed atomically via <span className="font-mono text-emerald-300">assign_account_slot</span>. Concurrent claims on the same slot are automatically rejected.
        </div>
      </ConfirmDialog>

      {phoneConflict ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="phone-conflict-title"
        >
          <div className="w-full max-w-md rounded-xl border border-[#262D3A] bg-[#11141A] p-6 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-400">
                <Phone className="h-4 w-4" />
              </div>
              <div>
                <h3
                  id="phone-conflict-title"
                  className="font-display text-base font-semibold text-slate-100"
                >
                  Customer Number Differs
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">
                  Customer <span className="font-medium text-slate-200">{phoneConflict.customerName}</span> already has a different phone number saved. Confirm whether to update their saved number or keep the existing one.
                </p>
              </div>
            </div>

            <div className="mt-4 divide-y divide-[#1E2430] rounded-lg border border-[#222834] bg-[#0B0E13] px-3.5 text-xs">
              <div className="flex items-center justify-between py-2.5">
                <span className="text-slate-400">Saved Number</span>
                <span className="font-mono tabular-nums text-slate-100">
                  {phoneConflict.existingPhoneNumber}
                </span>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <span className="text-slate-400">New Number Entered</span>
                <span className="font-mono tabular-nums text-amber-300">
                  {phoneConflict.incomingPhoneNumber}
                </span>
              </div>
            </div>

            <div className="mt-5 flex flex-col gap-2">
              <button
                type="button"
                disabled={isAssigning}
                onClick={() =>
                  executeAssignmentRequest({
                    phoneToUse: phoneConflict.incomingPhoneNumber,
                    confirmPhoneUpdate: true,
                  })
                }
                className="w-full rounded-lg bg-emerald-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-emerald-500 disabled:opacity-50"
              >
                {isAssigning
                  ? 'Updating & Assigning...'
                  : `Update Number to ${phoneConflict.incomingPhoneNumber} & Assign`}
              </button>
              <button
                type="button"
                disabled={isAssigning}
                onClick={() =>
                  executeAssignmentRequest({
                    phoneToUse: phoneConflict.existingPhoneNumber,
                    confirmPhoneUpdate: false,
                  })
                }
                className="w-full rounded-lg border border-[#262D3A] bg-[#161A22] px-4 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-[#1E2430] disabled:opacity-50"
              >
                Keep Existing ({phoneConflict.existingPhoneNumber}) & Assign
              </button>
              <button
                type="button"
                disabled={isAssigning}
                onClick={() => setPhoneConflict(null)}
                className="w-full rounded-lg border border-transparent px-4 py-2 text-xs font-medium text-slate-400 transition-colors hover:bg-[#1A202B] hover:text-slate-200 disabled:opacity-50"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
