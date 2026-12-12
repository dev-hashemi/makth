import { JournalEntry } from '@/types';

export interface EntryDateParts {
  monthKey: string;
  monthLabel: string;
  dayLabel: string;
  searchableText: string;
  timestamp: number;
}

/**
 * Derive display labels, searchable date tokens, and sort timestamp from an entry,
 * falling back to `entry.date` when `created_at` is absent on local drafts.
 */
export function getEntryDateParts(entry: JournalEntry, currentYear: number): EntryDateParts {
  const raw = entry.created_at || entry.date;
  const parsed = raw ? new Date(raw) : null;
  if (!parsed || Number.isNaN(parsed.getTime())) {
    const fallback = entry.date || '';
    return {
      monthKey: 'undated',
      monthLabel: '',
      dayLabel: fallback,
      searchableText: fallback.toLowerCase(),
      timestamp: 0,
    };
  }

  const monthName = parsed.toLocaleString('en-US', { month: 'long' });
  const year = parsed.getFullYear();
  const weekday = parsed.toLocaleString('en-US', { weekday: 'long' });
  const day = parsed.getDate();
  const monthLabel = year === currentYear ? monthName : `${monthName} ${year}`;
  const dayLabel = `${weekday} ${day}`;

  return {
    monthKey: `${monthName}-${year}`,
    monthLabel,
    dayLabel,
    searchableText: `${monthName} ${year} ${weekday} ${day}`.toLowerCase(),
    timestamp: parsed.getTime(),
  };
}
