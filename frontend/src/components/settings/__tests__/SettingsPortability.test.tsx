import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import React from 'react';
import { SettingsView } from '../SettingsView';
import { JournalTimeline } from '../../journal/JournalTimeline';
import * as portabilityService from '@/services/portabilityService';

vi.mock('@/config/features', () => ({
  features: {
    echo: false,
    noteImport: true,
    dataExport: true,
    accountDeletion: false,
  },
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'u1', email: 'writer@example.com', role: 'user' },
    logout: vi.fn(),
  }),
}));

vi.mock('@components/settings/ActiveSessionsCard', () => ({
  ActiveSessionsCard: () => null,
}));

function renderWithQuery(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

describe('Settings portability & JournalTimeline first-run', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('triggers Markdown and JSON exports from Settings', async () => {
    const expSpy = vi.spyOn(portabilityService, 'exportArchive').mockResolvedValue({
      filename: 'makth-export.zip',
      unsyncedRemaining: 0,
    });

    renderWithQuery(
      <SettingsView
        mode="light"
        fontSize="medium"
        onModeChange={vi.fn()}
        onFontSizeChange={vi.fn()}
      />
    );

    const mdBtn = screen.getByRole('button', { name: /Markdown archive/i });
    const jsonBtn = screen.getByRole('button', { name: /JSON backup/i });
    expect(mdBtn).toBeInTheDocument();
    expect(jsonBtn).toBeInTheDocument();

    fireEvent.click(mdBtn);
    await waitFor(() => expect(expSpy).toHaveBeenCalledWith('markdown'));

    fireEvent.click(jsonBtn);
    await waitFor(() => expect(expSpy).toHaveBeenCalledWith('json'));
  });

  it('offers Start writing and Bring your notes on empty timeline', () => {
    const onNew = vi.fn();
    const onImport = vi.fn();

    render(
      <JournalTimeline
        entries={[]}
        suggestions={[]}
        searchQuery=""
        sortBy="date-desc"
        onSearchChange={vi.fn()}
        onSortByChange={vi.fn()}
        onSelectEntry={vi.fn()}
        onNewEntry={onNew}
        onImportNotes={onImport}
        isLoadingMore={false}
        hasMore={false}
        onLoadMore={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Start writing' }));
    expect(onNew).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Bring your notes' }));
    expect(onImport).toHaveBeenCalledTimes(1);
  });

  it('opens ImportModal from Settings and completes preview -> import flow', async () => {
    const fakeFile = new File(['Hello world'], '2024-05-01.md', { type: 'text/markdown' });
    const prepSpy = vi.spyOn(portabilityService, 'prepareImportFiles').mockResolvedValue({
      batches: [{ files: [fakeFile], mtimes: { '2024-05-01.md': 1714521600000 } }],
      totalFiles: 1,
      skippedMediaCount: 0,
      hasCsvFiles: false,
      hasKeepJson: false,
    });
    const prevSpy = vi.spyOn(portabilityService, 'previewImport').mockResolvedValue({
      detectedSources: ['markdown'],
      totalFiles: 1,
      createdCount: 1,
      skippedDuplicateCount: 0,
      skippedEmptyCount: 0,
      failedCount: 0,
      undatedCount: 0,
      items: [],
    });
    const runSpy = vi.spyOn(portabilityService, 'runImport').mockResolvedValue({
      detectedSources: ['markdown'],
      totalFiles: 1,
      createdCount: 1,
      skippedDuplicateCount: 0,
      skippedEmptyCount: 0,
      failedCount: 0,
      undatedCount: 0,
      items: [],
    });

    renderWithQuery(
      <SettingsView
        mode="light"
        fontSize="medium"
        onModeChange={vi.fn()}
        onFontSizeChange={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Import notes/i }));
    const dialog = await screen.findByRole('dialog');
    const fileInput = dialog.querySelector('input[type="file"]:not([webkitdirectory])') as HTMLInputElement;
    expect(fileInput).toBeTruthy();

    fireEvent.change(fileInput, { target: { files: [fakeFile] } });

    await waitFor(() => expect(prepSpy).toHaveBeenCalled());
    await waitFor(() => expect(prevSpy).toHaveBeenCalled());

    const importBtn = await screen.findByRole('button', { name: /Import 1 entry/i });
    fireEvent.click(importBtn);

    await waitFor(() => expect(runSpy).toHaveBeenCalled());
    expect(await screen.findByText(/Added 1 entry to your journal/i)).toBeInTheDocument();
  });
});
