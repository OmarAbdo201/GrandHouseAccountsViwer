import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy, Eye, EyeOff } from 'lucide-react';
import { usePreferences } from '../../context/PreferencesContext';
import { useToast } from '../../context/ToastContext';
import { useRevealTimer } from '../../hooks/useRevealTimer';
import { copyToClipboard } from '../../utils/clipboard';
import { parseBackupCodes } from '../../utils/masking';

interface MaskedFieldProps {
  label: string;
  /** Plaintext credential value, masked until explicitly revealed */
  value: string;
  /** Reset revealed state and timers when account or drawer state changes */
  resetKey: string;
  isBackupCodes?: boolean;
  compact?: boolean;
}

export function MaskedField({
  label,
  value,
  resetKey,
  isBackupCodes = false,
  compact = false,
}: MaskedFieldProps) {
  const { showToast } = useToast();
  const { t } = usePreferences();
  const { isRevealed, secondsLeft, reveal, hide } = useRevealTimer(15);
  const [copied, setCopied] = useState(false);
  const copyTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimeoutRef.current !== null) {
        window.clearTimeout(copyTimeoutRef.current);
      }
    };
  }, []);

  // Re-mask immediately on account switch or close
  useEffect(() => {
    if (copyTimeoutRef.current !== null) {
      window.clearTimeout(copyTimeoutRef.current);
      copyTimeoutRef.current = null;
    }
    hide();
    setCopied(false);
  }, [resetKey, hide]);

  function handleToggleReveal() {
    if (isRevealed) {
      hide();
    } else {
      reveal();
    }
  }

  async function handleCopy() {
    const ok = await copyToClipboard(value);
    if (ok) {
      setCopied(true);
      showToast({
        variant: 'success',
        title: t('{label} copied', { label: t(label) }),
        description: t('Copied to clipboard.'),
      });
      if (copyTimeoutRef.current !== null) {
        window.clearTimeout(copyTimeoutRef.current);
      }
      copyTimeoutRef.current = window.setTimeout(() => {
        setCopied(false);
        copyTimeoutRef.current = null;
      }, 1800);
    } else {
      showToast({
        variant: 'error',
        title: t('Failed to copy {label}', { label: t(label) }),
        description: t('Clipboard access was denied or unavailable.'),
      });
    }
  }

  if (compact) {
    return (
      <div className="inline-flex items-center gap-1.5">
        <span
          className={`font-mono text-xs ${
            isRevealed ? 'text-emerald-300' : 'text-slate-500'
          }`}
        >
          {isRevealed ? value : '••••••••••••'}
        </span>

        {isRevealed && secondsLeft > 0 ? (
          <span className="font-mono text-[11px] tabular-nums text-amber-400">
            {t('{seconds}s', { seconds: secondsLeft })}
          </span>
        ) : null}

        <button
          type="button"
          onClick={handleToggleReveal}
          title={isRevealed ? t('Hide {label}', { label: t(label) }) : t('Reveal {label} for 15s', { label: t(label) })}
          aria-label={isRevealed ? t('Hide {label}', { label: t(label) }) : t('Reveal {label}', { label: t(label) })}
          className="rounded p-1 text-slate-400 transition-colors hover:bg-[#1E2430] hover:text-slate-100"
        >
          {isRevealed ? (
            <EyeOff className="h-3.5 w-3.5" />
          ) : (
            <Eye className="h-3.5 w-3.5" />
          )}
        </button>

        <button
          type="button"
          onClick={handleCopy}
          title={t('Copy {label}', { label: t(label) })}
          aria-label={t('Copy {label}', { label: t(label) })}
          className="rounded p-1 text-slate-400 transition-colors hover:bg-[#1E2430] hover:text-slate-100"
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

  const codes = isBackupCodes && isRevealed ? parseBackupCodes(value) : [];

  return (
    <div className="rounded-lg border border-[#222834] bg-[#0B0E13] p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-slate-400">{t(label)}</span>
        <div className="flex items-center gap-2">
          {isRevealed && secondsLeft > 0 ? (
            <span className="font-mono text-xs tabular-nums text-amber-400">
              {t('Auto-hide {seconds}s', { seconds: secondsLeft })}
            </span>
          ) : null}
          <button
            type="button"
            onClick={handleToggleReveal}
            className="inline-flex items-center gap-1 rounded-md border border-[#262D3A] bg-[#141820] px-2 py-1 text-xs font-medium text-slate-300 transition-colors hover:bg-[#1B212C] hover:text-slate-100 whitespace-nowrap"
          >
            {isRevealed ? (
              <EyeOff className="h-3 w-3" />
            ) : (
              <Eye className="h-3 w-3" />
            )}
            <span>{isRevealed ? t('Hide') : t('Reveal')}</span>
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 rounded-md border border-[#262D3A] bg-[#141820] px-2 py-1 text-xs font-medium text-slate-300 transition-colors hover:bg-[#1B212C] hover:text-slate-100 whitespace-nowrap"
          >
            {copied ? (
              <Check className="h-3 w-3 text-emerald-400" />
            ) : (
              <Copy className="h-3 w-3" />
            )}
            <span>{copied ? t('Copied') : t('Copy')}</span>
          </button>
        </div>
      </div>

      <div className="mt-2.5">
        {!isRevealed ? (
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
          <p className="break-all font-mono text-sm text-emerald-300">{value}</p>
        )}
      </div>
    </div>
  );
}
