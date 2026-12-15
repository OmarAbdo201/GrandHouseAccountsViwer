import React from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { AssignAccountForm } from '../components/assign/AssignAccountForm';
import { usePreferences } from '../context/PreferencesContext';
import { AccountSlotType, PlayStationPlatform } from '../types';

export function AssignAccountPage() {
  const { t } = usePreferences();
  const [searchParams] = useSearchParams();

  const gameIdParam = searchParams.get('gameId') ?? undefined;
  const platformParam = searchParams.get('platform');
  const typeParam = searchParams.get('type');

  const initialPlatform =
    platformParam === PlayStationPlatform.PS4
      ? PlayStationPlatform.PS4
      : platformParam === PlayStationPlatform.PS5
      ? PlayStationPlatform.PS5
      : undefined;

  const initialAccountType =
    typeParam === AccountSlotType.SECONDARY
      ? AccountSlotType.SECONDARY
      : typeParam === AccountSlotType.OFFLINE
      ? AccountSlotType.OFFLINE
      : typeParam === AccountSlotType.PRIMARY
      ? AccountSlotType.PRIMARY
      : undefined;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#222834] bg-[#11141A] p-6">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-100">
            {t('Quick Customer Assignment')}
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            {t(
              'Automatically locate the first available PlayStation account matching a customer request and assign the slot atomically.'
            )}
          </p>
        </div>

        <Link
          to="/"
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#262D3A] bg-[#161A22] px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-[#1E2430] whitespace-nowrap"
        >
          <ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" />
          <span>{t('Back to Dashboard')}</span>
        </Link>
      </div>

      <AssignAccountForm
        initialGameId={gameIdParam}
        initialPlatform={initialPlatform}
        initialAccountType={initialAccountType}
      />
    </div>
  );
}
