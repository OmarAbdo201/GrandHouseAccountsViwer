import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Gamepad2,
  Lock,
  Upload,
  X,
} from 'lucide-react';
import { useAccountsContext } from '../../context/AccountsContext';
import { useToast } from '../../context/ToastContext';
import { CsvImportProgress } from '../../services/csvService';
import { findGameByNormalizedName } from '../../services/gameService';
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
  extractGameNameFromFilename,
} from '../../utils/csvParser';
import { toGameSlug, validateGameName } from '../../utils/validators';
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
    title: 'Option A: Skip Existing Accounts (Safe Default)',
    description:
      'Leave existing accounts, credentials, and occupied slots untouched.',
  },
  {
    value: 'update',
    title: 'Option B: Update Existing Accounts',
    description:
      'Requires explicit confirmation. Updates credentials and fills empty slots.',
  },
  {
    value: 'error',
    title: 'Option C: Reject Existing Accounts',
    description:
      'Reject duplicate account emails and include them in the error report.',
  },
];

export function CsvImportModal({ isOpen, onClose }: CsvImportModalProps) {
  const {
    games,
    isSupabaseReady,
    getAccountsForGame,
    importCsvForGame,
  } = useAccountsContext();
  const { showToast } = useToast();

  const [fileName, setFileName] = useState('');
  const [detectedGameName, setDetectedGameName] = useState('');
  const [filenameError, setFilenameError] = useState<string | null>(null);
  const [targetGameAccounts, setTargetGameAccounts] = useState<GamingAccountWithMeta[]>([]);
  const [isLoadingTarget, setIsLoadingTarget] = useState(false);

  const [rawCsvText, setRawCsvText] = useState('');
  const [isDragging, setIsDragging] = useState(false);

  const [conflictPolicy, setConflictPolicy] = useState<CsvConflictPolicy>('skip');
  const [confirmUpdateExisting, setConfirmUpdateExisting] = useState(false);
  const [allowSlotOverwrite, setAllowSlotOverwrite] = useState(false);

  const [previewPage, setPreviewPage] = useState(1);
  const [previewPageSize, setPreviewPageSize] = useState(25);

  const [isImporting, setIsImporting] = useState(false);
  const [progress, setProgress] = useState<CsvImportProgress | null>(null);
  const [importSummary, setImportSummary] = useState<CsvImportSummary | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  const matchedExistingGame = useMemo(() => {
    if (!detectedGameName || filenameError) return null;
    return findGameByNormalizedName(games, detectedGameName);
  }, [games, detectedGameName, filenameError]);

  useEffect(() => {
    if (!isOpen) {
      setFileName('');
      setDetectedGameName('');
      setFilenameError(null);
      setRawCsvText('');
      setTargetGameAccounts([]);
      setConflictPolicy('skip');
      setConfirmUpdateExisting(false);
      setAllowSlotOverwrite(false);
      setProgress(null);
      setImportSummary(null);
      setImportError(null);
      setPreviewPage(1);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !matchedExistingGame || !isSupabaseReady) {
      setTargetGameAccounts([]);
      return;
    }

    let active = true;
    async function loadExistingAccounts() {
      setIsLoadingTarget(true);
      try {
        const list = await getAccountsForGame(matchedExistingGame!.id);
        if (active) setTargetGameAccounts(list);
      } catch (err) {
        if (active) {
          setTargetGameAccounts([]);
          setImportError(
            err instanceof Error
              ? err.message
              : 'Unable to check existing accounts in Supabase.'
          );
        }
      } finally {
        if (active) setIsLoadingTarget(false);
      }
    }

    loadExistingAccounts();
    return () => {
      active = false;
    };
  }, [isOpen, matchedExistingGame, isSupabaseReady, getAccountsForGame]);

  const parsedDoc: CsvParsedDocument | null = useMemo(() => {
    if (!rawCsvText || filenameError) return null;
    return buildCsvPreview(rawCsvText, targetGameAccounts, conflictPolicy);
  }, [rawCsvText, filenameError, targetGameAccounts, conflictPolicy]);

  useEffect(() => {
    setPreviewPage(1);
  }, [rawCsvText, detectedGameName, conflictPolicy]);

  const paginatedPreviewRows = useMemo(() => {
    if (!parsedDoc) return [];
    const start = (previewPage - 1) * previewPageSize;
    return parsedDoc.rows.slice(start, start + previewPageSize);
  }, [parsedDoc, previewPage, previewPageSize]);

  if (!isOpen) return null;

  async function handleFileSelected(file: File | null | undefined) {
    if (!file) return;
    setImportSummary(null);
    setImportError(null);
    setFilenameError(null);
    setConfirmUpdateExisting(false);
    setAllowSlotOverwrite(false);

    if (!file.name.toLowerCase().endsWith('.csv') && file.type !== 'text/csv') {
      setImportError('Please select a valid .csv file named after the target game (e.g. FC27.csv).');
      return;
    }

    const extractedName = extractGameNameFromFilename(file.name);
    const nameValidation = validateGameName(extractedName);
    setFileName(file.name);
    setDetectedGameName(extractedName);

    if (nameValidation) {
      setFilenameError(
        `Invalid game name detected from "${file.name}": ${nameValidation}`
      );
      setRawCsvText('');
      return;
    }

    try {
      const text = await file.text();
      setRawCsvText(text);
    } catch {
      setImportError('Failed to read the selected CSV file.');
    }
  }

  async function handleConfirmImport() {
    if (
      !parsedDoc ||
      parsedDoc.headersError ||
      parsedDoc.rows.length === 0 ||
      !detectedGameName ||
      filenameError ||
      !isSupabaseReady
    ) {
      return;
    }

    if (conflictPolicy === 'update' && !confirmUpdateExisting) {
      setImportError(
        'Please explicitly confirm updating existing accounts before continuing.'
      );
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
        gameName: detectedGameName,
        rows: parsedDoc.rows,
        conflictPolicy,
        allowSlotOverwrite: conflictPolicy === 'update' && allowSlotOverwrite,
        onProgress: setProgress,
      });

      // Clear temporary CSV plaintext credentials from UI state immediately
      setRawCsvText('');
      setConfirmUpdateExisting(false);
      setAllowSlotOverwrite(false);
      setImportSummary(summary);

      showToast({
        variant:
          summary.failedCount > 0 || summary.rejectedCount > 0
            ? 'warning'
            : 'success',
        title: `CSV import completed (${summary.game.name})`,
        description: `${summary.importedCount} imported, ${summary.assignmentsCreatedCount} assignments, ${summary.skippedCount} skipped, ${summary.rejectedCount} rejected.`,
      });
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : 'Bulk CSV import failed.'
      );
    } finally {
      setIsImporting(false);
    }
  }

  const actionableCount = parsedDoc
    ? parsedDoc.summary.willImportCount + parsedDoc.summary.willUpdateCount
    : 0;

  const requiresUpdateConfirmation =
    conflictPolicy === 'update' &&
    Boolean(parsedDoc && parsedDoc.summary.willUpdateCount > 0) &&
    !confirmUpdateExisting;

  const hasErrorReportRows = Boolean(
    importSummary &&
      (importSummary.failedCount > 0 ||
        importSummary.rejectedCount > 0 ||
        importSummary.slotConflicts.length > 0)
  );

  const errorAndRejectedRows = importSummary
    ? importSummary.results.filter(
        (r) => r.status === 'error' || r.status === 'rejected'
      )
    : [];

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
            <h2
              id="csv-import-title"
              className="font-display text-lg font-semibold text-slate-100"
            >
              Import Game Accounts from CSV
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Game name is detected automatically from the CSV filename (e.g.{' '}
              <span className="font-mono text-slate-300">FC27.csv</span> →{' '}
              <span className="text-slate-200">FC27</span>) and encrypted server-side before saving to Supabase.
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
          {!isSupabaseReady ? (
            <div className="rounded-lg border border-red-500/35 bg-red-500/10 px-4 py-3 text-xs text-red-300">
              Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to import CSV files.
            </div>
          ) : null}

          {/* Template & Filename Detection Bar */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#222834] bg-[#0B0E13] p-4">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-400">
                <Gamepad2 className="h-4 w-4" />
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Automatic Filename-to-Game Detection
                </p>
                {fileName && detectedGameName && !filenameError ? (
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono text-slate-300">{fileName}</span>
                    <span className="text-slate-500">→</span>
                    <span className="font-semibold text-emerald-300">
                      {detectedGameName}
                    </span>
                    <span className="font-mono text-[11px] text-slate-500">
                      (slug: {toGameSlug(detectedGameName)})
                    </span>
                    <span className="text-slate-500">·</span>
                    {matchedExistingGame ? (
                      <span className="text-sky-300">
                        Matched existing game ({matchedExistingGame.name})
                        {isLoadingTarget ? ' · checking accounts...' : ''}
                      </span>
                    ) : (
                      <span className="text-emerald-400">
                        New game (will be created automatically on confirmation)
                      </span>
                    )}
                  </div>
                ) : (
                  <p className="mt-1 text-xs text-slate-400">
                    Upload a 9-column UTF-8 CSV file named after its game (for example:{' '}
                    <span className="font-mono text-slate-300">FC27.csv</span>,{' '}
                    <span className="font-mono text-slate-300">GTA VI.csv</span>,{' '}
                    <span className="font-mono text-slate-300">PES19.csv</span>).
                  </p>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={downloadCsvTemplate}
              className="inline-flex items-center gap-2 rounded-lg border border-[#262D3A] bg-[#161A22] px-4 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-[#1E2430] whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download 9-Column Template</span>
            </button>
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
                Drag and drop a game CSV file here, or browse
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Supports UTF-8 BOM, Arabic customer names, quoted fields with commas, and Windows/Unix line endings.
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

              {fileName && parsedDoc && !filenameError ? (
                <p className="mt-3 font-mono text-xs text-emerald-300 tabular-nums">
                  {fileName} · Detected game: {detectedGameName} ·{' '}
                  {parsedDoc.summary.totalRows} data rows
                </p>
              ) : null}
            </div>
          ) : null}

          {filenameError ? (
            <div className="rounded-lg border border-red-500/35 bg-red-500/10 px-4 py-3 text-xs text-red-300">
              {filenameError}
            </div>
          ) : null}

          {/* Duplicate Conflict Policy Selector */}
          {parsedDoc && !parsedDoc.headersError && !importSummary ? (
            <div className="space-y-3 rounded-xl border border-[#222834] bg-[#0B0E13] p-4">
              <span className="block text-xs font-semibold uppercase tracking-wider text-slate-400">
                Duplicate & Conflict Handling Policy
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
                        setConfirmUpdateExisting(false);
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
                      <p className="mt-1 text-[11px] text-slate-400">
                        {opt.description}
                      </p>
                    </button>
                  );
                })}
              </div>

              {conflictPolicy === 'update' &&
              parsedDoc.summary.willUpdateCount > 0 ? (
                <div className="space-y-2.5 rounded-lg border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-200">
                  <label className="flex cursor-pointer items-start gap-2 text-slate-100">
                    <input
                      type="checkbox"
                      checked={confirmUpdateExisting}
                      disabled={isImporting}
                      onChange={(e) => setConfirmUpdateExisting(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-[#333C4B] bg-[#0B0E13] accent-amber-500"
                    />
                    <span>
                      I confirm updating credentials and empty slots on{' '}
                      <strong>{parsedDoc.summary.willUpdateCount}</strong> existing{' '}
                      {parsedDoc.summary.willUpdateCount === 1
                        ? 'account'
                        : 'accounts'}{' '}
                      in {matchedExistingGame?.name ?? detectedGameName}.
                    </span>
                  </label>

                  {parsedDoc.summary.potentialSlotConflictsCount > 0 ? (
                    <label className="flex cursor-pointer items-start gap-2 text-slate-200">
                      <input
                        type="checkbox"
                        checked={allowSlotOverwrite}
                        disabled={isImporting}
                        onChange={(e) => setAllowSlotOverwrite(e.target.checked)}
                        className="mt-0.5 h-4 w-4 rounded border-[#333C4B] bg-[#0B0E13] accent-amber-500"
                      />
                      <span>
                        Also overwrite{' '}
                        <strong>
                          {parsedDoc.summary.potentialSlotConflictsCount}
                        </strong>{' '}
                        conflicting occupied slots (unchecked preserves existing customers and reports conflicts).
                      </span>
                    </label>
                  ) : null}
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

          {/* Validation Summary, Warnings & Preview Table */}
          {parsedDoc && !parsedDoc.headersError && !importSummary ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                <div className="rounded-lg border border-[#222834] bg-[#0B0E13] px-3.5 py-2.5">
                  <p className="text-[11px] text-slate-400">Will Import</p>
                  <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-emerald-400">
                    {parsedDoc.summary.willImportCount}
                  </p>
                </div>
                <div className="rounded-lg border border-[#222834] bg-[#0B0E13] px-3.5 py-2.5">
                  <p className="text-[11px] text-slate-400">Will Update</p>
                  <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-sky-400">
                    {parsedDoc.summary.willUpdateCount}
                  </p>
                </div>
                <div className="rounded-lg border border-[#222834] bg-[#0B0E13] px-3.5 py-2.5">
                  <p className="text-[11px] text-slate-400">Will Skip</p>
                  <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-300">
                    {parsedDoc.summary.willSkipCount}
                  </p>
                </div>
                <div className="rounded-lg border border-[#222834] bg-[#0B0E13] px-3.5 py-2.5">
                  <p className="text-[11px] text-slate-400">Will Reject</p>
                  <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-red-400">
                    {parsedDoc.summary.willRejectCount}
                  </p>
                </div>
                <div className="rounded-lg border border-[#222834] bg-[#0B0E13] px-3.5 py-2.5">
                  <p className="text-[11px] text-slate-400">Assignments</p>
                  <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-emerald-300">
                    {parsedDoc.summary.assignmentsToCreateCount}
                  </p>
                </div>
              </div>

              {parsedDoc.summary.duplicateCustomerWarnings.length > 0 ? (
                <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 px-4 py-3 text-xs text-amber-200">
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                    <div>
                      <p className="font-medium">
                        Duplicate customer names detected (will be normalized and linked to the same customer record):
                      </p>
                      <p className="mt-1 text-slate-300">
                        {parsedDoc.summary.duplicateCustomerWarnings
                          .slice(0, 6)
                          .map(
                            (w) =>
                              `${w.displayName} (${w.occurrences} slots across rows ${w.rowNumbers.join(', ')})`
                          )
                          .join(' · ')}
                        {parsedDoc.summary.duplicateCustomerWarnings.length > 6
                          ? ` · +${parsedDoc.summary.duplicateCustomerWarnings.length - 6} more`
                          : ''}
                      </p>
                    </div>
                  </div>
                </div>
              ) : null}

              <div className="overflow-hidden rounded-xl border border-[#222834] bg-[#0B0E13]">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#1F2530] bg-[#11141A] text-slate-400">
                        <th className="px-3.5 py-2.5">Row #</th>
                        <th className="px-3.5 py-2.5">Email</th>
                        <th className="px-3 py-2.5 text-right">Slots</th>
                        <th className="px-3.5 py-2.5">Customer Names</th>
                        <th className="px-3.5 py-2.5">Action</th>
                        <th className="px-3.5 py-2.5">Validation / Warnings</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#1A202B]">
                      {paginatedPreviewRows.map((row) => {
                        const statusColor =
                          row.action === 'reject'
                            ? 'text-red-400'
                            : row.action === 'skip'
                            ? 'text-slate-400'
                            : row.action === 'update'
                            ? 'text-sky-400'
                            : 'text-emerald-400';

                        const statusText =
                          row.action === 'reject'
                            ? 'Reject'
                            : row.action === 'skip'
                            ? 'Skip Existing'
                            : row.action === 'update'
                            ? 'Update'
                            : 'Import';

                        const detailParts: string[] = [];
                        if (row.errors.length > 0) {
                          detailParts.push(row.errors.join(' · '));
                        }
                        if (row.potentialSlotConflicts.length > 0) {
                          detailParts.push(
                            `${row.potentialSlotConflicts.length} slot conflict(s) (${
                              allowSlotOverwrite ? 'will overwrite' : 'preserved'
                            })`
                          );
                        }
                        if (row.warnings.length > 0) {
                          detailParts.push(row.warnings.join(' · '));
                        }
                        if (
                          detailParts.length === 0 &&
                          row.isDuplicateInGame &&
                          conflictPolicy === 'skip'
                        ) {
                          detailParts.push('Existing account skipped safely');
                        }
                        if (detailParts.length === 0) {
                          detailParts.push('Ready');
                        }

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
                            <td className="max-w-[260px] truncate px-3.5 py-2.5 text-slate-300">
                              {row.customerNames.length > 0
                                ? row.customerNames.join(', ')
                                : 'No slots'}
                            </td>
                            <td
                              className={`px-3.5 py-2.5 font-medium whitespace-nowrap ${statusColor}`}
                            >
                              {statusText}
                            </td>
                            <td className="px-3.5 py-2.5 text-slate-400">
                              {detailParts.join(' · ')}
                            </td>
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
                  Encrypting credentials & importing {detectedGameName} batch{' '}
                  {progress.batchIndex} of {progress.totalBatches}...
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
                      CSV Import Summary — {importSummary.game.name}
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-400">
                      {importSummary.gameCreated
                        ? 'New game created automatically in Supabase. '
                        : 'Imported into existing game in Supabase. '}
                      Temporary CSV credentials cleared from browser memory; audit trail updated.
                    </p>
                  </div>
                </div>

                {hasErrorReportRows ? (
                  <button
                    type="button"
                    onClick={() =>
                      downloadCsvErrorReport(
                        importSummary.results,
                        importSummary.game.slug
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#262D3A] bg-[#161A22] px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-[#1E2430] whitespace-nowrap"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Download Error Report</span>
                  </button>
                ) : null}
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-7">
                <div className="rounded-lg border border-[#222834] bg-[#11141A] p-3">
                  <p className="text-[11px] text-slate-400">Imported Accounts</p>
                  <p className="mt-1 font-mono text-base font-semibold tabular-nums text-emerald-400">
                    {importSummary.importedCount}
                  </p>
                </div>
                <div className="rounded-lg border border-[#222834] bg-[#11141A] p-3">
                  <p className="text-[11px] text-slate-400">Updated Accounts</p>
                  <p className="mt-1 font-mono text-base font-semibold tabular-nums text-sky-400">
                    {importSummary.updatedCount}
                  </p>
                </div>
                <div className="rounded-lg border border-[#222834] bg-[#11141A] p-3">
                  <p className="text-[11px] text-slate-400">Created Customers</p>
                  <p className="mt-1 font-mono text-base font-semibold tabular-nums text-emerald-300">
                    {importSummary.createdCustomersCount}
                  </p>
                </div>
                <div className="rounded-lg border border-[#222834] bg-[#11141A] p-3">
                  <p className="text-[11px] text-slate-400">Created Assignments</p>
                  <p className="mt-1 font-mono text-base font-semibold tabular-nums text-emerald-300">
                    {importSummary.assignmentsCreatedCount}
                  </p>
                </div>
                <div className="rounded-lg border border-[#222834] bg-[#11141A] p-3">
                  <p className="text-[11px] text-slate-400">Skipped Accounts</p>
                  <p className="mt-1 font-mono text-base font-semibold tabular-nums text-slate-300">
                    {importSummary.skippedCount}
                  </p>
                </div>
                <div className="rounded-lg border border-[#222834] bg-[#11141A] p-3">
                  <p className="text-[11px] text-slate-400">Rejected Rows</p>
                  <p className="mt-1 font-mono text-base font-semibold tabular-nums text-amber-400">
                    {importSummary.rejectedCount}
                  </p>
                </div>
                <div className="rounded-lg border border-[#222834] bg-[#11141A] p-3">
                  <p className="text-[11px] text-slate-400">Failed Rows</p>
                  <p className="mt-1 font-mono text-base font-semibold tabular-nums text-red-400">
                    {importSummary.failedCount}
                  </p>
                </div>
              </div>

              {errorAndRejectedRows.length > 0 ? (
                <div className="rounded-lg border border-red-500/30 bg-red-500/5 p-3.5 text-xs">
                  <p className="font-medium text-red-300">
                    Rejected & Failed Rows ({errorAndRejectedRows.length})
                  </p>
                  <div className="mt-2 max-h-40 space-y-1.5 overflow-y-auto">
                    {errorAndRejectedRows.map((row) => (
                      <div
                        key={`err-${row.rowNumber}-${row.email}`}
                        className="flex flex-wrap items-center justify-between gap-2 text-slate-300"
                      >
                        <span className="font-mono">
                          Row {row.rowNumber} · {row.email || '(missing email)'}
                        </span>
                        <span className="text-red-300">
                          {row.reason || 'Row validation or transaction failed'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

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
                          Kept{' '}
                          <strong className="text-slate-100">
                            {c.existingCustomer}
                          </strong>{' '}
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
            <span>
              Credentials encrypted server-side; never logged or saved in browser storage.
            </span>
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
                  !isSupabaseReady ||
                  isImporting ||
                  isLoadingTarget ||
                  Boolean(filenameError) ||
                  !detectedGameName ||
                  !parsedDoc ||
                  Boolean(parsedDoc.headersError) ||
                  parsedDoc.rows.length === 0 ||
                  requiresUpdateConfirmation ||
                  actionableCount === 0
                }
                onClick={handleConfirmImport}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
              >
                {isImporting
                  ? 'Importing...'
                  : `Confirm & Import to ${detectedGameName || 'Game'} (${actionableCount} Row${actionableCount === 1 ? '' : 's'})`}
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
