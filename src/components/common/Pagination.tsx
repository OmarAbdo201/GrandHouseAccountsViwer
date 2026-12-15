import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { usePreferences } from '../../context/PreferencesContext';

interface PaginationProps {
  page: number;
  pageSize: number;
  totalItems: number;
  onPageChange: (nextPage: number) => void;
  onPageSizeChange: (nextSize: number) => void;
}

const PAGE_SIZE_OPTIONS = [5, 10, 25, 50];

export function Pagination({
  page,
  pageSize,
  totalItems,
  onPageChange,
  onPageSizeChange,
}: PaginationProps) {
  const { t } = usePreferences();
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const startItem = totalItems === 0 ? 0 : (page - 1) * pageSize + 1;
  const endItem = Math.min(totalItems, page * pageSize);

  return (
    <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#1F2530] px-5 py-3.5 text-xs text-slate-400">
      <div className="flex items-center gap-3">
        <span className="tabular-nums">
          {t('Showing {start}–{end} of {total}', {
            start: startItem,
            end: endItem,
            total: totalItems,
          })}
        </span>

        <label className="flex items-center gap-1.5">
          <span>{t('Rows')}</span>
          <select
            value={pageSize}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
            className="rounded-md border border-[#262D3A] bg-[#0B0E13] px-2 py-1 font-mono text-xs text-slate-200 focus:border-emerald-500 focus:outline-none"
          >
            {PAGE_SIZE_OPTIONS.map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => onPageChange(page - 1)}
          disabled={page <= 1}
          className="inline-flex items-center gap-1 rounded-md border border-[#262D3A] bg-[#161A22] px-2.5 py-1.5 font-medium text-slate-300 transition-colors hover:bg-[#1D2330] disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
        >
          <ChevronLeft className="h-3.5 w-3.5 rtl:rotate-180" />
          <span>{t('Previous')}</span>
        </button>

        <span className="px-2 font-mono tabular-nums text-slate-300">
          {page} / {totalPages}
        </span>

        <button
          type="button"
          onClick={() => onPageChange(page + 1)}
          disabled={page >= totalPages}
          className="inline-flex items-center gap-1 rounded-md border border-[#262D3A] bg-[#161A22] px-2.5 py-1.5 font-medium text-slate-300 transition-colors hover:bg-[#1D2330] disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
        >
          <span>{t('Next')}</span>
          <ChevronRight className="h-3.5 w-3.5 rtl:rotate-180" />
        </button>
      </div>
    </div>
  );
}
