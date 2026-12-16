import React from 'react';
import { useTranslation } from 'react-i18next';
import { Users, Activity, BookOpen, MessageSquare, ShieldCheck, Zap } from 'lucide-react';
import { useOptionalTheme } from '@/contexts/ThemeContext';
import { formatNumber, type AppLanguage } from '@utils/localeFormat';
import { StatCard } from './StatCard';

import type { SummaryStats } from '@/types';

interface SummaryCardsProps {
  data: SummaryStats;
  periodDays: number;
}

export const SummaryCards: React.FC<SummaryCardsProps> = ({ data, periodDays }) => {
  const { t, i18n } = useTranslation();
  const theme = useOptionalTheme();
  const language: AppLanguage = theme?.language ?? (i18n.language === 'fa' ? 'fa' : 'en');
  const daysStr = formatNumber(periodDays, language);

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-accent" />
            <span>{t('Platform Lifetime Scale (All-Time Totals)')}</span>
          </h3>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-base p-4 rounded-xl border border-default flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-secondary">{t('Total Users')}</span>
              <Users className="w-4 h-4 text-accent" />
            </div>
            <div className="mt-2">
              <span className="text-2xl font-bold font-serif text-primary">
                {formatNumber(data.lifetime.total_users, language)}
              </span>
              <span className="text-[10px] text-muted block mt-0.5">{t('registered accounts')}</span>
            </div>
          </div>

          <div className="bg-base p-4 rounded-xl border border-default flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-secondary">{t('Total Journals')}</span>
              <BookOpen className="w-4 h-4 text-accent" />
            </div>
            <div className="mt-2">
              <span className="text-2xl font-bold font-serif text-primary">
                {formatNumber(data.lifetime.total_journals, language)}
              </span>
              <span className="text-[10px] text-muted block mt-0.5">{t('all-time reflections')}</span>
            </div>
          </div>

          <div className="bg-base p-4 rounded-xl border border-default flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-secondary">{t('Total AI Chats')}</span>
              <MessageSquare className="w-4 h-4 text-accent" />
            </div>
            <div className="mt-2">
              <span className="text-2xl font-bold font-serif text-primary">
                {formatNumber(data.lifetime.total_chats, language)}
              </span>
              <span className="text-[10px] text-muted block mt-0.5">{t('conversations held')}</span>
            </div>
          </div>

          <div className="bg-base p-4 rounded-xl border border-default flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-secondary">{t('Verified Accounts')}</span>
              <ShieldCheck className="w-4 h-4 text-emerald-500" />
            </div>
            <div className="mt-2">
              <span className="text-2xl font-bold font-serif text-primary">
                {formatNumber(data.lifetime.verified_users, language)}
              </span>
              <span className="text-[10px] text-muted block mt-0.5">{t('email confirmed')}</span>
            </div>
          </div>
        </div>
      </div>

      <div>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted flex items-center gap-1.5">
            <Zap className="w-3.5 h-3.5 text-accent" />
            <span>{t('admin.periodActivity', { days: daysStr })}</span>
          </h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard
            title={t('admin.periodTitle', { title: t('admin.newSignups'), days: daysStr })}
            value={data.signups_current_period}
            currentValue={data.signups_current_period}
            prevValue={data.signups_prev_period}
            description={t('admin.vsPrev', { days: daysStr })}
            icon={<Users className="w-5 h-5 text-accent" />}
          />

          <StatCard
            title={t('admin.periodTitle', { title: t('admin.activeUsers'), days: daysStr })}
            value={data.active_users_period}
            currentValue={data.active_users_period}
            prevValue={data.active_users_prev_period}
            description={t('admin.vsPrev', { days: daysStr })}
            icon={<Activity className="w-5 h-5 text-accent" />}
          />

          <StatCard
            title={t('admin.periodTitle', { title: t('admin.newJournals'), days: daysStr })}
            value={data.journals_current_period}
            currentValue={data.journals_current_period}
            prevValue={data.journals_prev_period}
            description={t('admin.vsPrev', { days: daysStr })}
            icon={<BookOpen className="w-5 h-5 text-accent" />}
          />

          <StatCard
            title={t('admin.periodTitle', { title: t('admin.newChats'), days: daysStr })}
            value={data.chats_current_period}
            currentValue={data.chats_current_period}
            prevValue={data.chats_prev_period}
            description={t('admin.vsPrev', { days: daysStr })}
            icon={<MessageSquare className="w-5 h-5 text-accent" />}
          />
        </div>
      </div>
    </div>
  );
};
