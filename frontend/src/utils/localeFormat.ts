export type AppLanguage = 'en' | 'fa';
export type AppCalendar = 'persian' | 'gregory';
export type FormattedDateStyle = 'full' | 'short' | 'month' | 'day';

const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;

interface ParsedDateInput {
  date: Date;
  timeZone?: string;
}

export function parseDateInput(input: Date | string | number): ParsedDateInput | null {
  if (input instanceof Date) {
    return Number.isNaN(input.getTime()) ? null : { date: input };
  }
  if (typeof input === 'number') {
    const date = new Date(input);
    return Number.isNaN(date.getTime()) ? null : { date };
  }
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (!trimmed) return null;
    if (DATE_ONLY_RE.test(trimmed)) {
      const [y, m, d] = trimmed.split('-').map(Number);
      // Noon UTC with explicit UTC formatting prevents day roll-back in negative UTC offsets.
      const date = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
      return Number.isNaN(date.getTime()) ? null : { date, timeZone: 'UTC' };
    }
    const date = new Date(trimmed);
    return Number.isNaN(date.getTime()) ? null : { date };
  }
  return null;
}

export function getEffectiveCalendar(lang: AppLanguage, calendar: AppCalendar = 'persian'): AppCalendar {
  return lang === 'fa' && calendar === 'persian' ? 'persian' : 'gregory';
}

export function getDateLocale(lang: AppLanguage, calendar: AppCalendar = 'persian'): string {
  if (lang === 'fa') {
    return getEffectiveCalendar(lang, calendar) === 'gregory'
      ? 'fa-IR-u-ca-gregory'
      : 'fa-IR-u-ca-persian';
  }
  return 'en-GB';
}

function getDatePartsRecord(
  date: Date,
  locale: string,
  timeZone?: string,
): Record<string, string> {
  const formatter = new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    ...(timeZone ? { timeZone } : {}),
  });
  const parts: Record<string, string> = {};
  for (const part of formatter.formatToParts(date)) {
    parts[part.type] = part.value;
  }
  return parts;
}

export function formatDate(
  input: Date | string | number,
  lang: AppLanguage,
  calendar: AppCalendar = 'persian',
  style: FormattedDateStyle = 'full',
  options?: { referenceDate?: Date; timeZone?: string },
): string {
  const parsed = parseDateInput(input);
  if (!parsed) {
    return typeof input === 'string' ? input : '';
  }

  const locale = getDateLocale(lang, calendar);
  const effectiveTz = options?.timeZone ?? parsed.timeZone;
  const parts = getDatePartsRecord(parsed.date, locale, effectiveTz);
  const nowParts = getDatePartsRecord(options?.referenceDate ?? new Date(), locale, effectiveTz);
  const sameYear = parts.year === nowParts.year;

  if (style === 'day') {
    return `${parts.weekday} ${parts.day}`;
  }
  if (style === 'month') {
    return sameYear ? parts.month : `${parts.month} ${parts.year}`;
  }
  if (style === 'short') {
    const base = `${parts.day} ${parts.month}`;
    return sameYear ? base : `${base} ${parts.year}`;
  }

  const fullBase = lang === 'en'
    ? `${parts.weekday}, ${parts.day} ${parts.month}`
    : `${parts.weekday} ${parts.day} ${parts.month}`;
  return sameYear ? fullBase : `${fullBase} ${parts.year}`;
}

export function formatCompactDate(
  input: Date | string | number,
  lang: AppLanguage,
  calendar: AppCalendar = 'persian',
  includeTime = false,
): string {
  const parsed = parseDateInput(input);
  if (!parsed) {
    return typeof input === 'string' ? input : '';
  }
  const locale = getDateLocale(lang, calendar);
  const options: Intl.DateTimeFormatOptions = includeTime
    ? {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        ...(parsed.timeZone ? { timeZone: parsed.timeZone } : {}),
      }
    : {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        ...(parsed.timeZone ? { timeZone: parsed.timeZone } : {}),
      };
  return new Intl.DateTimeFormat(locale, options).format(parsed.date);
}

export function formatEntryDateStamp(
  input: Date | string | number,
  lang: AppLanguage,
  calendar: AppCalendar = 'persian',
): string {
  return formatDate(input, lang, calendar, 'full');
}

export function formatNumber(value: number, lang: AppLanguage): string {
  return new Intl.NumberFormat(lang === 'fa' ? 'fa-IR' : 'en-US').format(value);
}

export function formatTimeShort(
  input: Date | string | number,
  lang: AppLanguage,
  calendar: AppCalendar = 'persian',
): string {
  const parsed = parseDateInput(input);
  if (!parsed) return '';
  const locale = getDateLocale(lang, calendar);
  return new Intl.DateTimeFormat(locale, {
    hour: 'numeric',
    minute: '2-digit',
  }).format(parsed.date);
}

export function getCalendarParts(
  input: Date | string | number,
  lang: AppLanguage,
  calendar: AppCalendar = 'persian',
  referenceDate?: Date,
): {
  weekday: string;
  day: string;
  month: string;
  year: string;
  sameYear: boolean;
} | null {
  const parsed = parseDateInput(input);
  if (!parsed) return null;
  const locale = getDateLocale(lang, calendar);
  const p = getDatePartsRecord(parsed.date, locale, parsed.timeZone);
  const nowP = getDatePartsRecord(referenceDate ?? new Date(), locale, parsed.timeZone);
  return {
    weekday: p.weekday || '',
    day: p.day || '',
    month: p.month || '',
    year: p.year || '',
    sameYear: p.year === nowP.year,
  };
}

export interface LocalDateTimeParts {
  gy: number;
  gm: number;
  gd: number;
  hour: number;
  minute: number;
}

export interface CalendarYmd {
  year: number;
  month: number;
  day: number;
}

export interface CalendarGridDay {
  day: number;
  label: string;
  gy: number;
  gm: number;
  gd: number;
  isToday: boolean;
}

export interface CalendarMonthGrid {
  monthLabel: string;
  weekdayHeaders: string[];
  leadingEmpty: number;
  days: CalendarGridDay[];
}

const DAY_MS = 86_400_000;
const PERSIAN_NUMERIC_FMT = new Intl.DateTimeFormat('en-US-u-ca-persian', {
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  timeZone: 'UTC',
});

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function parseLocalDateTimeString(val: string, fallback = new Date()): LocalDateTimeParts {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec((val || '').trim());
  if (m) {
    return {
      gy: Number(m[1]),
      gm: Number(m[2]),
      gd: Number(m[3]),
      hour: Number(m[4]),
      minute: Number(m[5]),
    };
  }
  return {
    gy: fallback.getFullYear(),
    gm: fallback.getMonth() + 1,
    gd: fallback.getDate(),
    hour: fallback.getHours(),
    minute: fallback.getMinutes(),
  };
}

export function formatLocalDateTimeString(
  gy: number,
  gm: number,
  gd: number,
  hour: number,
  minute: number,
): string {
  return `${String(gy).padStart(4, '0')}-${pad2(gm)}-${pad2(gd)}T${pad2(hour)}:${pad2(minute)}`;
}

export function toCalendarDate(gy: number, gm: number, gd: number, cal: AppCalendar): CalendarYmd {
  if (cal === 'gregory') {
    return { year: gy, month: gm, day: gd };
  }
  const d = new Date(Date.UTC(gy, gm - 1, gd, 12, 0, 0));
  const parts: Record<string, string> = {};
  for (const part of PERSIAN_NUMERIC_FMT.formatToParts(d)) {
    parts[part.type] = part.value;
  }
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
  };
}

export function fromCalendarDate(
  calYear: number,
  calMonth: number,
  calDay: number,
  cal: AppCalendar,
): { gy: number; gm: number; gd: number } {
  if (cal === 'gregory') {
    const d = new Date(Date.UTC(calYear, calMonth - 1, calDay, 12, 0, 0));
    return { gy: d.getUTCFullYear(), gm: d.getUTCMonth() + 1, gd: d.getUTCDate() };
  }
  // Jalali months 1..6 precede Nowruz + (m-1)*30 + up to 6 extra days; narrow cleanly using ICU parts.
  let utcMs = Date.UTC(calYear + 621, 2, 20, 12, 0, 0) + ((calMonth - 1) * 30 + (calDay - 1)) * DAY_MS;
  for (let i = 0; i < 8; i++) {
    const cur = new Date(utcMs);
    const p = toCalendarDate(cur.getUTCFullYear(), cur.getUTCMonth() + 1, cur.getUTCDate(), 'persian');
    if (p.year === calYear && p.month === calMonth && p.day === calDay) {
      return { gy: cur.getUTCFullYear(), gm: cur.getUTCMonth() + 1, gd: cur.getUTCDate() };
    }
    const deltaDays = (calYear - p.year) * 365 + (calMonth - p.month) * 30 + (calDay - p.day);
    utcMs += (deltaDays === 0 ? 1 : deltaDays) * DAY_MS;
  }
  const fallback = new Date(utcMs);
  return { gy: fallback.getUTCFullYear(), gm: fallback.getUTCMonth() + 1, gd: fallback.getUTCDate() };
}

export function buildCalendarMonthGrid(
  viewYear: number,
  viewMonth: number,
  lang: AppLanguage,
  calendar: AppCalendar = 'persian',
  todayGregorian?: { gy: number; gm: number; gd: number },
): CalendarMonthGrid {
  const effectiveCal = getEffectiveCalendar(lang, calendar);
  const locale = getDateLocale(lang, calendar);
  const firstG = fromCalendarDate(viewYear, viewMonth, 1, effectiveCal);
  const firstUtc = new Date(Date.UTC(firstG.gy, firstG.gm - 1, firstG.gd, 12, 0, 0));

  const monthLabel = new Intl.DateTimeFormat(locale, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(firstUtc);

  // Start week on Saturday (6) in Persian locale/calendar, Monday (1) in English.
  const weekStart = lang === 'fa' || effectiveCal === 'persian' ? 6 : 1;
  const weekdayFmt = new Intl.DateTimeFormat(locale, {
    weekday: lang === 'fa' ? 'narrow' : 'short',
    timeZone: 'UTC',
  });
  const weekdayHeaders: string[] = [];
  for (let i = 0; i < 7; i++) {
    const targetDay = (weekStart + i) % 7;
    // 2026-12-13 is Sunday (UTCDay === 0).
    const sampleDate = new Date(Date.UTC(2026, 11, 13 + targetDay, 12, 0, 0));
    const label = weekdayFmt.format(sampleDate);
    weekdayHeaders.push(lang === 'fa' ? label : label.slice(0, 2));
  }

  const leadingEmpty = (firstUtc.getUTCDay() - weekStart + 7) % 7;
  const now = new Date();
  const today = todayGregorian ?? {
    gy: now.getFullYear(),
    gm: now.getMonth() + 1,
    gd: now.getDate(),
  };

  const days: CalendarGridDay[] = [];
  for (let offset = 0; offset < 32; offset++) {
    const cellUtc = new Date(firstUtc.getTime() + offset * DAY_MS);
    const gy = cellUtc.getUTCFullYear();
    const gm = cellUtc.getUTCMonth() + 1;
    const gd = cellUtc.getUTCDate();
    const calParts = toCalendarDate(gy, gm, gd, effectiveCal);
    if (calParts.year !== viewYear || calParts.month !== viewMonth) break;
    days.push({
      day: calParts.day,
      label: formatNumber(calParts.day, lang),
      gy,
      gm,
      gd,
      isToday: gy === today.gy && gm === today.gm && gd === today.gd,
    });
  }

  return { monthLabel, weekdayHeaders, leadingEmpty, days };
}
