import React from 'react';
import { useTranslation } from 'react-i18next';
import { JourneyState } from '@/types/discoveries';
import { useOptionalTheme } from '@/contexts/ThemeContext';
import { formatDate, type AppCalendar, type AppLanguage } from '@utils/localeFormat';

interface JourneySectionProps {
  journey: JourneyState;
}

const ISO_DATE_PREFIX_RE = /^\d{4}-\d{2}-\d{2}/;

function formatPatternDate(raw: string, language: AppLanguage, calendar: AppCalendar): string {
  if (language === 'fa' && ISO_DATE_PREFIX_RE.test(raw)) {
    return formatDate(raw, 'fa', calendar, 'short');
  }
  return raw;
}

export const JourneySection: React.FC<JourneySectionProps> = ({ journey }) => {
  const { t, i18n } = useTranslation();
  const theme = useOptionalTheme();
  const language: AppLanguage = theme?.language ?? (i18n.language === 'fa' ? 'fa' : 'en');
  const calendar: AppCalendar = theme?.calendar ?? 'persian';
  const isStateActive = journey.status === 'active';

  const formatSpan = () => {
    if (!journey.firstEntryDate) return null;
    const fromDate = formatPatternDate(journey.firstEntryDate, language, calendar);
    if (journey.firstEntryDate === journey.lastEntryDate || !journey.lastEntryDate) {
      return t('patterns.since', { date: fromDate });
    }
    const toDate = formatPatternDate(journey.lastEntryDate, language, calendar);
    return t('patterns.between', { from: fromDate, to: toDate });
  };

  const spanText = formatSpan();

  if (!isStateActive) {
    return (
      <p className="text-[13px] leading-[var(--lh-ui,1.4)] text-muted-ink mb-8">
        {t("As you write, the picture will start to form. There's no target — just your own pace.")}
      </p>
    );
  }

  return (
    <p className="text-[13px] leading-[var(--lh-ui,1.4)] text-muted-ink mb-8">
      {t('patterns.showingPrefix')}
      {spanText ? ` ${spanText}` : ''}
      {'.'}
    </p>
  );
};
