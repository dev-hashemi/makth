import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { ModalPortal } from '@components/common/ModalPortal';
import {
  AppCalendar,
  AppLanguage,
  buildCalendarMonthGrid,
  formatLocalDateTimeString,
  formatNumber,
  getEffectiveCalendar,
  parseLocalDateTimeString,
  toCalendarDate,
} from '@utils/localeFormat';

interface JournalDatePickerProps {
  isOpen: boolean;
  anchorRef: React.RefObject<HTMLButtonElement | null>;
  entryDate: string;
  language: AppLanguage;
  calendar: AppCalendar;
  onChange: (nextVal: string) => void;
  onClose: () => void;
}

const POPOVER_WIDTH = 292;
const VIEWPORT_MARGIN = 12;

export const JournalDatePicker: React.FC<JournalDatePickerProps> = ({
  isOpen,
  anchorRef,
  entryDate,
  language,
  calendar,
  onChange,
  onClose,
}) => {
  const { t } = useTranslation();
  const popoverRef = useRef<HTMLDivElement>(null);
  const effectiveCal = getEffectiveCalendar(language, calendar);
  const parsed = useMemo(() => parseLocalDateTimeString(entryDate), [entryDate]);
  const selectedCal = useMemo(
    () => toCalendarDate(parsed.gy, parsed.gm, parsed.gd, effectiveCal),
    [parsed.gy, parsed.gm, parsed.gd, effectiveCal],
  );

  const [viewYm, setViewYm] = useState<{ year: number; month: number }>({
    year: selectedCal.year,
    month: selectedCal.month,
  });
  const [hourStr, setHourStr] = useState(() => String(parsed.hour).padStart(2, '0'));
  const [minuteStr, setMinuteStr] = useState(() => String(parsed.minute).padStart(2, '0'));
  const [coords, setCoords] = useState<{ top: number; left: number }>({ top: 0, left: VIEWPORT_MARGIN });

  useEffect(() => {
    if (!isOpen) return;
    setViewYm({ year: selectedCal.year, month: selectedCal.month });
    setHourStr(String(parsed.hour).padStart(2, '0'));
    setMinuteStr(String(parsed.minute).padStart(2, '0'));
  }, [isOpen, selectedCal.year, selectedCal.month, parsed.hour, parsed.minute]);

  useLayoutEffect(() => {
    if (!isOpen) return;
    const updatePosition = () => {
      const btn = anchorRef.current;
      const popHeight = popoverRef.current?.offsetHeight ?? 340;
      if (!btn) return;
      const rect = btn.getBoundingClientRect();
      const isRtl = document.documentElement.dir === 'rtl';
      const maxLeft = Math.max(VIEWPORT_MARGIN, window.innerWidth - POPOVER_WIDTH - VIEWPORT_MARGIN);
      const rawLeft = isRtl ? rect.right - POPOVER_WIDTH : rect.left;
      const left = Math.min(maxLeft, Math.max(VIEWPORT_MARGIN, rawLeft));
      const fitsBelow = rect.bottom + 8 + popHeight <= window.innerHeight - VIEWPORT_MARGIN;
      const top = fitsBelow
        ? rect.bottom + 8
        : Math.max(VIEWPORT_MARGIN, rect.top - popHeight - 8);
      setCoords({ top, left });
    };
    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [isOpen, anchorRef]);

  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (popoverRef.current?.contains(target) || anchorRef.current?.contains(target)) return;
      onClose();
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
        anchorRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [isOpen, onClose, anchorRef]);

  const grid = useMemo(
    () => buildCalendarMonthGrid(viewYm.year, viewYm.month, language, effectiveCal),
    [viewYm.year, viewYm.month, language, effectiveCal],
  );

  if (!isOpen) return null;

  const stepMonth = (delta: -1 | 1) => {
    setViewYm(({ year, month }) => {
      const nextMonth = month + delta;
      if (nextMonth < 1) return { year: year - 1, month: 12 };
      if (nextMonth > 12) return { year: year + 1, month: 1 };
      return { year, month: nextMonth };
    });
  };

  const commitTime = (nextHourRaw: string, nextMinRaw: string) => {
    const hNum = Math.min(23, Math.max(0, Number.parseInt(nextHourRaw, 10) || 0));
    const mNum = Math.min(59, Math.max(0, Number.parseInt(nextMinRaw, 10) || 0));
    setHourStr(String(hNum).padStart(2, '0'));
    setMinuteStr(String(mNum).padStart(2, '0'));
    onChange(formatLocalDateTimeString(parsed.gy, parsed.gm, parsed.gd, hNum, mNum));
  };

  const handleSelectToday = () => {
    const now = new Date();
    const gy = now.getFullYear();
    const gm = now.getMonth() + 1;
    const gd = now.getDate();
    const todayCal = toCalendarDate(gy, gm, gd, effectiveCal);
    setViewYm({ year: todayCal.year, month: todayCal.month });
    onChange(formatLocalDateTimeString(gy, gm, gd, parsed.hour, parsed.minute));
  };

  return (
    <ModalPortal>
      <div
        ref={popoverRef}
        role="dialog"
        aria-modal="false"
        aria-label={t('Choose date and time')}
        data-quiet-safe="true"
        style={{ top: coords.top, left: coords.left, width: POPOVER_WIDTH }}
        className="fixed z-50 max-w-[calc(100vw-24px)] bg-paper text-ink border border-line rounded-menu p-3.5 shadow-[0_12px_32px_rgba(0,0,0,0.16)] makth-modal-in"
      >
        <div className="flex items-center justify-between gap-2 mb-3">
          <button
            type="button"
            onClick={() => stepMonth(-1)}
            aria-label={t('Previous month')}
            className="w-8 h-8 inline-flex items-center justify-center rounded-control text-muted-ink hover:text-ink hover:bg-panel transition-colors bg-transparent border-0 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4 rtl:rotate-180" aria-hidden="true" />
          </button>
          <span className="text-[14px] font-semibold text-ink select-none">
            {grid.monthLabel}
          </span>
          <button
            type="button"
            onClick={() => stepMonth(1)}
            aria-label={t('Next month')}
            className="w-8 h-8 inline-flex items-center justify-center rounded-control text-muted-ink hover:text-ink hover:bg-panel transition-colors bg-transparent border-0 cursor-pointer"
          >
            <ChevronRight className="w-4 h-4 rtl:rotate-180" aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-7 gap-1 mb-1">
          {grid.weekdayHeaders.map((label, idx) => (
            <span
              key={idx}
              className="text-[11px] font-medium text-muted-ink text-center py-1 select-none"
            >
              {label}
            </span>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1">
          {Array.from({ length: grid.leadingEmpty }).map((_, i) => (
            <span key={`empty-${i}`} aria-hidden="true" />
          ))}
          {grid.days.map((cell) => {
            const isSelected =
              cell.gy === parsed.gy && cell.gm === parsed.gm && cell.gd === parsed.gd;
            return (
              <button
                key={`${cell.gy}-${cell.gm}-${cell.gd}`}
                type="button"
                aria-pressed={isSelected}
                aria-label={`${formatNumber(cell.day, language)}`}
                onClick={() => {
                  const hNum = Math.min(23, Math.max(0, Number.parseInt(hourStr, 10) || 0));
                  const mNum = Math.min(59, Math.max(0, Number.parseInt(minuteStr, 10) || 0));
                  onChange(formatLocalDateTimeString(cell.gy, cell.gm, cell.gd, hNum, mNum));
                }}
                className={`h-8 w-full rounded-control text-[13px] inline-flex items-center justify-center border transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-brand text-paper border-brand font-semibold'
                    : cell.isToday
                      ? 'bg-transparent text-brand-text border-brand/60 font-medium hover:bg-panel'
                      : 'bg-transparent text-ink border-transparent hover:bg-panel'
                }`}
              >
                {cell.label}
              </button>
            );
          })}
        </div>

        <div className="mt-3 pt-2.5 border-t border-line flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <span className="text-[12px] text-muted-ink">{t('Time')}</span>
            <div className="inline-flex items-center gap-1" dir="ltr">
              <input
                type="text"
                inputMode="numeric"
                maxLength={2}
                aria-label={t('Hour')}
                value={hourStr}
                onChange={(e) => {
                  const clean = e.target.value.replace(/\D/g, '').slice(0, 2);
                  setHourStr(clean);
                }}
                onBlur={() => commitTime(hourStr, minuteStr)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitTime(hourStr, minuteStr);
                }}
                className="input-field w-10 h-8 !px-1 !py-0 text-center text-[13px] font-medium tabular-nums"
              />
              <span className="text-[13px] text-muted-ink">:</span>
              <input
                type="text"
                inputMode="numeric"
                maxLength={2}
                aria-label={t('Minute')}
                value={minuteStr}
                onChange={(e) => {
                  const clean = e.target.value.replace(/\D/g, '').slice(0, 2);
                  setMinuteStr(clean);
                }}
                onBlur={() => commitTime(hourStr, minuteStr)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitTime(hourStr, minuteStr);
                }}
                className="input-field w-10 h-8 !px-1 !py-0 text-center text-[13px] font-medium tabular-nums"
              />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSelectToday}
              className="bg-transparent border-0 px-1.5 py-1 text-[12px] font-medium text-brand-text hover:underline cursor-pointer"
            >
              {t('Today')}
            </button>
            <button
              type="button"
              onClick={() => {
                commitTime(hourStr, minuteStr);
                onClose();
              }}
              className="btn-primary min-h-[32px] px-3 text-[12px] font-medium cursor-pointer"
            >
              {t('Done')}
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
};
