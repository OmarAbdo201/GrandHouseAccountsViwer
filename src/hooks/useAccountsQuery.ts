import { useEffect, useMemo, useState } from 'react';
import { ACCOUNT_SLOTS } from '../config/slots.config';
import {
  AccountAvailabilityStatus,
  GamingAccountWithMeta,
} from '../types';

export type AccountSortField = 'email' | 'occupiedSlotsCount' | 'availabilityStatus' | 'updatedAt';
export type SortDirection = 'asc' | 'desc';

interface UseAccountsQueryOptions {
  accounts: GamingAccountWithMeta[];
  searchQuery: string;
  availabilityFilter?: AccountAvailabilityStatus | 'all';
}

const STATUS_RANK: Record<AccountAvailabilityStatus, number> = {
  available: 0,
  partial: 1,
  full: 2,
};

export function useAccountsQuery({
  accounts,
  searchQuery,
  availabilityFilter = 'all',
}: UseAccountsQueryOptions) {
  const [sortField, setSortField] = useState<AccountSortField>('email');
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc');
  const [page, setPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(10);

  const filteredAndSorted = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const filtered = accounts.filter((account) => {
      if (availabilityFilter !== 'all' && account.availabilityStatus !== availabilityFilter) {
        return false;
      }

      if (!q) return true;
      if (account.email.toLowerCase().includes(q)) return true;

      const nameMatch = ACCOUNT_SLOTS.some((slot) =>
        account[slot.key].toLowerCase().includes(q)
      );
      if (nameMatch) return true;

      return account.assignments.some((assignment) =>
        (assignment.customer.phoneNumber ?? '').toLowerCase().includes(q)
      );
    });

    return [...filtered].sort((a, b) => {
      let comparison = 0;
      if (sortField === 'email') {
        comparison = a.email.localeCompare(b.email);
      } else if (sortField === 'occupiedSlotsCount') {
        comparison = a.occupiedSlotsCount - b.occupiedSlotsCount;
      } else if (sortField === 'availabilityStatus') {
        comparison = STATUS_RANK[a.availabilityStatus] - STATUS_RANK[b.availabilityStatus];
      } else {
        comparison = a.updatedAt.localeCompare(b.updatedAt);
      }
      return sortDirection === 'asc' ? comparison : -comparison;
    });
  }, [accounts, searchQuery, availabilityFilter, sortField, sortDirection]);

  const totalPages = Math.max(1, Math.ceil(filteredAndSorted.length / pageSize));

  useEffect(() => {
    setPage(1);
  }, [searchQuery, availabilityFilter, pageSize, accounts]);

  useEffect(() => {
    if (page > totalPages) {
      setPage(totalPages);
    }
  }, [page, totalPages]);

  const paginatedAccounts = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filteredAndSorted.slice(start, start + pageSize);
  }, [filteredAndSorted, page, pageSize]);

  function toggleSort(field: AccountSortField) {
    if (sortField === field) {
      setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
  }

  return {
    filteredTotal: filteredAndSorted.length,
    paginatedAccounts,
    sortField,
    sortDirection,
    toggleSort,
    page,
    pageSize,
    setPage,
    setPageSize,
  };
}
