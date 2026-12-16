import { JournalEntry } from '@/types';
import {
  AppCalendar,
  AppLanguage,
  formatDate,
  getCalendarParts,
  parseDateInput,
} from '@/utils/localeFormat';
import { normalizeSearchText } from '@/utils/searchNormalize';

export interface EntryDateParts {
  monthKey: string;
  monthLabel: string;
  dayLabel: string;
  searchableText: string;
  timestamp: number;
}

export interface EntryDateOptions {
  language?: AppLanguage;
  calendar?: AppCalendar;
  referenceDate?: Date;
}

/**
 * Derive localized display labels, normalized searchable date tokens (including both English
 * Gregorian and Persian Jalali/Gregorian month/weekday/year names), and sort timestamp.
 */
export function getEntryDateParts(
  entry: JournalEntry,
  currentYearOrOptions?: number | EntryDateOptions,
): EntryDateParts {
  const opts: EntryDateOptions = typeof currentYearOrOptions === 'number'
    ? {
        language: 'en',
        calendar: 'gregory',
        referenceDate: new Date(currentYearOrOptions, 0, 1),
      }
    : (currentYearOrOptions ?? {});

  const lang: AppLanguage = opts.language ?? 'en';
  const calendar: AppCalendar = opts.calendar ?? 'persian';
  const raw = entry.created_at || entry.date;
  const parsed = raw ? parseDateInput(raw) : null;

  if (!parsed) {
    const fallback = entry.date || '';
    return {
      monthKey: 'undated',
      monthLabel: '',
      dayLabel: fallback,
      searchableText: normalizeSearchText(fallback),
      timestamp: 0,
    };
  }

  const refDate = opts.referenceDate ?? new Date();
  const displayParts = getCalendarParts(parsed.date, lang, calendar, refDate);
  const monthLabel = formatDate(raw!, lang, calendar, 'month', { referenceDate: refDate });
  const dayLabel = formatDate(raw!, lang, calendar, 'day', { referenceDate: refDate });
  const monthKey = displayParts ? `${displayParts.month}-${displayParts.year}` : monthLabel;

  // Include both Gregorian/English and Persian Jalali+Gregorian date words in normalized form so
  // users can search by "march", "آذر", "دوشنبه", "1404", "۱۴۰۴", "2026", etc.
  const enParts = getCalendarParts(parsed.date, 'en', 'gregory', refDate);
  const faJalaliParts = getCalendarParts(parsed.date, 'fa', 'persian', refDate);
  const faGregParts = getCalendarParts(parsed.date, 'fa', 'gregory', refDate);

  const tokens = [
    enParts && `${enParts.month} ${enParts.year} ${enParts.weekday} ${enParts.day}`,
    faJalaliParts && `${faJalaliParts.month} ${faJalaliParts.year} ${faJalaliParts.weekday} ${faJalaliParts.day}`,
    faGregParts && `${faGregParts.month} ${faGregParts.year} ${faGregParts.weekday} ${faGregParts.day}`,
  ].filter(Boolean).join(' ');

  return {
    monthKey,
    monthLabel,
    dayLabel,
    searchableText: normalizeSearchText(tokens),
    timestamp: parsed.date.getTime(),
  };
}
