import { journalSearch, tagSuggestions } from '@utils/tagUtils';
import { EchoSlot, useEcho, quotedDraft } from './Echo';
import React, { useState, useMemo, useCallback, useRef, useEffect, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { useOptionalTheme } from '@/contexts/ThemeContext';
import { formatCompactDate, type AppCalendar, type AppLanguage } from '@utils/localeFormat';
import { normalizeSearchText } from '@utils/searchNormalize';
import { JournalEntry } from '@/types';
import { features } from '@/config/features';
import { JournalTimeline } from './JournalTimeline';
import { JournalPage } from './JournalPage';
import { ImportModal } from '@components/settings';
import { getEntryDateParts } from './dateUtils';
import {
  deleteJournalIndexedDb,
  getJournalDbName,
  getUnsyncedEntriesSnapshot,
  removeUnsyncedEntry,
  subscribeUnsyncedChanges,
} from '@utils/offlineStorage';
import { mapEntry } from '@hooks/useJournalEntries';
import { api } from '@utils/api';
import { journalResponseSchema } from '@/types/schemas';
import { useAllTags } from '@hooks/useTags';

type SortOption = 'date-desc' | 'date-asc';

interface JournalViewProps {
  entries: JournalEntry[];
  cachedEntries?: JournalEntry[];
  isDark?: boolean;
  isLoadingMore: boolean;
  hasMore: boolean;
  onLoadMore: () => void;
  onUpdateEntry: (id: number | string, updates: Partial<JournalEntry>) => Promise<void>;
  onDeleteEntry: (id: number | string) => void | Promise<boolean>;
  onSaveTakeawayEntry?: (text: string, sourceTitle: string) => Promise<void>;
  onSaveNewEntry: (title: string, content: string, tags: string[], created_at?: string, content_json?: JournalEntry['content_json'], client_id?: string) => Promise<number | string>;
  selectedEntryId: number | string | null;
  selectedChatId?: string | null;
  onSelectEntry: (id: number | string | null, action?: 'push' | 'replace') => void;
  searchQuery?: string;
  sortBy?: SortOption;
  onSearchChange?: (query: string) => void;
  onSortByChange?: (sort: SortOption) => void;
  onImportComplete?: () => void;
}

function makeDraftEntry(language: AppLanguage, calendar: AppCalendar): JournalEntry {
  return {
    id: 'new',
    date: formatCompactDate(new Date(), language, calendar, true),
    title: '',
    content: '',
    tags: [],
  };
}

export const JournalView: React.FC<JournalViewProps> = ({
  entries,
  cachedEntries,
  isDark,
  isLoadingMore,
  hasMore,
  onLoadMore,
  onUpdateEntry,
  onDeleteEntry,
  onSaveNewEntry,
  onSaveTakeawayEntry,
  selectedEntryId,
  selectedChatId = null,
  onSelectEntry,
  searchQuery: controlledSearchQuery,
  sortBy: controlledSortBy,
  onSearchChange: onControlledSearchChange,
  onSortByChange: onControlledSortByChange,
  onImportComplete,
}) => {
  const { t, i18n } = useTranslation();
  const theme = useOptionalTheme();
  const language: AppLanguage = theme?.language ?? (i18n.language === 'fa' ? 'fa' : 'en');
  const calendar: AppCalendar = theme?.calendar ?? 'persian';
  const [showImportModal, setShowImportModal] = useState(false);
  const isNewEntry = selectedEntryId === 'new';
  const [editorSessionKey, setEditorSessionKey] = useState<string>('');
  const activeEditorIdRef = useRef<string | number | null>(null);

  useEffect(() => {
    const handleIdMigrated = (e: Event) => {
      const { oldId, newId } = (e as CustomEvent).detail;
      if (activeEditorIdRef.current !== null && String(activeEditorIdRef.current) === String(oldId)) {
        activeEditorIdRef.current = newId;
      }
    };
    window.addEventListener('journal:id-migrated', handleIdMigrated);
    return () => window.removeEventListener('journal:id-migrated', handleIdMigrated);
  }, []);

  useEffect(() => {
    if (selectedEntryId === null) {
      activeEditorIdRef.current = null;
      return;
    }

    if (selectedEntryId === 'new') {
      activeEditorIdRef.current = 'new';
      setEditorSessionKey(`new-${Date.now()}`);
    } else if (
      activeEditorIdRef.current === 'new' ||
      (activeEditorIdRef.current !== null && String(activeEditorIdRef.current) === String(selectedEntryId))
    ) {
      // Preserve editor mount across 'new' -> 'draft-*' -> realId transitions
      activeEditorIdRef.current = selectedEntryId;
    } else {
      activeEditorIdRef.current = selectedEntryId;
      setEditorSessionKey(String(selectedEntryId));
    }
  }, [selectedEntryId]);

  const [localSearchQuery, setLocalSearchQuery] = useState('');
  const [localSortBy, setLocalSortBy] = useState<SortOption>('date-desc');

  const searchQuery = controlledSearchQuery ?? localSearchQuery;
  const sortBy = controlledSortBy ?? localSortBy;

  const setSearchQuery = onControlledSearchChange ?? setLocalSearchQuery;
  const setSortBy = onControlledSortByChange ?? setLocalSortBy;

  const navigatedAwayRef = useRef(false);
  const unsyncedMap = useSyncExternalStore(
    subscribeUnsyncedChanges,
    getUnsyncedEntriesSnapshot,
    getUnsyncedEntriesSnapshot,
  );

  const { data: serverTagResponses } = useAllTags();
  const suggestions = useMemo(() => {
    const loaded = [...(cachedEntries ?? []), ...entries, ...Object.values(unsyncedMap)];
    const unique = new Map(loaded.map(entry => [String(entry.id), entry]));
    return tagSuggestions(serverTagResponses ?? [], [...unique.values()]);
  }, [serverTagResponses, entries, cachedEntries, unsyncedMap]);

  const filteredEntries = useMemo(() => {
    const allEntriesMap = new Map<string | number, JournalEntry>();
    const { search: trimmedSearch, tags } = journalSearch(searchQuery.toLowerCase());
    const normalizedSearch = normalizeSearchText(trimmedSearch);

    // Preserve loaded unfiltered entries while searching so backend ?q= results
    // don't drop loaded entries matching by month, year, or weekday.
    if (searchQuery.trim() && cachedEntries) {
      cachedEntries.forEach(entry => {
        allEntriesMap.set(entry.id, entry);
      });
    }

    entries.forEach(entry => {
      allEntriesMap.set(entry.id, entry);
    });

    Object.values(unsyncedMap).forEach(entry => {
      allEntriesMap.set(entry.id, entry);
    });

    const allEntries = Array.from(allEntriesMap.values());
    const filtered = allEntries.filter(entry => {
      const dateText = normalizedSearch
        ? getEntryDateParts(entry, { language, calendar }).searchableText
        : '';
      const matchesSearch = normalizedSearch === '' ||
        normalizeSearchText(entry.title).includes(normalizedSearch) ||
        normalizeSearchText(entry.content).includes(normalizedSearch) ||
        dateText.includes(normalizedSearch);
      const matchesTags = tags.every(tag => entry.tags?.some(tagItem => tagItem.toLowerCase() === tag));
      return matchesSearch && matchesTags;
    });

    filtered.sort((a, b) => {
      const aTs = getEntryDateParts(a, { language, calendar }).timestamp;
      const bTs = getEntryDateParts(b, { language, calendar }).timestamp;
      switch (sortBy) {
        case 'date-desc':
          return bTs - aTs;
        case 'date-asc':
          return aTs - bTs;
        default:
          return 0;
      }
    });

    return filtered;
  }, [entries, cachedEntries, unsyncedMap, searchQuery, sortBy, language, calendar]);

  const [linkedEntry, setLinkedEntry] = useState<JournalEntry>();
  const currentEntry = useMemo(() => {
    if (selectedEntryId === null) return null;
    const fromLocal = unsyncedMap[selectedEntryId];
    if (fromLocal) return fromLocal;
    return entries.find(e => e.id === selectedEntryId)
      || cachedEntries?.find(e => e.id === selectedEntryId)
      || (linkedEntry?.id === selectedEntryId ? linkedEntry : null);
  }, [entries, cachedEntries, unsyncedMap, selectedEntryId, linkedEntry]);

  useEffect(() => {
    if (currentEntry || !selectedEntryId || !/^[a-f0-9]{24}$/i.test(String(selectedEntryId))) return;
    let active = true;
    api.get('/journals/' + selectedEntryId, journalResponseSchema)
      .then(data => { if (active) setLinkedEntry(mapEntry(data)); })
      .catch(() => { if (active) toast.error(t('Could not open this entry.')); });
    return () => { active = false; };
  }, [selectedEntryId, currentEntry, t]);

  const handleSelectEntry = useCallback((id: number | string) => {
    navigatedAwayRef.current = false;
    onSelectEntry(id);
  }, [onSelectEntry]);

  const handleNewEntry = useCallback(() => {
    navigatedAwayRef.current = false;
    onSelectEntry('new');
  }, [onSelectEntry]);

  const handleBackToTimeline = useCallback(() => {
    navigatedAwayRef.current = true;
    onSelectEntry(null);
  }, [onSelectEntry]);

  const echo = useEcho();
  const { beginWrite, cancelWrite, commitWrite } = echo;
  const handleCreateEntry = useCallback(async (title: string, content: string, tags: string[], created_at?: string, content_json?: JournalEntry['content_json'], client_id?: string) => {
    const id = await onSaveNewEntry(title, content, tags, created_at, content_json, client_id);
    await commitWrite();
    if (!navigatedAwayRef.current) {
      activeEditorIdRef.current = id;
      onSelectEntry(id, 'replace');
    }
    return id;
  }, [onSaveNewEntry, onSelectEntry, commitWrite]);

  const handleDraftCreated = useCallback((draftId: string) => {
    if (!navigatedAwayRef.current) {
      activeEditorIdRef.current = draftId;
      onSelectEntry(draftId, 'replace');
    }
  }, [onSelectEntry]);

  const handleUpdateEntry = useCallback(async (id: number | string, updates: Partial<JournalEntry>) => {
    await onUpdateEntry(id, updates);
  }, [onUpdateEntry]);

  const removeEntry = useCallback(async (id: number | string) => {
    if (!String(id).startsWith('draft-') && await onDeleteEntry(id) === false) return;
    removeUnsyncedEntry(id);
    deleteJournalIndexedDb(getJournalDbName(id));
  }, [onDeleteEntry]);

  const handleDeleteEntry = useCallback((id: number | string) => {
    void removeEntry(id);
    onSelectEntry(null);
  }, [removeEntry, onSelectEntry]);

  const [draftEntry, setDraftEntry] = useState(() => makeDraftEntry(language, calendar));
  useEffect(() => {
    if (!isNewEntry) {
      setDraftEntry(makeDraftEntry(language, calendar));
      cancelWrite();
    }
  }, [isNewEntry, language, calendar, cancelWrite]);
  const slot = features.echo && onSaveTakeawayEntry && <EchoSlot echo={echo} dark={!!isDark}
    entryId={selectedEntryId === null ? undefined : String(selectedEntryId)}
    onOpenSource={handleSelectEntry}
    save={text => onSaveTakeawayEntry(text, t('Echo'))}
    write={(card) => {
      beginWrite(card);
      setDraftEntry({...makeDraftEntry(language, calendar), content_json: quotedDraft(card)});
      handleNewEntry();
    }} />;
  const displayEntry = isNewEntry ? draftEntry : currentEntry;

  if (displayEntry) {
    return (
      <div className="flex flex-col flex-1 min-h-0">
          <JournalPage
            echo={slot}
            onEvaluate={features.echo ? echo.evaluate : undefined}
            key={editorSessionKey}
            entry={displayEntry}
            isDark={isDark}
            isNew={isNewEntry}
            initialChatId={selectedChatId}
            allAppTags={suggestions.map(tag => tag.name)}
            onUpdateById={handleUpdateEntry}
            onUpdate={(updates) => handleUpdateEntry(displayEntry.id, updates)}
            onCreate={isNewEntry ? handleCreateEntry : undefined}
            onDraftCreated={isNewEntry ? handleDraftCreated : undefined}
            onRemoveEntry={removeEntry}
            onDelete={() => handleDeleteEntry(displayEntry.id)}
            onSaveTakeawayEntry={onSaveTakeawayEntry}
            onBack={handleBackToTimeline}
          />
      </div>
    );
  }

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <JournalTimeline
        echo={slot}
        entries={filteredEntries}
        suggestions={suggestions}
        searchQuery={searchQuery}
        sortBy={sortBy}
        onSearchChange={setSearchQuery}
        onSortByChange={setSortBy}
        onSelectEntry={handleSelectEntry}
        onNewEntry={handleNewEntry}
        onImportNotes={features.noteImport ? () => setShowImportModal(true) : undefined}
        isLoadingMore={isLoadingMore}
        hasMore={hasMore}
        onLoadMore={onLoadMore}
      />
      <ImportModal
        isOpen={showImportModal}
        onClose={() => setShowImportModal(false)}
        onImported={onImportComplete}
      />
    </div>
  );
};
