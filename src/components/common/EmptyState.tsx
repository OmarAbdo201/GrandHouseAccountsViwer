import React from 'react';
import { LucideIcon } from 'lucide-react';
import { usePreferences } from '../../context/PreferencesContext';

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
}: EmptyStateProps) {
  const { t } = usePreferences();
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#262D3A] bg-[#11141A]/60 px-6 py-12 text-center">
      <div className="flex h-11 w-11 items-center justify-center rounded-lg border border-[#262D3A] bg-[#161A22] text-slate-400">
        <Icon className="h-5 w-5" />
      </div>
      <h3 className="mt-4 text-base font-semibold text-slate-100">{t(title)}</h3>
      <p className="mt-1.5 max-w-md text-sm text-slate-400">{t(description)}</p>
      {actionLabel && onAction ? (
        <button
          type="button"
          onClick={onAction}
          className="mt-5 inline-flex items-center justify-center rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-emerald-500 whitespace-nowrap"
        >
          {t(actionLabel)}
        </button>
      ) : null}
    </div>
  );
}
