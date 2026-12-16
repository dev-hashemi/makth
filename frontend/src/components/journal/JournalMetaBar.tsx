import React, { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SaveStatus } from '@hooks/useJournalAutosave';
import { useOptionalTheme } from '@/contexts/ThemeContext';
import type { AppCalendar, AppLanguage } from '@utils/localeFormat';
import { JournalDatePicker } from './JournalDatePicker';

interface JournalMetaBarProps {
  entryDate: string;
  formattedDate: string;
  saveStatus: SaveStatus;
  onEntryDateChange: (val: string) => void;
  onRetrySave: () => void;
  mode?: 'date' | 'status' | 'both';
}

const SaveIndicator: React.FC<{ status: SaveStatus; onRetry?: () => void }> = ({ status, onRetry }) => {
  const { t } = useTranslation();

  if (!status) {
    return <span className="text-[13px] leading-[1.4] text-muted-ink" role="status" />;
  }

  const label = status === 'error' ? t("Couldn't save") : t('Saved on this device');
  const colorClass = status === 'error' ? 'text-danger' : 'text-muted-ink';

  return (
    <span className={`inline-flex items-center gap-1.5 text-[13px] leading-[1.4] ${colorClass}`} role="status">
      <span>{label}</span>
      {onRetry && (
        <>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={onRetry}
            className="text-brand-text underline bg-transparent border-0 p-0 cursor-pointer text-[13px]"
          >
            {t('Retry')}
          </button>
        </>
      )}
    </span>
  );
};

export const JournalMetaBar: React.FC<JournalMetaBarProps> = ({
  entryDate,
  formattedDate,
  saveStatus,
  onEntryDateChange,
  onRetrySave,
  mode = 'both',
}) => {
  const { t, i18n } = useTranslation();
  const theme = useOptionalTheme();
  const language: AppLanguage = theme?.language ?? (i18n.language === 'fa' ? 'fa' : 'en');
  const calendar: AppCalendar = theme?.calendar ?? 'persian';
  const dateTriggerRef = useRef<HTMLButtonElement>(null);
  const [pickerOpen, setPickerOpen] = useState(false);

  if (mode === 'status') {
    return <SaveIndicator status={saveStatus} onRetry={saveStatus ? onRetrySave : undefined} />;
  }

  return (
    <div className="makth-chrome flex items-center gap-3">
      <button
        ref={dateTriggerRef}
        type="button"
        onClick={() => setPickerOpen((prev) => !prev)}
        className="text-[13px] leading-[1.4] font-medium text-muted-ink hover:text-ink transition-colors text-start bg-transparent border-0 p-0 cursor-pointer min-h-[32px]"
        aria-label={t('journal.editDate', { date: formattedDate })}
        aria-expanded={pickerOpen}
        aria-haspopup="dialog"
      >
        {formattedDate}
      </button>
      <JournalDatePicker
        isOpen={pickerOpen}
        anchorRef={dateTriggerRef}
        entryDate={entryDate}
        language={language}
        calendar={calendar}
        onChange={onEntryDateChange}
        onClose={() => setPickerOpen(false)}
      />
      {mode === 'both' && (
        <SaveIndicator status={saveStatus} onRetry={saveStatus ? onRetrySave : undefined} />
      )}
    </div>
  );
};
