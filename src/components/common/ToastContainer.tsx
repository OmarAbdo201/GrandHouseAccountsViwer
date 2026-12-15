import React from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { usePreferences } from '../../context/PreferencesContext';
import { ToastVariant, useToast } from '../../context/ToastContext';

const VARIANT_STYLES: Record<ToastVariant, { border: string; icon: React.ReactNode }> = {
  success: {
    border: 'border-emerald-500/35',
    icon: <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />,
  },
  info: {
    border: 'border-sky-500/35',
    icon: <Info className="h-4 w-4 shrink-0 text-sky-400" />,
  },
  warning: {
    border: 'border-amber-500/35',
    icon: <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />,
  },
  error: {
    border: 'border-red-500/35',
    icon: <XCircle className="h-4 w-4 shrink-0 text-red-400" />,
  },
};

export function ToastContainer() {
  const { toasts, dismissToast } = useToast();
  const { t } = usePreferences();

  if (toasts.length === 0) return null;

  return (
    <div
      className="pointer-events-none fixed bottom-5 end-5 z-50 flex w-full max-w-sm flex-col gap-2.5 px-4 sm:px-0"
      aria-live="polite"
      aria-atomic="true"
    >
      {toasts.map((toast) => {
        const style = VARIANT_STYLES[toast.variant];
        return (
          <div
            key={toast.id}
            role="status"
            className={`pointer-events-auto flex items-start justify-between gap-3 rounded-xl border ${style.border} bg-[#141820] px-4 py-3 shadow-xl`}
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="mt-0.5">{style.icon}</div>
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-100">{toast.title}</p>
                {toast.description ? (
                  <p className="mt-0.5 text-xs text-slate-400">{toast.description}</p>
                ) : null}
              </div>
            </div>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              className="rounded p-1 text-slate-500 transition-colors hover:bg-[#1E2430] hover:text-slate-200"
              aria-label={t('Dismiss notification')}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
