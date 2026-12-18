import { tagPrefix } from '@utils/tagUtils';
import React, { useState, useEffect, useRef, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { Search, CloudOff, X } from 'lucide-react';
import { JournalEntry } from '@/types';
import { features } from '@/config/features';
import { Mark, WaitMark } from '@components/common';
import { useOptionalTheme } from '@/contexts/ThemeContext';
import { formatNumber, type AppCalendar, type AppLanguage } from '@utils/localeFormat';
import { findNormalizedHighlightRanges } from '@utils/searchNormalize';
import { getUnsyncedEntriesSnapshot, subscribeUnsyncedChanges } from '@utils/offlineStorage';
import { getEntryDateParts } from './dateUtils';

type SortOption = 'date-desc' | 'date-asc';

interface JournalTimelineProps {
  echo?: React.ReactNode;
  entries: JournalEntry[];
  suggestions: { name: string; count: number }[];
  searchQuery: string;
  sortBy: SortOption;
  onSearchChange: (query: string) => void;
  onSortByChange: (sort: SortOption) => void;
  onSelectEntry: (id: number | string) => void;
  onNewEntry: () => void;
  onImportNotes?: () => void;
  isLoadingMore: boolean;
  hasMore: boolean;
  onLoadMore: () => void;
}

function highlightText(text: string, query: string): React.ReactNode {
  const trimmed = query.trim();
  if (!trimmed || !text) return text;
  const ranges = findNormalizedHighlightRanges(text, trimmed);
  if (ranges.length === 0) return text;
  const nodes: React.ReactNode[] = [];
  let cursor = 0;
  ranges.forEach(([start, end], idx) => {
    if (start > cursor) nodes.push(text.slice(cursor, start));
    nodes.push(<mark key={idx}>{text.slice(start, end)}</mark>);
    cursor = end;
  });
  if (cursor < text.length) nodes.push(text.slice(cursor));
  return nodes;
}

function renderContentPreview(text: string, query: string): React.ReactNode {
  const lines = text.split('\n');
  return lines.map((line, index) => (
    <span key={index} className="bidi-plaintext block">
      {line ? highlightText(line, query) : '\u00A0'}
    </span>
  ));
}

export const JournalTimeline: React.FC<JournalTimelineProps> = ({
  echo,
  entries,
  suggestions,
  searchQuery,
  sortBy,
  onSearchChange,
  onSortByChange,
  onSelectEntry,
  onNewEntry,
  onImportNotes,
  isLoadingMore,
  hasMore,
  onLoadMore,
}) => {
  const { t, i18n } = useTranslation();
  const theme = useOptionalTheme();
  const language: AppLanguage = theme?.language ?? (i18n.language === 'fa' ? 'fa' : 'en');
  const calendar: AppCalendar = theme?.calendar ?? 'persian';

  const hasActiveFilters = searchQuery.trim() !== '';
  const [searchOpen, setSearchOpen] = useState(() => searchQuery.trim() !== '');
  const isSearchOpen = searchOpen || searchQuery.trim() !== '';
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [suggesting, setSuggesting] = useState(false);
  const [active, setActive] = useState(-1);
  const prefix = suggesting ? tagPrefix(searchQuery, true) : null;
  const matches = prefix === null ? [] : suggestions.filter(tag => tag.name.startsWith(prefix.toLowerCase()));
  const choose = (name: string) => {
    if (prefix === null) return;
    onSearchChange(searchQuery.slice(0, -prefix.length - 1) + '#' + name + ' ');
    setSuggesting(false);
    searchInputRef.current?.focus();
  };

  const handleKey = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (!matches.length || event.nativeEvent.isComposing) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      setSuggesting(false);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const next = Math.max(0, Math.min(matches.length - 1, active + (event.key === 'ArrowDown' ? 1 : -1)));
      setActive(next);
      document.getElementById('search-tag-' + next)?.scrollIntoView({ block: 'nearest' });
    } else if (event.key === 'Enter' && matches[active]) {
      event.preventDefault();
      choose(matches[active].name);
    }
  };
  const sentinelRef = useRef<HTMLDivElement>(null);
  const unsyncedMap = useSyncExternalStore(
    subscribeUnsyncedChanges,
    getUnsyncedEntriesSnapshot,
    getUnsyncedEntriesSnapshot,
  );

  useEffect(() => {
    if (!hasMore || isLoadingMore) return;
    const el = sentinelRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) onLoadMore();
      },
      { rootMargin: '400px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMore, isLoadingMore, onLoadMore]);

  const handleSearchToggle = () => {
    if (isSearchOpen) {
      setSearchOpen(false);
      onSearchChange('');
    } else {
      setSearchOpen(true);
      requestAnimationFrame(() => searchInputRef.current?.focus());
    }
  };

  let lastMonthKey = '';

  return (
    <div className="w-full max-w-[704px] mx-auto px-5 min-[900px]:px-8 pb-8 min-[900px]:pb-14">
      <header className="flex items-center justify-between gap-2 pt-5 pb-6 min-[900px]:pt-10">
        <h1 className="m-0 text-[28px] leading-[1.2] font-medium flex items-center gap-2 text-ink">
          <span className="min-[900px]:hidden">
            <Mark size={30} />
          </span>
          <span>{t('Journal')}</span>
        </h1>

        <button
          type="button"
          onClick={handleSearchToggle}
          aria-label={t('Search')}
          aria-expanded={isSearchOpen}
          className="w-[44px] h-[44px] inline-flex items-center justify-center rounded-control text-ink bg-transparent border-0 cursor-pointer shrink-0 hover:bg-panel transition-colors"
        >
          <Search className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />
        </button>
      </header>
      {echo}

      {isSearchOpen && (
        <div className="flex flex-col gap-4 mb-6">
          <div className="flex flex-col gap-1.5 text-[13px] leading-[1.4] font-medium text-ink">
            <label htmlFor="journal-search">{t('Search your journal')}</label>
            <div className="relative">
              <input
                id="journal-search"
                ref={searchInputRef}
                type="search"
                value={searchQuery}
                role="combobox"
                aria-expanded={matches.length > 0}
                aria-controls={matches.length ? 'search-tags' : undefined}
                aria-activedescendant={matches[active] ? 'search-tag-' + active : undefined}
                aria-autocomplete="list"
                onChange={e => {
                  setActive(-1);
                  setSuggesting(e.target.selectionStart === e.target.value.length);
                  onSearchChange(e.target.value);
                }}
                onSelect={e => {
                  if (e.currentTarget.selectionStart !== searchQuery.length) setSuggesting(false);
                }}
                onBlur={() => setSuggesting(false)}
                onKeyDown={handleKey}
                placeholder={t('Words, #tags, or dates like "March"')}
                autoComplete="off"
                className="input-field min-h-[44px] w-full ps-3 pe-11 py-2 text-[16px] font-normal text-ink"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    onSearchChange('');
                    setSuggesting(false);
                    setActive(-1);
                    searchInputRef.current?.focus();
                  }}
                  aria-label={t('Clear search')}
                  className="absolute end-0 top-0 bottom-0 w-[44px] inline-flex items-center justify-center rounded-control text-muted-ink hover:text-ink bg-transparent border-0 cursor-pointer transition-colors"
                >
                  <X className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
          {matches.length > 0 && (
            <div id="search-tags" role="listbox" aria-label={t('Hashtags')} className="max-h-56 overflow-y-auto rounded-menu bg-panel border border-line">
              {matches.map(({ name, count }, i) => (
                <button
                  id={'search-tag-' + i}
                  type="button"
                  tabIndex={-1}
                  key={name}
                  role="option"
                  aria-selected={active === i}
                  onMouseDown={event => event.preventDefault()}
                  onClick={() => choose(name)}
                  className="flex w-full items-center justify-between gap-2 px-3 h-11 text-ink hover:bg-paper aria-selected:bg-paper"
                >
                  <bdi className="truncate">#{name}</bdi>
                  <span className="text-muted-ink text-sm">{formatNumber(count, language)}</span>
                </button>
              ))}
            </div>
          )}

          <div className="flex gap-1" role="group" aria-label={t('Sort order')}>
            <button
              type="button"
              onClick={() => onSortByChange('date-desc')}
              aria-pressed={sortBy === 'date-desc'}
              className={`min-h-[36px] px-3.5 rounded-full border text-[15px] cursor-pointer transition-colors ${
                sortBy === 'date-desc'
                  ? 'bg-ink text-paper border-ink'
                  : 'bg-transparent text-ink border-control'
              }`}
            >
              {t('Newest first')}
            </button>
            <button
              type="button"
              onClick={() => onSortByChange('date-asc')}
              aria-pressed={sortBy === 'date-asc'}
              className={`min-h-[36px] px-3.5 rounded-full border text-[15px] cursor-pointer transition-colors ${
                sortBy === 'date-asc'
                  ? 'bg-ink text-paper border-ink'
                  : 'bg-transparent text-ink border-control'
              }`}
            >
              {t('Oldest first')}
            </button>
          </div>
        </div>
      )}

      {entries.length === 0 ? (
        hasActiveFilters ? (
          <p role="status" className="text-[13px] text-muted-ink py-8">
            {t('No journals match your search.')}
          </p>
        ) : (
          <div className="py-8 max-w-[460px]">
            <p className="text-[17px] text-ink mb-2 mt-0">{t('Nothing here yet.')}</p>
            {features.noteImport && onImportNotes && (
              <p className="text-[14px] text-muted-ink leading-[var(--lh-ui,1.6)] mb-5 mt-0">
                {t('Begin with a single sentence, or bring your existing notes.')}
                {features.echo ? ` ${t('Resurfacing needs a little history before anything can appear.')}` : ''}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onNewEntry}
                className="btn-primary min-h-[44px] px-5 text-[15px] font-medium cursor-pointer"
              >
                {t('Start writing')}
              </button>
              {features.noteImport && onImportNotes && (
                <button
                  type="button"
                  onClick={onImportNotes}
                  className="min-h-[44px] px-5 rounded-control bg-transparent border border-control text-[15px] text-ink hover:bg-panel transition-colors cursor-pointer"
                >
                  {t('Bring your notes')}
                </button>
              )}
            </div>
          </div>
        )
      ) : (
        <div id="list">
          {entries.map((entry, idx) => {
            const { monthKey, monthLabel, dayLabel } = getEntryDateParts(entry, { language, calendar });
            const showMonth = monthLabel !== '' && monthKey !== lastMonthKey;
            if (monthLabel !== '') {
              lastMonthKey = monthKey;
            }
            const isUnsynced = Boolean(unsyncedMap[entry.id]);

            const rowInner = (
              <>
                <span className="flex items-baseline justify-between gap-4">
                  <h2
                    className="m-0 mb-0.5 text-[18px] leading-[var(--lh-title,1.4)] font-semibold text-ink break-words flex-1 min-w-0 bidi-plaintext"
                    style={{ fontFamily: 'var(--font-write)' }}
                  >
                    {highlightText(entry.title, searchQuery)}
                  </h2>
                  <span className="flex items-center gap-2 shrink-0">
                    {isUnsynced && (
                      <span
                        className="inline-flex items-center gap-1 text-[12px] leading-[1.4] text-brand-text whitespace-nowrap"
                        title={t('Saved on this device')}
                      >
                        <CloudOff className="w-3 h-3" aria-hidden="true" />
                        <span>{t('Device only')}</span>
                      </span>
                    )}
                    <span className="text-[13px] leading-[1.4] font-medium text-muted-ink whitespace-nowrap opacity-55 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-55">
                      {highlightText(dayLabel, searchQuery)}
                    </span>
                  </span>
                </span>

                {entry.content && (
                  <p
                    className="m-0 text-[16px] leading-[var(--lh-write,1.6)] text-ink line-clamp-1"
                    style={{ fontFamily: 'var(--font-write)' }}
                  >
                    {renderContentPreview(entry.content, searchQuery)}
                  </p>
                )}
              </>
            );

            return (
              <React.Fragment key={entry.id}>
                {showMonth && (
                  <div
                    className={`text-[13px] leading-[1.4] font-medium text-muted-ink opacity-70 mb-[12px] ${
                      idx === 0 ? 'mt-0' : 'mt-[44px]'
                    }`}
                  >
                    {monthLabel}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => onSelectEntry(entry.id)}
                  className="group block w-full text-start bg-transparent border-0 p-0 mb-[28px] text-ink cursor-pointer"
                >
                  {rowInner}
                </button>
              </React.Fragment>
            );
          })}
        </div>
      )}

      <div ref={sentinelRef} className="h-4" />

      {isLoadingMore && (
        <div className="flex justify-center py-6">
          <WaitMark size={20} label={t('Loading...')} />
        </div>
      )}
    </div>
  );
};
