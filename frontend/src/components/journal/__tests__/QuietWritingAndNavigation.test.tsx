import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React, { useState } from 'react';
import { ShellProvider, useShell } from '@/contexts/ShellContext';
import { AppShell } from '@components/layout/AppShell';
import { JournalView } from '../JournalView';
import { JournalPage } from '../JournalPage';
import { JournalEntry } from '@/types';
import { saveUnsyncedEntry } from '@utils/offlineStorage';
import * as Y from 'yjs';

vi.mock('@hooks/useTags', () => ({
  useAllTags: () => ({ data: [], refetch: vi.fn() }),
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
    window.localStorage.clear();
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
          isNew={false}
          onUpdate={vi.fn()}
          onDelete={vi.fn()}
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

    // One-time quiet-writing exit cue is shown and outside .makth-chrome
    const quietHint = screen.getByText('Esc or click outside for controls · saves automatically');
    expect(quietHint.closest('.makth-chrome')).toBeNull();

    // Explore in chat sits directly in the header, while Copy/Delete stay in Entry options
    const exploreBtn = screen.getByRole('button', { name: 'Explore in chat' });
    expect(exploreBtn.closest('.makth-chrome')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Entry options' }));
    expect(screen.getByRole('button', { name: 'Copy' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Explore in chat' })).toHaveLength(1);

    // Escape reveals chrome, blurs, and permanently retires the quiet cue
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(container.querySelector('.is-writing')).toBeNull();
    expect(window.localStorage.getItem('makth.quietWritingHintSeen')).toBe('1');
    expect(screen.queryByText('Esc or click outside for controls · saves automatically')).toBeNull();

    // Focusing editor enters quiet writing mode without re-showing the retired cue; pointerdown outside reveals chrome
    const proseMirror = container.querySelector('.ProseMirror')!;
    fireEvent.focusIn(proseMirror);
    expect(container.querySelector('.is-writing')).not.toBeNull();
    expect(screen.queryByText('Esc or click outside for controls · saves automatically')).toBeNull();

    fireEvent.pointerDown(document.body);
    expect(container.querySelector('.is-writing')).toBeNull();
  });

  it('keeps unsynced save status visible outside .makth-chrome while writing', () => {
    const entry: JournalEntry = {
      id: 'entry-unsynced-1',
      title: 'Offline entry',
      content: 'Saved locally only',
      tags: [],
      date: 'December 8, 2026',
      created_at: '2026-12-08T10:00:00Z',
    };
    saveUnsyncedEntry(entry);

    const { container } = render(
      <ShellProvider>
        <JournalPage
          entry={entry}
          isNew={false}
          onUpdate={vi.fn()}
          onDelete={vi.fn()}
          onBack={vi.fn()}
        />
      </ShellProvider>,
    );

    const titleInput = screen.getByPlaceholderText('Title...');
    fireEvent.focusIn(titleInput);
    expect(container.querySelector('.is-writing')).not.toBeNull();

    const statusText = screen.getByText('Saved on this device');
    expect(statusText.closest('.makth-chrome')).toBeNull();
    expect(screen.queryByText('Esc or click outside for controls · saves automatically')).toBeNull();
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
            isLoadingMore={false}
            hasMore={false}
            onLoadMore={vi.fn()}
            onUpdateEntry={handleUpdate}
            onDeleteEntry={vi.fn()}
            onSaveNewEntry={vi.fn().mockResolvedValue('new-id')}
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
          isLoadingMore={false}
          hasMore={false}
          onLoadMore={vi.fn()}
          onUpdateEntry={vi.fn()}
          onDeleteEntry={vi.fn()}
          onSaveNewEntry={vi.fn().mockResolvedValue('new-id')}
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
    expect(searchInput).toHaveAttribute('placeholder', 'Words, #tags, or dates like "March"');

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

    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(searchInput).toHaveValue('');
    expect(screen.getByText('Spring Walk')).toBeInTheDocument();
    expect(screen.getByText('Offline Thought')).toBeInTheDocument();
  });
});
