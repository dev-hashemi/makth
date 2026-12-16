import React, { useState, useRef, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Upload, X } from 'lucide-react';
import { WaitMark } from '@components/common';
import { ModalPortal } from '@components/common/ModalPortal';
import { useOptionalTheme } from '@/contexts/ThemeContext';
import { formatNumber, type AppLanguage } from '@utils/localeFormat';
import {
  prepareImportFiles,
  previewImport,
  runImport,
  type ImportOptions,
  type ImportSummary,
  type PreparedImport,
} from '@/services/portabilityService';

interface ImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImported?: () => void;
}

type ModalPhase = 'select' | 'preparing' | 'preview' | 'importing' | 'done';

const SOURCE_LABELS: Record<string, string> = {
  markdown: 'Markdown',
  text: 'Plain text',
  notion: 'Notion',
  google_keep: 'Google Keep',
  day_one: 'Day One',
  makth_json: 'makth backup',
};

export const ImportModal: React.FC<ImportModalProps> = ({
  isOpen,
  onClose,
  onImported,
}) => {
  const { t, i18n } = useTranslation();
  const theme = useOptionalTheme();
  const language: AppLanguage = theme?.language ?? (i18n.language === 'fa' ? 'fa' : 'en');

  const [phase, setPhase] = useState<ModalPhase>('select');
  const [prepared, setPrepared] = useState<PreparedImport | null>(null);
  const [summary, setSummary] = useState<ImportSummary | null>(null);
  const [options, setOptions] = useState<ImportOptions>({
    includeNotionCsv: false,
    skipArchived: false,
  });
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [error, setError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  const resetState = useCallback(() => {
    setPhase('select');
    setPrepared(null);
    setSummary(null);
    setOptions({ includeNotionCsv: false, skipArchived: false });
    setProgress({ done: 0, total: 0 });
    setError(null);
    setIsDragging(false);
  }, []);

  useEffect(() => {
    if (!isOpen) {
      resetState();
    }
  }, [isOpen, resetState]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && phase !== 'importing' && phase !== 'preparing') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, phase, onClose]);

  const runPreview = useCallback(async (prep: PreparedImport, nextOptions: ImportOptions) => {
    setPhase('preparing');
    setError(null);
    try {
      const preview = await previewImport(prep, nextOptions);
      setSummary(preview);
      setPhase('preview');
    } catch (err) {
      setError(err instanceof Error ? err.message : t('Could not inspect the selected files.'));
      setPhase('select');
    }
  }, [t]);

  const handleFilesSelected = useCallback(async (fileList: FileList | File[] | null) => {
    const rawFiles = fileList ? Array.from(fileList) : [];
    if (rawFiles.length === 0) return;
    setPhase('preparing');
    setError(null);
    try {
      const prep = await prepareImportFiles(rawFiles);
      if (prep.totalFiles === 0) {
        setError(t('No supported text, Markdown, JSON, or ZIP note files were found.'));
        setPhase('select');
        return;
      }
      setPrepared(prep);
      await runPreview(prep, options);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('Could not read the selected files.'));
      setPhase('select');
    }
  }, [options, runPreview, t]);

  const handleOptionChange = (key: keyof ImportOptions, checked: boolean) => {
    const next = { ...options, [key]: checked };
    setOptions(next);
    if (prepared) {
      void runPreview(prepared, next);
    }
  };

  const handleConfirmImport = async () => {
    if (!prepared) return;
    setPhase('importing');
    setProgress({ done: 0, total: prepared.totalFiles });
    setError(null);
    try {
      const res = await runImport(prepared, options, (done, total) => {
        setProgress({ done, total });
      });
      setSummary(res);
      setPhase('done');
      if (res.createdCount > 0) {
        onImported?.();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('Import failed. Please try again.'));
      setPhase('preview');
    }
  };

  if (!isOpen) return null;

  const busy = phase === 'preparing' || phase === 'importing';
  const sourcesText = (summary?.detectedSources ?? [])
    .map((s) => t(SOURCE_LABELS[s] || s))
    .join(language === 'fa' ? '، ' : ', ');

  const formatEntriesCount = (count: number) =>
    `${formatNumber(count, language)} ${t(count === 1 ? 'entry' : 'entries')}`;

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby="import-modal-title"
      >
        <div
          className="fixed inset-0 bg-scrim makth-scrim-in"
          onClick={() => { if (!busy) onClose(); }}
        />
        <div
          className="bg-paper text-ink border border-line rounded-sheet max-w-lg w-full max-h-[88vh] overflow-y-auto p-6 sm:p-7 relative z-10 makth-modal-in"
          onClick={(e) => e.stopPropagation()}
        >
        <button
          type="button"
          onClick={onClose}
          disabled={busy}
          aria-label={t('Close')}
          className="absolute top-4 end-4 w-[44px] h-[44px] inline-flex items-center justify-center rounded-control text-muted-ink hover:text-ink hover:bg-panel transition-colors bg-transparent border-0 cursor-pointer disabled:opacity-40"
        >
          <X className="w-5 h-5" aria-hidden="true" />
        </button>

        <h2 id="import-modal-title" className="text-[20px] font-semibold text-ink m-0 pe-10">
          {t('Bring your notes')}
        </h2>
        <p className="text-[14px] text-muted-ink leading-[var(--lh-ui,1.6)] mt-2 mb-5">
          {t('Import Markdown, plain text, Notion (.zip), Google Keep Takeout (.json or .zip), Day One (.json or .zip), or makth backups. Original dates and tags stay intact; attachments remain as text notes.')}
        </p>

        {error && (
          <p role="alert" className="text-[13px] text-danger bg-panel border border-line rounded-control px-3 py-2.5 mb-4">
            {error}
          </p>
        )}

        {phase === 'select' && (
          <div>
            <div
              onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                void handleFilesSelected(e.dataTransfer.files);
              }}
              className={`border border-dashed rounded-menu p-6 text-center transition-colors ${
                isDragging ? 'border-ink bg-panel' : 'border-control bg-panel/40'
              }`}
            >
              <Upload className="w-6 h-6 text-muted-ink mx-auto mb-3" strokeWidth={1.75} aria-hidden="true" />
              <p className="text-[15px] text-ink m-0 mb-1">
                {t('Drop your files or ZIP archive here')}
              </p>
              <p className="text-[13px] text-muted-ink m-0 mb-4 leading-[var(--lh-ui,1.5)]">
                {t('Large ZIPs are filtered on your device to skip photos and videos before upload.')}
              </p>

              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="btn-primary min-h-[44px] px-4 text-[14px] font-medium cursor-pointer"
                >
                  {t('Choose files or ZIP')}
                </button>
                <button
                  type="button"
                  onClick={() => folderInputRef.current?.click()}
                  className="min-h-[44px] px-4 text-[14px] rounded-control bg-transparent border border-control text-ink hover:bg-panel transition-colors cursor-pointer"
                >
                  {t('Choose folder')}
                </button>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".md,.markdown,.txt,.json,.zip,.csv"
                onChange={(e) => {
                  void handleFilesSelected(e.target.files);
                  e.target.value = '';
                }}
                className="hidden"
              />
              <input
                ref={folderInputRef}
                type="file"
                multiple
                {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
                onChange={(e) => {
                  void handleFilesSelected(e.target.files);
                  e.target.value = '';
                }}
                className="hidden"
              />
            </div>
          </div>
        )}

        {phase === 'preparing' && (
          <div className="py-10 flex flex-col items-center gap-3 text-center">
            <WaitMark size={24} label={t('Reading your notes...')} />
            <p className="text-[14px] text-muted-ink m-0">{t('Reading dates and structure...')}</p>
          </div>
        )}

        {phase === 'preview' && summary && (
          <div className="space-y-4">
            <div className="border-t border-b border-line py-4 space-y-2 text-[14px]">
              {sourcesText && (
                <div className="flex justify-between gap-4">
                  <span className="text-muted-ink">{t('Detected format')}</span>
                  <span className="text-ink font-medium text-end"><bdi>{sourcesText}</bdi></span>
                </div>
              )}
              <div className="flex justify-between gap-4">
                <span className="text-muted-ink">{t('Ready to import')}</span>
                <span className="text-ink font-medium">
                  {formatEntriesCount(summary.createdCount)}
                </span>
              </div>
              {summary.undatedCount > 0 && (
                <div className="flex justify-between gap-4">
                  <span className="text-muted-ink">{t('No date found (uses today)')}</span>
                  <span className="text-muted-ink">{formatNumber(summary.undatedCount, language)}</span>
                </div>
              )}
              {summary.skippedDuplicateCount > 0 && (
                <div className="flex justify-between gap-4">
                  <span className="text-muted-ink">{t('Already in your journal')}</span>
                  <span className="text-muted-ink">{formatNumber(summary.skippedDuplicateCount, language)}</span>
                </div>
              )}
              {(prepared?.skippedMediaCount ?? 0) > 0 && (
                <div className="flex justify-between gap-4">
                  <span className="text-muted-ink">{t('Non-text attachments skipped')}</span>
                  <span className="text-muted-ink">{formatNumber(prepared?.skippedMediaCount ?? 0, language)}</span>
                </div>
              )}
              {summary.failedCount > 0 && (
                <div className="flex justify-between gap-4">
                  <span className="text-danger">{t('Unreadable files')}</span>
                  <span className="text-danger">{formatNumber(summary.failedCount, language)}</span>
                </div>
              )}
            </div>

            {(prepared?.hasCsvFiles || prepared?.hasKeepJson) && (
              <div className="space-y-2">
                {prepared?.hasCsvFiles && (
                  <label className="flex items-center gap-2.5 min-h-[36px] text-[14px] text-ink cursor-pointer">
                    <input
                      type="checkbox"
                      checked={options.includeNotionCsv}
                      onChange={(e) => handleOptionChange('includeNotionCsv', e.target.checked)}
                      className="w-4 h-4 accent-current"
                    />
                    <span>{t('Include Notion CSV database tables')}</span>
                  </label>
                )}
                {prepared?.hasKeepJson && (
                  <label className="flex items-center gap-2.5 min-h-[36px] text-[14px] text-ink cursor-pointer">
                    <input
                      type="checkbox"
                      checked={options.skipArchived}
                      onChange={(e) => handleOptionChange('skipArchived', e.target.checked)}
                      className="w-4 h-4 accent-current"
                    />
                    <span>{t('Skip archived Google Keep notes')}</span>
                  </label>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={resetState}
                className="min-h-[44px] px-4 text-[14px] rounded-control bg-transparent border border-control text-ink hover:bg-panel transition-colors cursor-pointer"
              >
                {t('Choose different files')}
              </button>
              <button
                type="button"
                disabled={summary.createdCount === 0}
                onClick={handleConfirmImport}
                className="btn-primary min-h-[44px] px-5 text-[14px] font-medium cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {t('import.buttonCount', {
                  count: formatNumber(summary.createdCount, language),
                  unit: t(summary.createdCount === 1 ? 'entry' : 'entries'),
                })}
              </button>
            </div>
          </div>
        )}

        {phase === 'importing' && (
          <div className="py-10 flex flex-col items-center gap-3 text-center">
            <WaitMark size={24} label={t('Importing notes...')} />
            <p className="text-[14px] text-ink m-0">
              {t('import.importingFilesProgress', {
                done: formatNumber(progress.done, language),
                total: formatNumber(progress.total, language),
                unit: t(progress.total === 1 ? 'file' : 'files'),
              })}
            </p>
            <p className="text-[13px] text-muted-ink m-0">
              {t('Your writing is saved silently without flooding Echo suggestions.')}
            </p>
          </div>
        )}

        {phase === 'done' && summary && (
          <div className="space-y-4">
            <div className="border-t border-b border-line py-4 space-y-1.5">
              <p className="text-[15px] text-ink font-medium m-0">
                {t('import.addedCount', {
                  count: formatNumber(summary.createdCount, language),
                  unit: t(summary.createdCount === 1 ? 'entry' : 'entries'),
                })}
              </p>
              {summary.skippedDuplicateCount > 0 && (
                <p className="text-[13px] text-muted-ink m-0">
                  {t('import.skippedCount', {
                    count: formatNumber(summary.skippedDuplicateCount, language),
                    unit: t(summary.skippedDuplicateCount === 1 ? 'entry' : 'entries'),
                  })}
                </p>
              )}
              {summary.failedCount > 0 && (
                <p className="text-[13px] text-danger m-0">
                  {t('import.unreadableCount', {
                    count: formatNumber(summary.failedCount, language),
                    unit: t(summary.failedCount === 1 ? 'file' : 'files'),
                  })}
                </p>
              )}
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="btn-primary min-h-[44px] px-5 text-[14px] font-medium cursor-pointer"
              >
                {t('Done')}
              </button>
            </div>
          </div>
        )}
        </div>
      </div>
    </ModalPortal>
  );
};
