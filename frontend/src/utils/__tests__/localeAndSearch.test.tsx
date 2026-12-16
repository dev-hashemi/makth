import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import {
  formatDate,
  formatCompactDate,
  formatNumber,
  parseDateInput,
} from '@/utils/localeFormat';
import {
  normalizeSearchText,
  findNormalizedHighlightRanges,
  hasArabicScript,
} from '@/utils/searchNormalize';
import { getEntryDateParts } from '@/components/journal/dateUtils';
import { parseHashTags, tagPrefix, journalSearch } from '@/utils/tagUtils';
import { ThemeProvider, useTheme } from '@/contexts/ThemeContext';
import i18n from '@/i18n';

vi.mock('@/utils/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/utils/api')>();
  return {
    ...actual,
    api: {
      ...actual.api,
      get: vi.fn().mockResolvedValue({}),
      put: vi.fn().mockResolvedValue({}),
    },
  };
});

describe('localeFormat & dateUtils', () => {
  const ref = new Date('2026-12-01T12:00:00Z');

  it('formats English dates in en-GB order and omits current year', () => {
    expect(formatDate('2026-12-01', 'en', 'gregory', 'full', { referenceDate: ref })).toBe(
      'Tuesday, 1 December',
    );
    expect(formatDate('2025-12-01', 'en', 'gregory', 'full', { referenceDate: ref })).toBe(
      'Monday, 1 December 2025',
    );
    expect(formatDate('2026-12-01', 'en', 'gregory', 'short', { referenceDate: ref })).toBe(
      '1 December',
    );
    expect(formatDate('2026-12-01', 'en', 'gregory', 'month', { referenceDate: ref })).toBe(
      'December',
    );
    expect(formatDate('2026-12-01', 'en', 'gregory', 'day', { referenceDate: ref })).toBe(
      'Tuesday 1',
    );
  });

  it('parses YYYY-MM-DD at noon UTC to prevent timezone roll-back', () => {
    const parsed = parseDateInput('2026-03-21');
    expect(parsed).not.toBeNull();
    expect(parsed!.timeZone).toBe('UTC');
    expect(parsed!.date.getUTCHours()).toBe(12);
    expect(formatDate('2026-03-21', 'en', 'gregory', 'short', { referenceDate: ref })).toBe(
      '21 March',
    );
  });

  it('formats Persian Jalali and Gregorian dates and omits same-calendar year', () => {
    // 2026-12-01 is ۱۰ آذر ۱۴۰۵ (سه‌شنبه) in Jalali
    const jalali = formatDate('2026-12-01', 'fa', 'persian', 'full', { referenceDate: ref });
    expect(jalali).toContain('آذر');
    expect(jalali).toContain('۱۰');
    expect(jalali).not.toContain('۱۴۰۵');

    // Cross-year in Jalali (2025-12-01 -> ۱۴۰۴)
    const prevJalali = formatDate('2025-12-01', 'fa', 'persian', 'full', { referenceDate: ref });
    expect(prevJalali).toContain('۱۴۰۴');

    // Persian Gregorian (2026-12-01 -> ۱۰ دسامبر)
    const faGreg = formatDate('2026-12-01', 'fa', 'gregory', 'full', { referenceDate: ref });
    expect(faGreg).toContain('دسامبر');
    expect(faGreg).not.toContain('۲۰۲۶');
  });

  it('formats numbers cleanly per locale', () => {
    expect(formatNumber(1234, 'en')).toBe('1,234');
    expect(formatNumber(42, 'fa')).toBe('۴۲');
    expect(formatCompactDate('2026-12-01', 'fa', 'persian')).toContain('۱۴۰۵');
  });

  it('builds searchable date tokens across English Gregorian and Persian calendars', () => {
    const entry = {
      id: '1',
      title: '',
      content: '',
      tags: [],
      date: '2026-12-01',
      created_at: '2026-12-01T12:00:00Z',
    };
    const parts = getEntryDateParts(entry, {
      language: 'fa',
      calendar: 'persian',
      referenceDate: ref,
    });
    expect(parts.monthLabel).toBe('آذر');
    expect(parts.searchableText).toContain('آذر');
    expect(parts.searchableText).toContain('december');
    expect(parts.searchableText).toContain('1405');
    expect(parts.searchableText).toContain('2026');
  });
});

describe('searchNormalize & ZWNJ highlights', () => {
  it('normalizes Arabic Yeh/Kaf, digits, ZWNJ, tatweel, and diacritics consistently', () => {
    expect(normalizeSearchText('مي‌روم كِتابِ ۱۴۰۴ و ١٢٣')).toBe('می روم کتاب 1404 و 123');
    expect(normalizeSearchText('مـکـث')).toBe('مکث');
    expect(hasArabicScript('سلام world')).toBe(true);
    expect(hasArabicScript('Hello world')).toBe(false);
  });

  it('maps highlight offsets cleanly back onto unnormalized text preserving ZWNJ and tatweel', () => {
    const raw = 'امروز مـي\u200Cروم كِتاب بخرم';
    const ranges = findNormalizedHighlightRanges(raw, 'می روم کتاب');
    expect(ranges).toHaveLength(1);
    const [start, end] = ranges[0];
    expect(raw.slice(start, end)).toBe('مـي\u200Cروم كِتاب');
  });
});

describe('Persian hashtag parsing', () => {
  it('parses and completes Persian and mixed tags with ZWNJ', () => {
    expect(parseHashTags('یادداشت #کار و #نوشته_روزانه و #work')).toEqual([
      'کار',
      'نوشته_روزانه',
      'work',
    ]);
    expect(tagPrefix('در حال نوشتن #کا', true)).toBe('کا');
    expect(journalSearch('کتاب #کار')).toEqual({ search: 'کتاب', tagMode: 'and', tags: ['کار'] });
  });
});

describe('ThemeContext language & calendar switching', () => {
  const originalNavigatorLanguage = navigator.language;

  function Harness() {
    const { language, calendar, setLanguage, setCalendar } = useTheme();
    return (
      <div>
        <span data-testid="lang">{language}</span>
        <span data-testid="cal">{calendar}</span>
        <button type="button" onClick={() => setLanguage('fa')}>to-fa</button>
        <button type="button" onClick={() => setLanguage('en')}>to-en</button>
        <button type="button" onClick={() => setCalendar('gregory')}>to-gregory</button>
      </div>
    );
  }

  beforeEach(() => {
    localStorage.clear();
    if (!window.matchMedia) {
      window.matchMedia = vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })) as unknown as typeof window.matchMedia;
    }
  });

  afterEach(() => {
    Object.defineProperty(navigator, 'language', {
      value: originalNavigatorLanguage,
      configurable: true,
    });
    localStorage.clear();
    void i18n.changeLanguage('en');
    document.documentElement.lang = 'en';
    document.documentElement.dir = 'ltr';
    document.documentElement.setAttribute('data-lang', 'en');
  });

  it('detects browser Persian locale on first visit when localStorage is empty', () => {
    Object.defineProperty(navigator, 'language', { value: 'fa-IR', configurable: true });
    render(
      <ThemeProvider>
        <Harness />
      </ThemeProvider>,
    );
    expect(screen.getByTestId('lang').textContent).toBe('fa');
    expect(screen.getByTestId('cal').textContent).toBe('persian');
    expect(document.documentElement.lang).toBe('fa');
    expect(document.documentElement.dir).toBe('rtl');
    expect(document.documentElement.getAttribute('data-lang')).toBe('fa');
    expect(document.title).toBe('مکث');
  });

  it('switches language and calendar without reload and updates html attributes + storage', () => {
    Object.defineProperty(navigator, 'language', { value: 'en-US', configurable: true });
    render(
      <ThemeProvider>
        <Harness />
      </ThemeProvider>,
    );
    expect(document.documentElement.dir).toBe('ltr');

    fireEvent.click(screen.getByText('to-fa'));
    expect(document.documentElement.lang).toBe('fa');
    expect(document.documentElement.dir).toBe('rtl');
    expect(document.documentElement.getAttribute('data-lang')).toBe('fa');
    expect(document.title).toBe('مکث');
    expect(i18n.language).toBe('fa');

    fireEvent.click(screen.getByText('to-gregory'));
    expect(screen.getByTestId('cal').textContent).toBe('gregory');
    const stored = JSON.parse(localStorage.getItem('my-inner-pages-theme') || '{}');
    expect(stored.language).toBe('fa');
    expect(stored.calendar).toBe('gregory');

    fireEvent.click(screen.getByText('to-en'));
    expect(document.documentElement.dir).toBe('ltr');
    expect(document.documentElement.lang).toBe('en');
    expect(document.title).toBe('makth');
  });
});
