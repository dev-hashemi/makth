import React from 'react';
import { useTranslation } from 'react-i18next';
import { UserPlus, AlertCircle } from 'lucide-react';
import { useOptionalTheme } from '@/contexts/ThemeContext';
import { formatNumber, type AppLanguage } from '@utils/localeFormat';
import { Sparkline } from './Sparkline';
import { ProgressBar } from './ProgressBar';

import type { AcquisitionStats } from '@/types';

interface AcquisitionSectionProps {
  data: AcquisitionStats;
  totalUsers: number;
  periodDays: number;
}

export const AcquisitionSection: React.FC<AcquisitionSectionProps> = ({
  data,
  totalUsers,
  periodDays,
}) => {
  const { t, i18n } = useTranslation();
  const theme = useOptionalTheme();
  const language: AppLanguage = theme?.language ?? (i18n.language === 'fa' ? 'fa' : 'en');

  const verifiedPercent = totalUsers > 0 ? Math.round((data.verified_count / totalUsers) * 100) : 0;
  const googlePercent = totalUsers > 0 ? Math.round((data.google_oauth_count / totalUsers) * 100) : 0;
  const emailPercent = totalUsers > 0 ? Math.round((data.email_password_count / totalUsers) * 100) : 0;

  return (
    <div className="card p-6 border-default bg-surface space-y-6">
      <div className="flex items-center justify-between border-b border-default pb-3">
        <h2 className="text-lg font-serif font-bold text-primary flex items-center gap-2">
          <UserPlus className="w-5 h-5 text-accent" />
          <span>{t('User Acquisition & Onboarding')}</span>
        </h2>
        <div className="flex gap-4 text-xs">
          <span className="text-secondary">
            {t('Today:')} <strong className="text-primary">{formatNumber(data.signups_today, language)}</strong>
          </span>
          <span className="text-secondary">
            {t('admin.selectedPeriod', { days: formatNumber(periodDays, language) })}{' '}
            <strong className="text-primary">{formatNumber(data.signups_period, language)}</strong>
          </span>
        </div>
      </div>

      <Sparkline data={data.daily_signups} periodDays={periodDays} />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
        <div className="space-y-4">
          <ProgressBar
            label={t('Authentication Provider')}
            percentage={googlePercent}
            valueLabel={t('admin.authBreakdown', {
              google: formatNumber(googlePercent, language),
              email: formatNumber(emailPercent, language),
            })}
            barColor="bg-sky-500"
          />

          <ProgressBar
            label={t('Email Verification Rate')}
            percentage={verifiedPercent}
            valueLabel={t('admin.verifiedBreakdown', {
              verified: formatNumber(data.verified_count, language),
              total: formatNumber(totalUsers, language),
              percent: formatNumber(verifiedPercent, language),
            })}
            barColor="bg-emerald-500"
          />
        </div>

        <div className="bg-base p-4 rounded-lg border border-default flex flex-col justify-between space-y-3">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
            <div>
              <h4 className="text-xs font-semibold text-primary uppercase tracking-wider">
                {t('Pending / Stale Verifications')}
              </h4>
              <p className="text-xs text-secondary mt-0.5">
                {t('Accounts created >24h ago that have not completed email verification.')}
              </p>
            </div>
          </div>

          <div className="flex items-baseline justify-between pt-2 border-t border-default/50">
            <span className="text-xs text-muted">{t('Unverified (>24h)')}</span>
            <span className="text-xl font-bold font-mono text-amber-600 dark:text-amber-400">
              {t('admin.unverifiedAccounts', { count: formatNumber(data.unverified_stale_count, language) })}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
