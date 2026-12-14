import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Lock,
  Upload,
  X,
} from 'lucide-react';
import { useAccountsContext } from '../../context/AccountsContext';
import { useToast } from '../../context/ToastContext';
import { CsvImportProgress } from '../../services/csvService';
import {
  CsvConflictPolicy,
  CsvImportSummary,
  CsvParsedDocument,
  GamingAccountWithMeta,
} from '../../types';
import {
  buildCsvPreview,
  downloadCsvErrorReport,
  downloadCsvTemplate,
} from '../../utils/csvParser';
import { Pagination } from '../common/Pagination';

interface CsvImportModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const POLICY_OPTIONS: Array<{
  value: CsvConflictPolicy;
  title: string;
  description: string;
}> = [
  {
    value: 'skip',
    title: 'Option A: Skip Duplicates',
    description: 'Leave existing accounts, credentials, and slots untouched.',
  },
  {
    value: 'update',
    title: 'Option B: Update Existing Accounts',
    description: 'Update credentials, fill empty slots, and report slot conflicts.',
  },
  {
    value: 'error',
    title: 'Option C: Flag as Error',
    description: 'Reject duplicate emails and include them in the error report.',
  },
];

export function CsvImportModal({ isOpen, onClose }: CsvImportModalProps) {
  const {
    games,
    activeGameId,
    setActiveGameId,
    getAccountsForGame,
    importCsvForGame,
  } = useAccountsContext();
  const { showToast } = useToast();

  const [targetGameId, setTargetGameId] = useState(activeGameId);
  const [targetGameAccounts, setTargetGameAccounts] = useState<GamingAccountWithMeta[]>([]);
  const [isLoadingTarget, setIsLoadingTarget] = useState(false);

  const [fileName, setFileName] = useState('');
  const [rawCsvText, setRawCsvText] = useState('');
  const [isDragging, setIsDragging] = useState(false);

  const [conflictPolicy, setConflictPolicy] = useState<CsvConflictPolicy>('skip');
  const [allowSlotOverwrite, setAllowSlotOverwrite] = useState(false);

  const [previewPage, setPreviewPage] = useState(1);
  const [previewPageSize, setPreviewPageSize] = useState(25);

  const [isImporting, setIsImporting] = useState(false);
  const [progress, setProgress] = useState<CsvImportProgress | null>(null);
  const [importSummary, setImportSummary] = useState<CsvImportSummary | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setFileName('');
      setRawCsvText('');
      setConflictPolicy('skip');
      setAllowSlotOverwrite(false);
      setProgress(null);
      setImportSummary(null);
      setImportError(null);
      setPreviewPage(1);
      return;
    }
    setTargetGameId(activeGameId || games[0]?.id || '');
  }, [isOpen, activeGameId, games]);

  useEffect(() => {
    if (!isOpen || !targetGameId) return;
    let active = true;

    async function loadTargetAccounts() {
      setIsLoadingTarget(true);
      try {
        const list = await getAccountsForGame(targetGameId);
        if (active) setTargetGameAccounts(list);
      } catch {
        if (active) setTargetGameAccounts([]);
      } finally {
        if (active) setIsLoadingTarget(false);
      }
    }

    loadTargetAccounts();
    return () => {
      active = false;
    };
  }, [isOpen, targetGameId, getAccountsForGame]);

  const parsedDoc: CsvParsedDocument | null = useMemo(() => {
    if (!rawCsvText) return null;
    return buildCsvPreview(rawCsvText, targetGameAccounts, conflictPolicy);
  }, [rawCsvText, targetGameAccounts, conflictPolicy]);

  useEffect(() => {
    setPreviewPage(1);
  }, [rawCsvText, targetGameId, conflictPolicy]);

  const paginatedPreviewRows = useMemo(() => {
    if (!parsedDoc) return [];
    const start = (previewPage - 1) * previewPageSize;
    return parsedDoc.rows.slice(start, start + previewPageSize);
  }, [parsedDoc, previewPage, previewPageSize]);

  if (!isOpen) return null;

  const selectedGame = games.find((g) => g.id === targetGameId) ?? null;

  async function handleFileSelected(file: File | null | undefined) {
    if (!file) return;
    setImportSummary(null);
    setImportError(null);

    if (!file.name.toLowerCase().endsWith('.csv') && file.type !== 'text/csv') {
      setImportError('Please select a valid .csv file.');
      return;
    }

    try {
      const text = await file.text();
      setFileName(file.name);
      setRawCsvText(text);
    } catch {
      setImportError('Failed to read the selected CSV file.');
    }
  }

  async function handleConfirmImport() {
    if (!parsedDoc || parsedDoc.headersError || parsedDoc.rows.length === 0 || !targetGameId) {
      return;
    }

    setIsImporting(true);
    setImportError(null);
    setProgress({
      processed: 0,
      total: parsedDoc.rows.length,
      batchIndex: 0,
      totalBatches: Math.max(1, Math.ceil(parsedDoc.rows.length / 100)),
    });

    try {
      const summary = await importCsvForGame({
        gameId: targetGameId,
        rows: parsedDoc.rows,
        conflictPolicy,
        allowSlotOverwrite: conflictPolicy === 'update' && allowSlotOverwrite,
        onProgress: setProgress,
      });

      // Clear temporary CSV plaintext credentials from UI state immediately
      setRawCsvText('');
      setAllowSlotOverwrite(false);
      setImportSummary(summary);
      setActiveGameId(targetGameId);

      showToast({
        variant: summary.failedCount > 0 ? 'warning' : 'success',
        title: 'CSV import completed',
        description: `${summary.importedCount} imported, ${summary.updatedCount} updated, ${summary.skippedCount} skipped, ${summary.failedCount} failed.`,
      });
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Bulk CSV import failed.');
    } finally {
      setIsImporting(false);
    }
  }

  const actionableCount = parsedDoc
    ? parsedDoc.rows.filter((r) => r.action === 'insert' || r.action === 'update').length
    : 0;

  const hasErrorReportRows = Boolean(
    importSummary &&
      (importSummary.failedCount > 0 || importSummary.slotConflicts.length > 0)
  );

  const progressPct =
    progress && progress.total > 0
      ? Math.round((progress.processed / progress.total) * 100)
      : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-4 py-6 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="csv-import-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col rounded-xl border border-[#262D3A] bg-[#11141A] shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#1F2530] px-6 py-4">
          <div>
            <h2 id="csv-import-title" className="font-display text-lg font-semibold text-slate-100">
              Bulk Import Accounts from CSV
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              9-column UTF-8 CSV import with server-side AES-256-GCM encryption and transactional slot assignments.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isImporting}
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-[#1A202B] hover:text-slate-100 disabled:opacity-40"
            aria-label="Close CSV import modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {/* Top Controls: Target Game & Template Download */}
          <div className="grid gap-4 md:grid-cols-12">
            <div className="md:col-span-7">
              <label htmlFor="csv-target-game" className="block text-xs font-medium text-slate-300">
                Target Game Sheet (Mandatory)
              </label>
              <select
                id="csv-target-game"
                value={targetGameId}
                disabled={isImporting}
                onChange={(e) => {
                  setTargetGameId(e.target.value);
                  setImportSummary(null);
                }}
                className="mt-1.5 w-full rounded-lg border border-[#262D3A] bg-[#0B0E13] px-3.5 py-2 text-sm text-slate-100 focus:border-emerald-500 focus:outline-none disabled:opacity-60"
              >
                {games.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-[11px] text-slate-500">
                All accounts in this CSV will be isolated strictly under{' '}
                <span className="text-slate-300">{selectedGame?.name ?? 'selected game'}</span>
                {isLoadingTarget ? ' (loading existing emails...)' : ''}.
              </p>
            </div>

            <div className="flex items-end md:col-span-5 md:justify-end">
              <button
                type="button"
                onClick={downloadCsvTemplate}
                className="inline-flex items-center gap-2 rounded-lg border border-[#262D3A] bg-[#161A22] px-4 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-[#1E2430] whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download 9-Column CSV Template</span>
              </button>
            </div>
          </div>

          {/* Drag-and-Drop File Upload */}
          {!importSummary ? (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                if (!isImporting) setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                if (!isImporting) {
                  void handleFileSelected(e.dataTransfer.files?.[0]);
                }
              }}
              className={`flex flex-col items-center justify-center rounded-xl border border-dashed px-6 py-7 text-center transition-colors ${
                isDragging
                  ? 'border-emerald-400 bg-emerald-500/10'
                  : 'border-[#2B3444] bg-[#0B0E13] hover:border-[#39455A]'
              }`}
            >
              <Upload className="h-6 w-6 text-slate-400" />
              <p className="mt-2.5 text-sm font-medium text-slate-200">
                Drag and drop a UTF-8 CSV file here, or browse
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Supports quoted fields, embedded commas, Arabic customer names, and CRLF/LF line endings.
              </p>

              <label className="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[#262D3A] bg-[#161A22] px-4 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-[#1E2430]">
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-400" />
                <span>{fileName ? 'Choose Different CSV File' : 'Select CSV File'}</span>
                <input
                  type="file"
                  accept=".csv,text/csv"
                  disabled={isImporting}
                  onChange={(e) => {
                    void handleFileSelected(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                  className="sr-only"
                />
              </label>

              {fileName && parsedDoc ? (
                <p className="mt-3 font-mono text-xs text-emerald-300 tabular-nums">
                  {fileName} · {parsedDoc.summary.totalRows} data rows detected
                </p>
              ) : null}
            </div>
          ) : null}

          {/* Duplicate Conflict Policy Selector */}
          {parsedDoc && !importSummary ? (
            <div className="space-y-3 rounded-xl border border-[#222834] bg-[#0B0E13] p-4">
              <span className="block text-xs font-semibold uppercase tracking-wider text-slate-400">
                Duplicate Email Conflict Policy
              </span>
              <div className="grid gap-2.5 md:grid-cols-3">
                {POLICY_OPTIONS.map((opt) => {
                  const active = conflictPolicy === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      disabled={isImporting}
                      onClick={() => {
                        setConflictPolicy(opt.value);
                        if (opt.value !== 'update') setAllowSlotOverwrite(false);
                      }}
                      className={`rounded-lg border p-3 text-left transition-colors ${
                        active
                          ? 'border-emerald-500/50 bg-emerald-500/10'
                          : 'border-[#222834] bg-[#11141A] hover:border-[#323B4D]'
                      }`}
                    >
                      <p
                        className={`text-xs font-semibold ${
                          active ? 'text-emerald-300' : 'text-slate-200'
                        }`}
                      >
                        {opt.title}
                      </p>
                      <p className="mt-1 text-[11px] text-slate-400">{opt.description}</p>
                    </button>
                  );
                })}
              </div>

              {conflictPolicy === 'update' &&
              parsedDoc.summary.potentialSlotConflictsCount > 0 ? (
                <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-3">
                  <div className="flex items-start gap-2.5 text-xs text-amber-200">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                    <div>
                      <p className="font-medium">
                        {parsedDoc.summary.potentialSlotConflictsCount} occupied slot{' '}
                        {parsedDoc.summary.potentialSlotConflictsCount === 1
                          ? 'conflict'
                          : 'conflicts'}{' '}
                        detected against existing customers.
                      </p>
                      <label className="mt-2 flex items-start gap-2 cursor-pointer text-slate-200">
                        <input
                          type="checkbox"
                          checked={allowSlotOverwrite}
                          disabled={isImporting}
                          onChange={(e) => setAllowSlotOverwrite(e.target.checked)}
                          className="mt-0.5 h-4 w-4 rounded border-[#333C4B] bg-[#0B0E13] accent-amber-500"
                        />
                        <span>
                          Explicitly allow overwriting conflicting occupied slots (unchecked preserves existing customers and logs conflicts separately).
                        </span>
                      </label>
                    </div>
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          {/* Header Validation Error */}
          {parsedDoc?.headersError ? (
            <div className="rounded-lg border border-red-500/35 bg-red-500/10 px-4 py-3 text-xs text-red-300">
              {parsedDoc.headersError}
            </div>
          ) : null}

          {importError ? (
            <div className="rounded-lg border border-red-500/35 bg-red-500/10 px-4 py-3 text-xs text-red-300">
              {importError}
            </div>
          ) : null}

          {/* Validation Summary & Preview Table */}
          {parsedDoc && !parsedDoc.headersError && !importSummary ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                <div className="rounded-lg border border-[#222834] bg-[#0B0E13] px-3.5 py-2.5">
                  <p className="text-[11px] text-slate-400">Total Rows</p>
                  <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-100">
                    {parsedDoc.summary.totalRows}
                  </p>
                </div>
                <div className="rounded-lg border border-[#222834] bg-[#0B0E13] px-3.5 py-2.5">
                  <p className="text-[11px] text-slate-400">Valid Rows</p>
                  <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-emerald-400">
                    {parsedDoc.summary.validRows}
                  </p>
                </div>
                <div className="rounded-lg border border-[#222834] bg-[#0B0E13] px-3.5 py-2.5">
                  <p className="text-[11px] text-slate-400">Invalid Rows</p>
                  <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-red-400">
                    {parsedDoc.summary.invalidRows}
                  </p>
                </div>
                <div className="rounded-lg border border-[#222834] bg-[#0B0E13] px-3.5 py-2.5">
                  <p className="text-[11px] text-slate-400">Duplicate Rows</p>
                  <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-amber-400">
                    {parsedDoc.summary.duplicateRows}
                  </p>
                </div>
                <div className="rounded-lg border border-[#222834] bg-[#0B0E13] px-3.5 py-2.5">
                  <p className="text-[11px] text-slate-400">Occupied Slots</p>
                  <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-sky-400">
                    {parsedDoc.summary.totalOccupiedSlots}
                  </p>
                </div>
              </div>

              <div className="overflow-hidden rounded-xl border border-[#222834] bg-[#0B0E13]">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#1F2530] bg-[#11141A] text-slate-400">
                        <th className="px-3.5 py-2.5">Row #</th>
                        <th className="px-3.5 py-2.5">Email</th>
                        <th className="px-3 py-2.5 text-right">Slots</th>
                        <th className="px-3.5 py-2.5">Customer Names</th>
                        <th className="px-3.5 py-2.5">Status</th>
                        <th className="px-3.5 py-2.5">Details / Errors</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#1A202B]">
                      {paginatedPreviewRows.map((row) => {
                        const statusColor =
                          row.action === 'error'
                            ? 'text-red-400'
                            : row.action === 'skip'
                            ? 'text-slate-400'
                            : row.action === 'update'
                            ? 'text-sky-400'
                            : 'text-emerald-400';

                        const statusText =
                          row.action === 'error'
                            ? 'Invalid'
                            : row.action === 'skip'
                            ? 'Skip Duplicate'
                            : row.action === 'update'
                            ? 'Update'
                            : 'Import';

                        const detailText =
                          row.errors.length > 0
                            ? row.errors.join(' · ')
                            : row.potentialSlotConflicts.length > 0
                            ? `${row.potentialSlotConflicts.length} slot conflict(s) (${
                                allowSlotOverwrite ? 'will overwrite' : 'preserved'
                              })`
                            : row.isDuplicateInGame && conflictPolicy === 'skip'
                            ? 'Existing account skipped'
                            : 'Ready';

                        return (
                          <tr key={row.rowNumber} className="hover:bg-[#141820]">
                            <td className="px-3.5 py-2.5 font-mono tabular-nums text-slate-400">
                              {row.rowNumber}
                            </td>
                            <td className="px-3.5 py-2.5 font-mono text-slate-200 whitespace-nowrap">
                              {row.email || '—'}
                            </td>
                            <td className="px-3.5 py-2.5 text-right font-mono tabular-nums text-slate-300">
                              {row.occupiedSlotsCount}/6
                            </td>
                            <td className="px-3.5 py-2.5 text-slate-300 max-w-[260px] truncate">
                              {row.customerNames.length > 0
                                ? row.customerNames.join(', ')
                                : 'No slots'}
                            </td>
                            <td className={`px-3.5 py-2.5 font-medium whitespace-nowrap ${statusColor}`}>
                              {statusText}
                            </td>
                            <td className="px-3.5 py-2.5 text-slate-400">{detailText}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <Pagination
                  page={previewPage}
                  pageSize={previewPageSize}
                  totalItems={parsedDoc.rows.length}
                  onPageChange={setPreviewPage}
                  onPageSizeChange={setPreviewPageSize}
                />
              </div>
            </div>
          ) : null}

          {/* Batch Import Progress */}
          {isImporting && progress ? (
            <div className="space-y-2 rounded-xl border border-[#222834] bg-[#0B0E13] p-4">
              <div className="flex items-center justify-between text-xs text-slate-300">
                <span>
                  Encrypting & importing batch {progress.batchIndex} of {progress.totalBatches}...
                </span>
                <span className="font-mono tabular-nums">
                  {progress.processed} / {progress.total} ({progressPct}%)
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[#181D27]">
                <div
                  className="h-full bg-emerald-500 transition-all duration-200"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          ) : null}

          {/* Post-Import Summary Report */}
          {importSummary ? (
            <div className="space-y-4 rounded-xl border border-emerald-500/30 bg-[#0B0E13] p-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-400">
                    <CheckCircle2 className="h-4 w-4" />
                  </div>
                  <div>
                    <h3 className="font-display text-base font-semibold text-slate-100">
                      CSV Import Summary — {selectedGame?.name}
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-400">
                      Temporary CSV credentials cleared from browser memory. Audit logs updated.
                    </p>
                  </div>
                </div>

                {hasErrorReportRows ? (
                  <button
                    type="button"
                    onClick={() =>
                      downloadCsvErrorReport(
                        importSummary.results,
                        selectedGame?.slug ?? 'game'
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#262D3A] bg-[#161A22] px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-[#1E2430] whitespace-nowrap"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Download CSV Error Report</span>
                  </button>
                ) : null}
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
                <div className="rounded-lg border border-[#222834] bg-[#11141A] p-3">
                  <p className="text-[11px] text-slate-400">Processed</p>
                  <p className="mt-1 font-mono text-base font-semibold tabular-nums text-slate-100">
                    {importSummary.totalProcessed}
                  </p>
                </div>
                <div className="rounded-lg border border-[#222834] bg-[#11141A] p-3">
                  <p className="text-[11px] text-slate-400">Imported</p>
                  <p className="mt-1 font-mono text-base font-semibold tabular-nums text-emerald-400">
                    {importSummary.importedCount}
                  </p>
                </div>
                <div className="rounded-lg border border-[#222834] bg-[#11141A] p-3">
                  <p className="text-[11px] text-slate-400">Updated</p>
                  <p className="mt-1 font-mono text-base font-semibold tabular-nums text-sky-400">
                    {importSummary.updatedCount}
                  </p>
                </div>
                <div className="rounded-lg border border-[#222834] bg-[#11141A] p-3">
                  <p className="text-[11px] text-slate-400">Skipped</p>
                  <p className="mt-1 font-mono text-base font-semibold tabular-nums text-slate-300">
                    {importSummary.skippedCount}
                  </p>
                </div>
                <div className="rounded-lg border border-[#222834] bg-[#11141A] p-3">
                  <p className="text-[11px] text-slate-400">Failed</p>
                  <p className="mt-1 font-mono text-base font-semibold tabular-nums text-red-400">
                    {importSummary.failedCount}
                  </p>
                </div>
                <div className="rounded-lg border border-[#222834] bg-[#11141A] p-3">
                  <p className="text-[11px] text-slate-400">Slots Assigned</p>
                  <p className="mt-1 font-mono text-base font-semibold tabular-nums text-emerald-300">
                    {importSummary.assignmentsCreatedCount}
                  </p>
                </div>
                <div className="rounded-lg border border-[#222834] bg-[#11141A] p-3">
                  <p className="text-[11px] text-slate-400">Slot Conflicts</p>
                  <p className="mt-1 font-mono text-base font-semibold tabular-nums text-amber-400">
                    {importSummary.slotConflicts.length}
                  </p>
                </div>
              </div>

              {importSummary.slotConflicts.length > 0 ? (
                <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3.5 text-xs">
                  <p className="font-medium text-amber-300">
                    Preserved Slot Conflicts ({importSummary.slotConflicts.length})
                  </p>
                  <div className="mt-2 max-h-40 space-y-1.5 overflow-y-auto">
                    {importSummary.slotConflicts.map((c, idx) => (
                      <div
                        key={`${c.rowNumber}-${c.slotKey}-${idx}`}
                        className="flex flex-wrap items-center justify-between gap-2 text-slate-300"
                      >
                        <span className="font-mono">
                          Row {c.rowNumber} · {c.email} ({c.platform} {c.accountType})
                        </span>
                        <span>
                          Kept <strong className="text-slate-100">{c.existingCustomer}</strong>{' '}
                          (skipped {c.incomingCustomer})
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#1F2530] px-6 py-4">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Lock className="h-3.5 w-3.5 text-emerald-400" />
            <span>Credentials encrypted server-side; never persisted in browser storage.</span>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              disabled={isImporting}
              className="rounded-lg border border-[#262D3A] px-4 py-2 text-sm font-medium text-slate-300 transition-colors hover:bg-[#1A202B] disabled:opacity-40 whitespace-nowrap"
            >
              {importSummary ? 'Done' : 'Cancel'}
            </button>

            {!importSummary ? (
              <button
                type="button"
                disabled={
                  isImporting ||
                  !parsedDoc ||
                  Boolean(parsedDoc.headersError) ||
                  parsedDoc.rows.length === 0 ||
                  (actionableCount === 0 && conflictPolicy !== 'error')
                }
                onClick={handleConfirmImport}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
              >
                {isImporting
                  ? 'Importing...'
                  : `Confirm & Import (${parsedDoc?.rows.length ?? 0} Rows)`}
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
