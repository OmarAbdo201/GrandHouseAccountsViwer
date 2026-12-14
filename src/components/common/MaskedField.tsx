import React, { useEffect, useState } from 'react';
import { Check, Copy, Eye, EyeOff, Loader2 } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { useRevealTimer } from '../../hooks/useRevealTimer';
import { copyToClipboard } from '../../utils/clipboard';
import { parseBackupCodes } from '../../utils/masking';

interface MaskedFieldProps {
  label: string;
  /** Called only when user explicitly clicks Reveal or Copy */
  onFetchSecret: () => Promise<string>;
  /** Reset revealed value when accountId changes */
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
  const [isLoading, setIsLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  // Purge temporary plaintext from memory on account switch or auto-hide
  useEffect(() => {
    hide();
    setPlaintext(null);
  }, [resetKey, hide]);

  useEffect(() => {
    if (!isRevealed) {
      setPlaintext(null);
    }
  }, [isRevealed]);

  async function handleToggleReveal() {
    if (isRevealed) {
      hide();
      setPlaintext(null);
      return;
    }

    setIsLoading(true);
    try {
      const secret = await onFetchSecret();
      setPlaintext(secret);
      reveal();
    } catch (err) {
      showToast({
        variant: 'error',
        title: `Unable to reveal ${label.toLowerCase()}`,
        description: err instanceof Error ? err.message : 'Authorization failed.',
      });
    } finally {
      setIsLoading(false);
    }
  }

  async function handleCopy() {
    setIsLoading(true);
    try {
      const secret = plaintext ?? (await onFetchSecret());
      const ok = await copyToClipboard(secret);
      if (ok) {
        setCopied(true);
        showToast({
          variant: 'success',
          title: `${label} copied`,
          description: 'Copied to clipboard securely.',
        });
        window.setTimeout(() => setCopied(false), 1800);
      } else {
        throw new Error('Clipboard permission denied.');
      }
    } catch (err) {
      showToast({
        variant: 'error',
        title: `Failed to copy ${label.toLowerCase()}`,
        description: err instanceof Error ? err.message : 'Could not access clipboard.',
      });
    } finally {
      setIsLoading(false);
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
          disabled={isLoading}
          title={isRevealed ? `Hide ${label}` : `Reveal ${label} for 15s`}
          aria-label={isRevealed ? `Hide ${label}` : `Reveal ${label}`}
          className="rounded p-1 text-slate-400 transition-colors hover:bg-[#1E2430] hover:text-slate-100 disabled:opacity-50"
        >
          {isLoading ? (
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
          disabled={isLoading}
          title={`Copy ${label}`}
          aria-label={`Copy ${label}`}
          className="rounded p-1 text-slate-400 transition-colors hover:bg-[#1E2430] hover:text-slate-100 disabled:opacity-50"
        >
          {copied ? (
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
            disabled={isLoading}
            className="inline-flex items-center gap-1 rounded-md border border-[#262D3A] bg-[#141820] px-2 py-1 text-xs font-medium text-slate-300 transition-colors hover:bg-[#1B212C] hover:text-slate-100 disabled:opacity-50 whitespace-nowrap"
          >
            {isLoading ? (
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
            disabled={isLoading}
            className="inline-flex items-center gap-1 rounded-md border border-[#262D3A] bg-[#141820] px-2 py-1 text-xs font-medium text-slate-300 transition-colors hover:bg-[#1B212C] hover:text-slate-100 disabled:opacity-50 whitespace-nowrap"
          >
            {copied ? (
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
