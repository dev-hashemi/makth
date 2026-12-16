import React from 'react';
import { useTranslation } from 'react-i18next';
import { useOptionalTheme } from '@/contexts/ThemeContext';
import { formatNumber, type AppLanguage } from '@utils/localeFormat';

interface DailyData {
  date: string;
  count: number;
}

interface SparklineProps {
  data: DailyData[];
  periodDays?: number;
  height?: number;
}

export const Sparkline: React.FC<SparklineProps> = ({ data, height = 64 }) => {
  const { t, i18n } = useTranslation();
  const theme = useOptionalTheme();
  const language: AppLanguage = theme?.language ?? (i18n.language === 'fa' ? 'fa' : 'en');

  if (!data || data.length === 0) return null;

  const maxCount = Math.max(...data.map(d => d.count), 1);
  const barWidth = data.length > 30 ? 6 : data.length > 14 ? 10 : 14;
  const gap = data.length > 30 ? 3 : data.length > 14 ? 5 : 8;
  const totalWidth = data.length * (barWidth + gap) - gap;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-xs text-secondary">
        <span className="font-semibold uppercase tracking-wider text-[10px]">
          {t('admin.sparklineTitle', { days: formatNumber(data.length, language) })}
        </span>
        <span className="font-mono text-muted">
          <bdi dir="ltr">{data[0]?.date} — {data[data.length - 1]?.date}</bdi>
        </span>
      </div>

      <div className="relative overflow-x-auto pb-1">
        <svg viewBox={`0 0 ${totalWidth} ${height}`} className="w-full max-h-16 overflow-visible">
          {data.map((d, idx) => {
            const barHeight = d.count > 0 ? Math.max((d.count / maxCount) * (height - 12), 4) : 2;
            const x = idx * (barWidth + gap);
            const y = height - barHeight;

            return (
              <g key={d.date} className="group cursor-pointer">
                <rect
                  x={x}
                  y={y}
                  width={barWidth}
                  height={barHeight}
                  rx={data.length > 30 ? 1 : 2}
                  className={`${
                    d.count > 0 ? 'fill-accent hover:fill-accent-hover' : 'fill-muted/20'
                  } transition-colors`}
                />
                <title>{t('admin.sparklineTooltip', { date: d.date, count: formatNumber(d.count, language) })}</title>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
};
