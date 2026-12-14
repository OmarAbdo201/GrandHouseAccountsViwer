import { useMemo } from 'react';
import { DashboardStats, GamingAccountWithMeta } from '../types';
import { computeDashboardStats } from '../utils/slotMapper';

export function useAccountStats(accounts: GamingAccountWithMeta[]): DashboardStats {
  return useMemo(() => computeDashboardStats(accounts), [accounts]);
}
