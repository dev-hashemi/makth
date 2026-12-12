import React, { useState, useEffect, useRef, useSyncExternalStore } from 'react';
import { Tag, Search, CloudOff, UnfoldVertical, Settings2 } from 'lucide-react';
import { JournalEntry, FontStyle, ContentFontSize } from '@/types';
import { features } from '@/config/features';
import { Mark, WaitMark } from '@components/common';
import { getUnsyncedEntriesSnapshot, subscribeUnsyncedChanges } from '@utils/offlineStorage';
import { formatTagStyle } from '@utils/tagUtils';
import { detectRTL, detectLineDirection } from '@utils/textDirection';

type SortOption = 'date-desc' | 'date-asc';
type TagMode = 'or' | 'and';

interface JournalTimelineProps {
  entries: JournalEntry[];
  allTags: string[];
  tagColorMap: Record<string, string | null>;
  font: FontStyle;
  fontSize: ContentFontSize;
  searchQuery: string;
  selectedTags: string[];
  tagMode: TagMode;
  sortBy: SortOption;
  showFilters: boolean;
  onSearchChange: (query: string) => void;
  onTagToggle: (tag: string) => void;
  onTagModeChange: (mode: TagMode) => void;
  onSortByChange: (sort: SortOption) => void;
  onFilterToggle: () => void;
  onClearFilters: () => void;
  onManageTags: () => void;
  onSelectEntry: (id: number | string) => void;
  onNewEntry: () => void;
  onStartChat: (entry: JournalEntry) => void;
  onDeleteEntry: (id: number | string) => void;
  isLoadingMore: boolean;
  hasMore: boolean;
  onLoadMore: () => void;
}

function getContrastTextColor(hexColor: string): string {
  const hex = hexColor.replace('#', '');
  if (hex.length !== 6) return '#ffffff';
  const r = parseInt(hex.substring(0, 2), 16);
  const g = parseInt(hex.substring(2, 4), 16);
  const b = parseInt(hex.substring(4, 6), 16);
  const yiq = (r * 299 + g * 587 + b * 114) / 1000;
  return yiq >= 140 ? '#1e293b' : '#ffffff';
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function highlightText(text: string, query: string): React.ReactNode {
  const trimmed = query.trim();
  if (!trimmed || !text) return text;
  const regex = new RegExp(`(${escapeRegExp(trimmed)})`, 'ig');
  const parts = text.split(regex);
  if (parts.length === 1) return text;
  const lowerQuery = trimmed.toLowerCase();
  return parts.map((part, idx) =>
    part.toLowerCase() === lowerQuery ? <mark key={idx}>{part}</mark> : part
  );
}

function renderContentPreview(text: string, query: string): React.ReactNode {
  const lines = text.split('\n');
  return lines.map((line, index) => (
    <span key={index} style={{ direction: detectLineDirection(line), display: 'block' }}>
      {line ? highlightText(line, query) : '\u00A0'}
    </span>
  ));
}

function getEntryDateParts(entry: JournalEntry, currentYear: number): {
  monthKey: string;
  monthLabel: string;
  dayLabel: string;
} {
  const raw = entry.created_at || entry.date;
  const parsed = raw ? new Date(raw) : null;
  if (!parsed || Number.isNaN(parsed.getTime())) {
    return {
      monthKey: 'undated',
      monthLabel: '',
      dayLabel: entry.date || '',
    };
  }
  const monthName = parsed.toLocaleString('en-US', { month: 'long' });
  const year = parsed.getFullYear();
  const weekday = parsed.toLocaleString('en-US', { weekday: 'long' });
  const day = parsed.getDate();
  return {
    monthKey: `${monthName}-${year}`,
    monthLabel: year === currentYear ? monthName : `${monthName} ${year}`,
    dayLabel: `${weekday} ${day}`,
  };
}

export const JournalTimeline: React.FC<JournalTimelineProps> = ({
  entries,
  allTags,
  tagColorMap,
  font: _font,
  fontSize: _fontSize,
  searchQuery,
  selectedTags,
  tagMode,
  sortBy,
  showFilters,
  onSearchChange,
  onTagToggle,
  onTagModeChange,
  onSortByChange,
  onFilterToggle,
  onClearFilters,
  onManageTags,
  onSelectEntry,
  onNewEntry,
  onStartChat: _onStartChat,
  onDeleteEntry: _onDeleteEntry,
  isLoadingMore,
  hasMore,
  onLoadMore,
}) => {
  const MAX_VISIBLE_TAGS = 4;
  const hasActiveFilters = searchQuery.trim() !== '' || selectedTags.length > 0;
  const [searchOpen, setSearchOpen] = useState(() => searchQuery.trim() !== '');
  const isSearchOpen = searchOpen || searchQuery.trim() !== '';
  const searchInputRef = useRef<HTMLInputElement>(null);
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

  const currentYear = new Date().getFullYear();
  let lastMonthKey = '';

  return (
    <div className="w-full max-w-[640px] mx-auto px-5 min-[900px]:px-0 pb-8 min-[900px]:pb-14">
      <header className="flex items-center justify-between gap-2 pt-5 pb-6 min-[900px]:pt-10">
        <h1 className="m-0 text-[28px] leading-[1.2] font-medium flex items-center gap-2 text-ink">
          <span className="min-[900px]:hidden">
            <Mark size={30} />
          </span>
          Journal
        </h1>

        <button
          type="button"
          onClick={handleSearchToggle}
          aria-label="Search"
          aria-expanded={isSearchOpen}
          className="w-[44px] h-[44px] inline-flex items-center justify-center rounded-control text-ink bg-transparent border-0 cursor-pointer shrink-0 hover:bg-panel transition-colors"
        >
          <Search className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />
        </button>
      </header>

      {isSearchOpen && (
        <div className="flex flex-col gap-4 mb-6">
          <label
            htmlFor="journal-search"
            className="flex flex-col gap-1.5 text-[13px] leading-[1.4] font-medium text-ink"
          >
            Search your journal
            <input
              id="journal-search"
              ref={searchInputRef}
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              autoComplete="off"
              className="input-field min-h-[44px] w-full px-3 py-2 text-[16px] font-normal text-ink"
            />
          </label>

          <div className="flex gap-1" role="group" aria-label="Sort order">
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
              Newest first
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
              Oldest first
            </button>
          </div>
        </div>
      )}

      {features.tagUI && (
        <div className="mb-6">
          <button
            type="button"
            onClick={onFilterToggle}
            className="text-[13px] text-muted-ink hover:text-ink transition-colors"
          >
            {showFilters ? 'Hide Filters' : 'Show Filters'}
          </button>

          {showFilters && (
            <div className="mt-3 p-4 rounded-menu bg-panel space-y-3">
              {allTags.length > 0 && (
                <div>
                  <label className="text-xs font-medium text-muted-ink mb-1 block">
                    Filter by Tags
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {allTags.map((tag) => {
                      const color = tagColorMap[tag];
                      const isSelected = selectedTags.includes(tag);
                      const textColor = isSelected && color ? getContrastTextColor(color) : undefined;
                      return (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => onTagToggle(tag)}
                          className={`px-2.5 py-1 rounded-full text-xs transition-colors ${
                            isSelected
                              ? color ? '' : 'btn-primary'
                              : 'bg-paper text-muted-ink hover:text-ink'
                          }`}
                          style={isSelected && color ? { backgroundColor: color, color: textColor } : {}}
                        >
                          {tag}
                        </button>
                      );
                    })}
                  </div>
                  {selectedTags.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 mt-2">
                      <button
                        type="button"
                        onClick={() => onTagModeChange(tagMode === 'or' ? 'and' : 'or')}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs text-muted-ink hover:text-ink"
                      >
                        <UnfoldVertical className="w-3 h-3" />
                        {tagMode === 'or' ? 'Match any (OR)' : 'Match all (AND)'}
                      </button>
                      <button
                        type="button"
                        onClick={onClearFilters}
                        className="text-xs text-muted-ink hover:underline"
                      >
                        Clear filters
                      </button>
                    </div>
                  )}
                </div>
              )}
              {allTags.length > 0 && (
                <div className="pt-2 border-t border-line">
                  <button
                    type="button"
                    onClick={onManageTags}
                    className="flex items-center gap-2 text-xs text-muted-ink hover:text-ink transition-colors"
                  >
                    <Settings2 className="w-3 h-3" />
                    Manage Tags
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {entries.length === 0 ? (
        hasActiveFilters ? (
          <p role="status" className="text-[13px] text-muted-ink py-8">
            No journals match your search.
          </p>
        ) : (
          <div className="py-8">
            <p className="text-ink mb-4">Nothing here yet.</p>
            <button
              type="button"
              onClick={onNewEntry}
              className="btn-primary min-h-[44px] px-5 text-[15px] font-medium cursor-pointer"
            >
              Start Writing
            </button>
          </div>
        )
      ) : (
        <div id="list">
          {entries.map((entry, idx) => {
            const { monthKey, monthLabel, dayLabel } = getEntryDateParts(entry, currentYear);
            const showMonth = monthLabel !== '' && monthKey !== lastMonthKey;
            if (monthLabel !== '') {
              lastMonthKey = monthKey;
            }
            const isUnsynced = Boolean(unsyncedMap[entry.id]);

            const rowInner = (
              <>
                <span className="flex items-baseline justify-between gap-4">
                  <h2
                    className="m-0 mb-0.5 text-[18px] leading-[1.4] font-semibold text-ink break-words flex-1 min-w-0"
                    style={{
                      fontFamily: 'var(--font-write)',
                      direction: detectRTL(entry.title) ? 'rtl' : 'ltr',
                    }}
                  >
                    {highlightText(entry.title, searchQuery)}
                  </h2>
                  <span className="flex items-center gap-2 shrink-0">
                    {isUnsynced && (
                      <span
                        className="inline-flex items-center gap-1 text-[12px] leading-[1.4] text-brand-text whitespace-nowrap"
                        title="Saved on this device"
                      >
                        <CloudOff className="w-3 h-3" aria-hidden="true" />
                        <span>Device only</span>
                      </span>
                    )}
                    <span className="text-[13px] leading-[1.4] font-medium text-muted-ink whitespace-nowrap opacity-55 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-55">
                      {dayLabel}
                    </span>
                  </span>
                </span>

                {features.tagUI && entry.tags && entry.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 my-1.5">
                    {entry.tags.slice(0, MAX_VISIBLE_TAGS).map((tag, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onTagToggle(tag);
                        }}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs hover:opacity-90 transition-opacity"
                        style={formatTagStyle(tagColorMap[tag])}
                      >
                        <Tag className="w-3 h-3" />
                        {tag}
                      </button>
                    ))}
                    {entry.tags.length > MAX_VISIBLE_TAGS && (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs text-muted-ink">
                        +{entry.tags.length - MAX_VISIBLE_TAGS}
                      </span>
                    )}
                  </div>
                )}

                {entry.content && (
                  <p
                    className="m-0 text-[16px] leading-[1.6] text-ink line-clamp-1"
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
                {features.tagUI ? (
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => onSelectEntry(entry.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectEntry(entry.id);
                      }
                    }}
                    className="group block w-full text-start bg-transparent border-0 p-0 mb-[28px] text-ink cursor-pointer"
                  >
                    {rowInner}
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => onSelectEntry(entry.id)}
                    className="group block w-full text-start bg-transparent border-0 p-0 mb-[28px] text-ink cursor-pointer"
                  >
                    {rowInner}
                  </button>
                )}
              </React.Fragment>
            );
          })}
        </div>
      )}

      <div ref={sentinelRef} className="h-4" />

      {isLoadingMore && (
        <div className="flex justify-center py-6">
          <WaitMark size={20} label="Loading..." />
        </div>
      )}
    </div>
  );
};
