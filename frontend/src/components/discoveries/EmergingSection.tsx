import React from 'react';
import { useTranslation } from 'react-i18next';
import { PatternCard, PatternExcerpt } from '@/types/discoveries';
import { useOptionalTheme } from '@/contexts/ThemeContext';
import { formatDate, type AppCalendar, type AppLanguage } from '@utils/localeFormat';

interface EmergingSectionProps {
  patterns: PatternCard[];
  onStartChat: (insight: string, excerpts?: PatternExcerpt[]) => void;
  onOpenEntry?: (entryId: string) => void;
}

const ISO_DATE_PREFIX_RE = /^\d{4}-\d{2}-\d{2}/;

function formatExcerptDate(raw: string, language: AppLanguage, calendar: AppCalendar): string {
  if (language === 'fa' && ISO_DATE_PREFIX_RE.test(raw)) {
    return formatDate(raw, 'fa', calendar, 'short');
  }
  return raw;
}

export const EmergingSection: React.FC<EmergingSectionProps> = ({
  patterns,
  onStartChat,
  onOpenEntry,
}) => {
  const { t, i18n } = useTranslation();
  const theme = useOptionalTheme();
  const language: AppLanguage = theme?.language ?? (i18n.language === 'fa' ? 'fa' : 'en');
  const calendar: AppCalendar = theme?.calendar ?? 'persian';

  if (patterns.length === 0) {
    return (
      <p className="text-[15px] leading-[var(--lh-ui,1.6)] text-muted-ink py-4">
        {t('As you write, patterns will begin to appear here.')}
      </p>
    );
  }

  return (
    <div>
      {patterns.map((pattern) => (
        <section
          key={pattern.id}
          className="border-t border-line py-7"
        >
          <p className="m-0 text-[18px] leading-[var(--lh-ui,1.55)] text-ink bidi-plaintext">
            {pattern.description}
          </p>

          {pattern.excerpts && pattern.excerpts.length > 0 && (
            <div className="mt-4 space-y-4">
              {pattern.excerpts.map((exc, idx) => {
                const quoteInner = (
                  <>
                    <span className="block text-[12px] leading-[1.4] font-medium text-brand-text mb-1">
                      {exc.entryDate
                        ? t('echo.wrote', { date: formatExcerptDate(exc.entryDate, language, calendar) })
                        : t('You wrote')}
                    </span>
                    <p
                      className="m-0 text-ink leading-[var(--lh-write,1.7)] bidi-plaintext"
                      style={{ fontFamily: 'var(--font-write)' }}
                    >
                      {exc.quote}
                    </p>
                  </>
                );

                return onOpenEntry && exc.entryId ? (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => onOpenEntry(exc.entryId)}
                    className="block w-full text-start border-s-2 border-line hover:border-brand ps-4 bg-transparent border-y-0 border-e-0 py-0 pe-0 cursor-pointer transition-colors"
                  >
                    {quoteInner}
                  </button>
                ) : (
                  <div
                    key={idx}
                    className="border-s-2 border-line ps-4"
                  >
                    {quoteInner}
                  </div>
                );
              })}
            </div>
          )}

          {pattern.evidence && (
            <p className="mt-4 mb-0 text-[13px] leading-[var(--lh-ui,1.4)] text-muted-ink bidi-plaintext">
              {pattern.evidence}
            </p>
          )}

          <div className="mt-4">
            <button
              type="button"
              onClick={() => onStartChat(pattern.description, pattern.excerpts)}
              className="inline-flex items-center min-h-[44px] bg-transparent border-0 p-0 text-[14px] font-medium text-brand-text hover:underline cursor-pointer"
            >
              {t('Explore in chat')}
            </button>
          </div>
        </section>
      ))}
    </div>
  );
};
