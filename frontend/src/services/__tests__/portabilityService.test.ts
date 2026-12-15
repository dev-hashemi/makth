import { describe, it, expect, vi, beforeEach } from 'vitest';
import { prepareImportFiles, previewImport, runImport, exportArchive } from '../portabilityService';
import { api } from '@utils/api';
import * as offlineStorage from '@utils/offlineStorage';
import * as syncService from '@/services/syncService';

vi.mock('@utils/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@utils/api')>()),
  api: {
    postFormData: vi.fn(),
    downloadBlob: vi.fn(),
  },
}));

describe('portabilityService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('chunks large file lists into bounded batches and aggregates preview and commit results', async () => {
    const files = Array.from({ length: 85 }, (_, i) =>
      new File([`Note ${i}`], `2024-01-01 - Note ${i}.md`, { type: 'text/markdown', lastModified: 1700000000000 })
    );
    const prepared = await prepareImportFiles(files);
    expect(prepared.batches.length).toBe(2);
    expect(prepared.hasCsvFiles).toBe(false);

    vi.mocked(api.postFormData)
      .mockResolvedValueOnce({
        dry_run: true,
        detected_sources: ['markdown'],
        total_files: 80,
        created_count: 80,
        skipped_duplicate_count: 0,
        skipped_empty_count: 0,
        failed_count: 0,
        items: [],
      })
      .mockResolvedValueOnce({
        dry_run: true,
        detected_sources: ['markdown'],
        total_files: 5,
        created_count: 4,
        skipped_duplicate_count: 1,
        skipped_empty_count: 0,
        failed_count: 0,
        items: [],
      });

    const preview = await previewImport(prepared, { includeNotionCsv: false, skipArchived: false });
    expect(api.postFormData).toHaveBeenCalledTimes(2);
    expect(preview.createdCount).toBe(84);
    expect(preview.skippedDuplicateCount).toBe(1);
    expect(preview.detectedSources).toEqual(['markdown']);

    vi.mocked(api.postFormData)
      .mockResolvedValueOnce({
        dry_run: false,
        detected_sources: ['markdown'],
        total_files: 80,
        created_count: 80,
        skipped_duplicate_count: 0,
        skipped_empty_count: 0,
        failed_count: 0,
        items: [],
      })
      .mockResolvedValueOnce({
        dry_run: false,
        detected_sources: ['markdown'],
        total_files: 5,
        created_count: 4,
        skipped_duplicate_count: 1,
        skipped_empty_count: 0,
        failed_count: 0,
        items: [],
      });

    const progress = vi.fn();
    const committed = await runImport(prepared, { includeNotionCsv: false, skipArchived: false }, progress);
    expect(committed.createdCount).toBe(84);
    expect(progress).toHaveBeenLastCalledWith(85, 85);
  });

  it('flushes unsynced entries before downloading export', async () => {
    const unsyncedSpy = vi.spyOn(offlineStorage, 'getUnsyncedEntries')
      .mockReturnValueOnce({ 'draft-1': { id: 'draft-1', title: 'Draft', content: 'Hi', date: 'now', tags: [] } })
      .mockReturnValueOnce({});
    const syncSpy = vi.spyOn(syncService, 'syncUnsyncedEntries').mockResolvedValue();
    vi.mocked(api.downloadBlob).mockResolvedValue({
      blob: new Blob(['{}'], { type: 'application/json' }),
      filename: 'makth-export-2026-12-15.json',
    });
    const createUrl = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock');
    const revokeUrl = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    const res = await exportArchive('json');
    expect(unsyncedSpy).toHaveBeenCalled();
    expect(syncSpy).toHaveBeenCalledTimes(1);
    expect(api.downloadBlob).toHaveBeenCalledWith('/export?format=json');
    expect(anchorClick).toHaveBeenCalledTimes(1);
    expect(res.filename).toBe('makth-export-2026-12-15.json');
    expect(res.unsyncedRemaining).toBe(0);

    anchorClick.mockRestore();
    createUrl.mockRestore();
    revokeUrl.mockRestore();
  });
});
