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

export function getDateLocale(lang: AppLanguage, calendar: AppCalendar = 'persian'): string {
  if (lang === 'fa') {
    return calendar === 'gregory' ? 'fa-IR-u-ca-gregory' : 'fa-IR-u-ca-persian';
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
