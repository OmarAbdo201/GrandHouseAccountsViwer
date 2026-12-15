import React from 'react';
import { usePreferences } from '../../context/PreferencesContext';

interface StatCardProps {
  label: string;
  value: string | number;
  sublabel?: string;
  tone?: 'neutral' | 'emerald' | 'sky' | 'amber';
}

const TONE_ACCENT: Record<NonNullable<StatCardProps['tone']>, string> = {
  neutral: 'text-slate-100',
  emerald: 'text-emerald-400',
  sky: 'text-sky-400',
  amber: 'text-amber-400',
};

export function StatCard({ label, value, sublabel, tone = 'neutral' }: StatCardProps) {
  const { t } = usePreferences();
  return (
    <div className="rounded-xl border border-[#222834] bg-[#11141A] px-4 py-4 transition-colors hover:border-[#2E3646]">
      <p className="text-xs font-medium text-slate-400 truncate">{t(label)}</p>
      <div className="mt-2 flex items-baseline justify-between gap-2">
        <span className={`font-mono text-2xl font-semibold tabular-nums tracking-tight ${TONE_ACCENT[tone]}`}>
          {value}
        </span>
        {sublabel ? (
          <span className="text-xs text-slate-500 tabular-nums whitespace-nowrap">{t(sublabel)}</span>
        ) : null}
      </div>
    </div>
  );
}
