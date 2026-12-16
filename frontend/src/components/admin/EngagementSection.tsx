import React from 'react';
import { useTranslation } from 'react-i18next';
import { Repeat, Layers, FileText } from 'lucide-react';
import { useOptionalTheme } from '@/contexts/ThemeContext';
import { formatNumber, type AppLanguage } from '@utils/localeFormat';
import { ProgressBar } from './ProgressBar';

import type { EngagementStats } from '@/types';

interface EngagementSectionProps {
  data: EngagementStats;
  totalUsers: number;
}

export const EngagementSection: React.FC<EngagementSectionProps> = ({ data, totalUsers }) => {
  const { t, i18n } = useTranslation();
  const theme = useOptionalTheme();
  const language: AppLanguage = theme?.language ?? (i18n.language === 'fa' ? 'fa' : 'en');

  const stickinessPercent = Math.round(data.stickiness * 100);
  const returnPercent = Math.round(data.return_rate * 100);
  const engagedPercent = totalUsers > 0 ? Math.round((data.engaged_users / totalUsers) * 100) : 0;

  return (
    <div className="card p-6 border-default bg-surface space-y-6">
      <div className="flex items-center justify-between border-b border-default pb-3">
        <div>
          <h2 className="text-lg font-serif font-bold text-primary flex items-center gap-2">
            <Repeat className="w-5 h-5 text-accent" />
            <span>{t('Engagement & Retention Metrics')}</span>
          </h2>
          <p className="text-xs text-muted mt-0.5">
            {t('Standard rolling 30-day benchmarks & user retention health.')}
          </p>
        </div>
        <div className="flex gap-4 text-xs">
          <span className="text-secondary">
            {t('WAU (7d):')} <strong className="text-primary">{formatNumber(data.wau, language)}</strong>
          </span>
          <span className="text-secondary">
            {t('MAU (30d):')} <strong className="text-primary">{formatNumber(data.mau, language)}</strong>
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="space-y-4">
          <ProgressBar
            label={t('Product Stickiness (DAU 24h / MAU 30d)')}
            percentage={stickinessPercent}
            valueLabel={`${data.stickiness.toFixed(2)} (${formatNumber(stickinessPercent, language)}%)`}
            barColor="bg-indigo-500"
          />

          <ProgressBar
            label={t('Return Rate (Login > 1)')}
            percentage={returnPercent}
            valueLabel={t('admin.returningUsers', {
              count: formatNumber(data.returning_users, language),
              total: formatNumber(totalUsers, language),
              percent: formatNumber(returnPercent, language),
            })}
            barColor="bg-violet-500"
          />

          <ProgressBar
            label={t('Engaged Users (≥3 Entries)')}
            percentage={engagedPercent}
            valueLabel={t('admin.engagedUsers', {
              count: formatNumber(data.engaged_users, language),
              percent: formatNumber(engagedPercent, language),
            })}
            barColor="bg-purple-500"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="bg-base p-4 rounded-lg border border-default flex flex-col justify-between">
            <div className="flex items-center gap-2 text-secondary text-xs font-semibold">
              <Layers className="w-4 h-4 text-accent" />
              <span>{t('Avg Entries / Active User')}</span>
            </div>
            <div className="mt-3">
              <span className="text-2xl font-bold font-serif text-primary">
                {formatNumber(data.avg_entries_per_active_user, language)}
              </span>
              <span className="text-[10px] text-muted block mt-0.5">{t('entries per active user in period')}</span>
            </div>
          </div>

          <div className="bg-base p-4 rounded-lg border border-default flex flex-col justify-between">
            <div className="flex items-center gap-2 text-secondary text-xs font-semibold">
              <FileText className="w-4 h-4 text-accent" />
              <span>{t('Avg Entry Length')}</span>
            </div>
            <div className="mt-3">
              <span className="text-2xl font-bold font-serif text-primary">
                {formatNumber(data.avg_journal_length, language)}
              </span>
              <span className="text-[10px] text-muted block mt-0.5">{t('characters per entry')}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
