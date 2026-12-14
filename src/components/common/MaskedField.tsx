import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy, Eye, EyeOff, Loader2 } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { useRevealTimer } from '../../hooks/useRevealTimer';
import { copyToClipboard } from '../../utils/clipboard';
import { parseBackupCodes } from '../../utils/masking';

interface MaskedFieldProps {
  label: string;
  /** Called only when user explicitly clicks Reveal or Copy */
  onFetchSecret: () => Promise<string>;
  /** Reset revealed value and timers when account or drawer state changes */
  resetKey: string;
  isBackupCodes?: boolean;
  compact?: boolean;
}

export function MaskedField({
  label,
  onFetchSecret,
  resetKey,
  isBackupCodes = false,
  compact = false,
}: MaskedFieldProps) {
  const { showToast } = useToast();
  const { isRevealed, secondsLeft, reveal, hide } = useRevealTimer(15);
  const [plaintext, setPlaintext] = useState<string | null>(null);
  const [isRevealing, setIsRevealing] = useState(false);
  const [isCopying, setIsCopying] = useState(false);
  const [copied, setCopied] = useState(false);

  const isMountedRef = useRef(true);
  const resetKeyRef = useRef(resetKey);
  const copyTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (copyTimeoutRef.current !== null) {
        window.clearTimeout(copyTimeoutRef.current);
        copyTimeoutRef.current = null;
      }
    };
  }, []);

  // Purge temporary plaintext from memory immediately on account switch or close
  useEffect(() => {
    resetKeyRef.current = resetKey;
    if (copyTimeoutRef.current !== null) {
      window.clearTimeout(copyTimeoutRef.current);
      copyTimeoutRef.current = null;
    }
    hide();
    setPlaintext(null);
    setIsRevealing(false);
    setIsCopying(false);
    setCopied(false);
  }, [resetKey, hide]);

  useEffect(() => {
    if (!isRevealed) {
      setPlaintext(null);
    }
  }, [isRevealed]);

  async function handleToggleReveal() {
    if (isRevealing) return;

    if (isRevealed) {
      hide();
      setPlaintext(null);
      return;
    }

    const requestResetKey = resetKey;
    setIsRevealing(true);
    try {
      const secret = await onFetchSecret();
      if (!isMountedRef.current || resetKeyRef.current !== requestResetKey) {
        return;
      }
      setPlaintext(secret);
      reveal();
    } catch {
      if (!isMountedRef.current || resetKeyRef.current !== requestResetKey) {
        return;
      }
      showToast({
        variant: 'error',
        title: `Unable to reveal ${label.toLowerCase()}`,
        description: 'Admin authorization failed or credential service is unavailable.',
      });
    } finally {
      if (isMountedRef.current && resetKeyRef.current === requestResetKey) {
        setIsRevealing(false);
      }
    }
  }

  async function handleCopy() {
    if (isCopying) return;

    const requestResetKey = resetKey;
    setIsCopying(true);
    try {
      const secret = plaintext ?? (await onFetchSecret());
      if (!isMountedRef.current || resetKeyRef.current !== requestResetKey) {
        return;
      }

      const ok = await copyToClipboard(secret);
      if (!isMountedRef.current || resetKeyRef.current !== requestResetKey) {
        return;
      }

      if (ok) {
        setCopied(true);
        showToast({
          variant: 'success',
          title: `${label} copied`,
          description: 'Copied to clipboard securely.',
        });
        if (copyTimeoutRef.current !== null) {
          window.clearTimeout(copyTimeoutRef.current);
        }
        copyTimeoutRef.current = window.setTimeout(() => {
          if (isMountedRef.current) {
            setCopied(false);
          }
          copyTimeoutRef.current = null;
        }, 1800);
      } else {
        showToast({
          variant: 'error',
          title: `Failed to copy ${label.toLowerCase()}`,
          description: 'Clipboard access was denied or unavailable.',
        });
      }
    } catch {
      if (!isMountedRef.current || resetKeyRef.current !== requestResetKey) {
        return;
      }
      showToast({
        variant: 'error',
        title: `Failed to copy ${label.toLowerCase()}`,
        description: 'Could not retrieve credential for clipboard copy.',
      });
    } finally {
      if (isMountedRef.current && resetKeyRef.current === requestResetKey) {
        setIsCopying(false);
      }
    }
  }

  if (compact) {
    return (
      <div className="inline-flex items-center gap-1.5">
        <span
          className={`font-mono text-xs ${
            isRevealed && plaintext ? 'text-emerald-300' : 'text-slate-500'
          }`}
        >
          {isRevealed && plaintext ? plaintext : '••••••••••••'}
        </span>

        {isRevealed && secondsLeft > 0 ? (
          <span className="font-mono text-[11px] tabular-nums text-amber-400">
            {secondsLeft}s
          </span>
        ) : null}

        <button
          type="button"
          onClick={handleToggleReveal}
          disabled={isRevealing}
          title={isRevealed ? `Hide ${label}` : `Reveal ${label} for 15s`}
          aria-label={isRevealed ? `Hide ${label}` : `Reveal ${label}`}
          className="rounded p-1 text-slate-400 transition-colors hover:bg-[#1E2430] hover:text-slate-100 disabled:opacity-50"
        >
          {isRevealing ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : isRevealed ? (
            <EyeOff className="h-3.5 w-3.5" />
          ) : (
            <Eye className="h-3.5 w-3.5" />
          )}
        </button>

        <button
          type="button"
          onClick={handleCopy}
          disabled={isCopying}
          title={`Copy ${label}`}
          aria-label={`Copy ${label}`}
          className="rounded p-1 text-slate-400 transition-colors hover:bg-[#1E2430] hover:text-slate-100 disabled:opacity-50"
        >
          {isCopying ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : copied ? (
            <Check className="h-3.5 w-3.5 text-emerald-400" />
          ) : (
            <Copy className="h-3.5 w-3.5" />
          )}
        </button>
      </div>
    );
  }

  const codes = isBackupCodes && isRevealed && plaintext ? parseBackupCodes(plaintext) : [];

  return (
    <div className="rounded-lg border border-[#222834] bg-[#0B0E13] p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-slate-400">{label}</span>
        <div className="flex items-center gap-2">
          {isRevealed && secondsLeft > 0 ? (
            <span className="font-mono text-xs tabular-nums text-amber-400">
              Auto-hide {secondsLeft}s
            </span>
          ) : null}
          <button
            type="button"
            onClick={handleToggleReveal}
            disabled={isRevealing}
            className="inline-flex items-center gap-1 rounded-md border border-[#262D3A] bg-[#141820] px-2 py-1 text-xs font-medium text-slate-300 transition-colors hover:bg-[#1B212C] hover:text-slate-100 disabled:opacity-50 whitespace-nowrap"
          >
            {isRevealing ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : isRevealed ? (
              <EyeOff className="h-3 w-3" />
            ) : (
              <Eye className="h-3 w-3" />
            )}
            <span>{isRevealed ? 'Hide' : 'Reveal'}</span>
          </button>
          <button
            type="button"
            onClick={handleCopy}
            disabled={isCopying}
            className="inline-flex items-center gap-1 rounded-md border border-[#262D3A] bg-[#141820] px-2 py-1 text-xs font-medium text-slate-300 transition-colors hover:bg-[#1B212C] hover:text-slate-100 disabled:opacity-50 whitespace-nowrap"
          >
            {isCopying ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : copied ? (
              <Check className="h-3 w-3 text-emerald-400" />
            ) : (
              <Copy className="h-3 w-3" />
            )}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
      </div>

      <div className="mt-2.5">
        {!isRevealed || !plaintext ? (
          <p className="font-mono text-sm tracking-wider text-slate-500">••••••••••••</p>
        ) : isBackupCodes && codes.length > 0 ? (
          <div className="grid grid-cols-2 gap-1.5">
            {codes.map((code, idx) => (
              <div
                key={`${code}-${idx}`}
                className="rounded border border-[#222834] bg-[#11141A] px-2.5 py-1.5 font-mono text-xs text-emerald-300 tabular-nums"
              >
                {code}
              </div>
            ))}
          </div>
        ) : (
          <p className="break-all font-mono text-sm text-emerald-300">{plaintext}</p>
        )}
      </div>
    </div>
  );
}
