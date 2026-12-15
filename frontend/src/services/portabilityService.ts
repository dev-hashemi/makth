import { api } from '@utils/api';
import { importResponseSchema, type ImportResponse } from '@/types/schemas';
import { getUnsyncedEntries } from '@utils/offlineStorage';
import { syncUnsyncedEntries } from '@/services/syncService';
import {
  extractTextFilesFromZip,
  isIgnoredImportPath,
  isSupportedTextFilename,
} from '@utils/zipReader';

const MAX_BATCH_FILES = 80;
const MAX_BATCH_BYTES = 4 * 1024 * 1024; // 4 MB keeps multipart payloads well under Nginx's 10 MB cap

export interface ImportBatch {
  files: File[];
  mtimes: Record<string, number>;
}

export interface PreparedImport {
  batches: ImportBatch[];
  totalFiles: number;
  skippedMediaCount: number;
  hasCsvFiles: boolean;
  hasKeepJson: boolean;
}

export interface ImportOptions {
  includeNotionCsv: boolean;
  skipArchived: boolean;
}

export interface ImportSummary {
  detectedSources: string[];
  totalFiles: number;
  createdCount: number;
  skippedDuplicateCount: number;
  skippedEmptyCount: number;
  failedCount: number;
  undatedCount: number;
  items: ImportResponse['items'];
}

function getRelativeName(file: File): string {
  const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath;
  return rel && rel.length > 0 ? rel : file.name;
}

export async function prepareImportFiles(rawFiles: File[]): Promise<PreparedImport> {
  const textFiles: File[] = [];
  let skippedMediaCount = 0;

  for (const file of rawFiles) {
    const relName = getRelativeName(file);
    if (isIgnoredImportPath(relName)) {
      continue;
    }

    if (relName.toLowerCase().endsWith('.zip')) {
      if (typeof DecompressionStream !== 'undefined') {
        const extracted = await extractTextFilesFromZip(file);
        textFiles.push(...extracted.files);
        skippedMediaCount += extracted.skippedMediaCount;
      } else {
        textFiles.push(file);
      }
      continue;
    }

    if (isSupportedTextFilename(relName)) {
      if (relName !== file.name) {
        textFiles.push(new File([file], relName, { type: file.type, lastModified: file.lastModified }));
      } else {
        textFiles.push(file);
      }
    } else {
      skippedMediaCount += 1;
    }
  }

  const hasCsvFiles = textFiles.some((f) => f.name.toLowerCase().endsWith('.csv'));
  const hasKeepJson = textFiles.some((f) => {
    const lower = f.name.toLowerCase();
    return lower.endsWith('.json') && (lower.includes('takeout/keep/') || !lower.includes('journal.json'));
  });

  const batches: ImportBatch[] = [];
  let currentFiles: File[] = [];
  let currentMtimes: Record<string, number> = {};
  let currentBytes = 0;

  for (const file of textFiles) {
    if (
      currentFiles.length > 0 &&
      (currentFiles.length >= MAX_BATCH_FILES || currentBytes + file.size > MAX_BATCH_BYTES)
    ) {
      batches.push({ files: currentFiles, mtimes: currentMtimes });
      currentFiles = [];
      currentMtimes = {};
      currentBytes = 0;
    }
    currentFiles.push(file);
    currentMtimes[file.name] = file.lastModified;
    currentBytes += file.size;
  }
  if (currentFiles.length > 0) {
    batches.push({ files: currentFiles, mtimes: currentMtimes });
  }

  return {
    batches,
    totalFiles: textFiles.length,
    skippedMediaCount,
    hasCsvFiles,
    hasKeepJson,
  };
}

async function sendImportBatches(
  prepared: PreparedImport,
  options: ImportOptions,
  dryRun: boolean,
  onProgress?: (done: number, total: number) => void,
): Promise<ImportSummary> {
  const sources = new Set<string>();
  const allItems: ImportResponse['items'] = [];
  let createdCount = 0;
  let skippedDuplicateCount = 0;
  let skippedEmptyCount = 0;
  let failedCount = 0;
  let undatedCount = 0;
  let processedFiles = 0;

  for (const batch of prepared.batches) {
    const formData = new FormData();
    for (const file of batch.files) {
      formData.append('files', file, file.name);
    }
    formData.append('dry_run', dryRun ? 'true' : 'false');
    formData.append('include_notion_csv', options.includeNotionCsv ? 'true' : 'false');
    formData.append('skip_archived', options.skipArchived ? 'true' : 'false');
    formData.append('file_mtimes', JSON.stringify(batch.mtimes));

    const res = await api.postFormData('/journals/import', formData, importResponseSchema);
    res.detected_sources.forEach((s) => sources.add(s));
    createdCount += res.created_count;
    skippedDuplicateCount += res.skipped_duplicate_count;
    skippedEmptyCount += res.skipped_empty_count;
    failedCount += res.failed_count;
    for (const item of res.items) {
      if (item.status === 'created' && item.date_source === 'fallback_now') {
        undatedCount += 1;
      }
      allItems.push(item);
    }
    processedFiles += batch.files.length;
    onProgress?.(processedFiles, prepared.totalFiles);
  }

  return {
    detectedSources: [...sources],
    totalFiles: prepared.totalFiles,
    createdCount,
    skippedDuplicateCount,
    skippedEmptyCount,
    failedCount,
    undatedCount,
    items: allItems,
  };
}

export function previewImport(prepared: PreparedImport, options: ImportOptions): Promise<ImportSummary> {
  return sendImportBatches(prepared, options, true);
}

export function runImport(
  prepared: PreparedImport,
  options: ImportOptions,
  onProgress?: (done: number, total: number) => void,
): Promise<ImportSummary> {
  return sendImportBatches(prepared, options, false, onProgress);
}

export async function exportArchive(
  format: 'markdown' | 'json',
): Promise<{ filename: string; unsyncedRemaining: number }> {
  const before = Object.keys(getUnsyncedEntries()).length;
  if (before > 0 && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
    try {
      await syncUnsyncedEntries();
    } catch {
      // Proceed with server export and report remaining unsynced count honestly
    }
  }
  const unsyncedRemaining = Object.keys(getUnsyncedEntries()).length;

  const { blob, filename: headerFilename } = await api.downloadBlob(`/export?format=${format}`);
  const fallbackStamp = new Date().toISOString().slice(0, 10);
  const filename = headerFilename || `makth-export-${fallbackStamp}.${format === 'json' ? 'json' : 'zip'}`;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);

  return { filename, unsyncedRemaining };
}
