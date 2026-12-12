import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React, { useState } from 'react';
import { ShellProvider, useShell } from '@/contexts/ShellContext';
import { AppShell } from '@components/layout/AppShell';
import { JournalView } from '../JournalView';
import { JournalPage } from '../JournalPage';
import { JournalEntry } from '@/types';
import * as Y from 'yjs';

vi.mock('@hooks/useTags', () => ({
  useAllTags: () => ({ data: [], refetch: vi.fn() }),
  useRenameTag: () => ({ mutateAsync: vi.fn() }),
  useDeleteTag: () => ({ mutateAsync: vi.fn() }),
  useUpdateTagColor: () => ({ mutateAsync: vi.fn() }),
}));

const ydocMap = new Map<any, Y.Doc>();

vi.mock('@hooks/useJournalDoc', () => ({
  useJournalDoc: (id: any) => {
    if (!ydocMap.has(id)) {
      ydocMap.set(id, new Y.Doc());
    }
    return {
      ydoc: ydocMap.get(id)!,
      isLoaded: true,
    };
  },
}));

describe('Quiet Writing & Navigation Save Flush', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    ydocMap.clear();
  });

  it('hides chrome on focus while keeping bounding boxes, and reveals on pointerdown outside or Escape', async () => {
    const entry: JournalEntry = {
      id: 'entry-quiet-1',
      title: 'Quiet entry',
      content: 'Initial body',
      tags: [],
      date: 'December 8, 2026',
      created_at: '2026-12-08T10:00:00Z',
    };

    const { container } = render(
      <ShellProvider>
        <JournalPage
          entry={entry}
          font="sans"
          fontSize="medium"
          isNew={false}
          onUpdate={vi.fn()}
          onDelete={vi.fn()}
          onChat={vi.fn()}
          onBack={vi.fn()}
        />
      </ShellProvider>,
    );

    const backBtn = screen.getByRole('button', { name: 'Back to journal' });
    const titleInput = screen.getByPlaceholderText('Title...');
    const headerEl = backBtn.closest('header')!;
    const beforeRect = headerEl.getBoundingClientRect();

    // Initially reading an existing entry: not writing
    expect(container.querySelector('.is-writing')).toBeNull();

    // Focusing title enters quiet writing mode without changing layout box
    fireEvent.focusIn(titleInput);
    expect(container.querySelector('.is-writing')).not.toBeNull();
    expect(headerEl.getBoundingClientRect()).toEqual(beforeRect);

    // Escape reveals chrome and blurs
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(container.querySelector('.is-writing')).toBeNull();

    // Focusing editor enters quiet writing mode; pointerdown outside reveals chrome
    const proseMirror = container.querySelector('.ProseMirror')!;
    fireEvent.focusIn(proseMirror);
    expect(container.querySelector('.is-writing')).not.toBeNull();

    fireEvent.pointerDown(document.body);
    expect(container.querySelector('.is-writing')).toBeNull();
  });

  it('awaits save before leaving an entry via rail Journal navigation and preserves typed text', async () => {
    const Harness: React.FC = () => {
      const [entries, setEntries] = useState<JournalEntry[]>([
        {
          id: 'e-nav-1',
          title: 'Nav Test',
          content: 'Original text',
          tags: [],
          date: 'December 8, 2026',
          created_at: '2026-12-08T10:00:00Z',
        },
      ]);
      const [selectedEntryId, setSelectedEntryId] = useState<string | number | null>('e-nav-1');
      const { runBeforeLeave } = useShell();

      const handleUpdate = async (id: string | number, updates: Partial<JournalEntry>) => {
        await new Promise((r) => setTimeout(r, 20));
        setEntries((prev) => prev.map((e) => (e.id === id ? { ...e, ...updates } : e)));
      };

      const handleNavigate = async () => {
        await runBeforeLeave();
        setSelectedEntryId(null);
      };

      const handleWrite = async () => {
        await runBeforeLeave();
        setSelectedEntryId('new');
      };

      return (
        <AppShell
          activeView="journal"
          isEntryOpen={selectedEntryId !== null}
          isDark={false}
          onNavigate={handleNavigate}
          onWrite={handleWrite}
          onToggleTheme={vi.fn()}
        >
          <JournalView
            entries={entries}
            font="sans"
            fontSize="medium"
            isLoadingMore={false}
            hasMore={false}
            onLoadMore={vi.fn()}
            onUpdateEntry={handleUpdate}
            onDeleteEntry={vi.fn()}
            onSaveNewEntry={vi.fn().mockResolvedValue('new-id')}
            onStartChat={vi.fn()}
            selectedEntryId={selectedEntryId}
            onSelectEntry={(id) => setSelectedEntryId(id)}
          />
        </AppShell>
      );
    };

    render(
      <ShellProvider>
        <Harness />
      </ShellProvider>,
    );

    const titleInput = screen.getByPlaceholderText('Title...');
    fireEvent.change(titleInput, { target: { value: 'Saved Via Rail' } });

    // Immediately click Journal in the rail without waiting for autosave debounce
    const journalNavBtn = screen.getByRole('button', { name: 'Journal' });
    fireEvent.click(journalNavBtn);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Journal', level: 1 })).toBeInTheDocument();
    });

    // Reopen the entry and verify the updated title persisted
    fireEvent.click(screen.getByText('Saved Via Rail'));
    await waitFor(() => {
      expect(screen.getByPlaceholderText('Title...')).toHaveValue('Saved Via Rail');
    });
  });

  it('matches loaded entries by month, year, weekday, and draft date fallback when searching', async () => {
    const loadedEntries: JournalEntry[] = [
      {
        id: 'e-march',
        title: 'Spring Walk',
        content: 'Clear sky today.',
        tags: [],
        date: 'March 13, 2025, 10:00 AM',
        created_at: '2025-03-13T10:00:00Z', // Thursday
      },
      {
        id: 'draft-local-1',
        title: 'Offline Thought',
        content: 'Written offline.',
        tags: [],
        date: 'July 4, 2024, 9:00 AM', // Thursday
      },
    ];

    const SearchHarness: React.FC = () => {
      const [query, setQuery] = useState('');
      // Simulate backend returning [] for date queries while cachedEntries keeps loaded entries
      const serverEntries = query ? [] : loadedEntries;
      return (
        <JournalView
          entries={serverEntries}
          cachedEntries={loadedEntries}
          font="sans"
          fontSize="medium"
          isLoadingMore={false}
          hasMore={false}
          onLoadMore={vi.fn()}
          onUpdateEntry={vi.fn()}
          onDeleteEntry={vi.fn()}
          onSaveNewEntry={vi.fn().mockResolvedValue('new-id')}
          onStartChat={vi.fn()}
          selectedEntryId={null}
          onSelectEntry={vi.fn()}
          searchQuery={query}
          onSearchChange={setQuery}
        />
      );
    };

    render(<SearchHarness />);

    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    const searchInput = screen.getByLabelText('Search your journal');

    fireEvent.change(searchInput, { target: { value: 'march' } });
    expect(screen.getByText('Spring Walk')).toBeInTheDocument();
    expect(screen.queryByText('Offline Thought')).not.toBeInTheDocument();

    fireEvent.change(searchInput, { target: { value: '2025' } });
    expect(screen.getByText('Spring Walk')).toBeInTheDocument();

    fireEvent.change(searchInput, { target: { value: 'thursday' } });
    expect(screen.getByText('Spring Walk')).toBeInTheDocument();
    expect(screen.getByText('Offline Thought')).toBeInTheDocument();

    fireEvent.change(searchInput, { target: { value: 'july' } });
    expect(screen.queryByText('Spring Walk')).not.toBeInTheDocument();
    expect(screen.getByText('Offline Thought')).toBeInTheDocument();
  });
});
