import React from 'react';
import { useTranslation } from 'react-i18next';

export const BrandColophon: React.FC = () => {
  const { i18n } = useTranslation();

  if (i18n.language === 'fa') {
    return (
      <p className="text-[13px] text-muted-ink m-0">
        <strong className="font-semibold text-ink">{'\u0645\u06A9\u062B'}</strong>
        {': \u06CC\u0647 \u0644\u062D\u0638\u0647 \u0648\u0627\u06CC\u0633\u0627\u062F\u0646\u061B \u06CC\u0647 \u0646\u0641\u0633 \u0628\u06CC\u0646 \u062F\u0648 \u062C\u0645\u0644\u0647.'}
      </p>
    );
  }

  return (
    <p className="text-[13px] text-muted-ink m-0">
      <strong className="font-semibold text-ink">{'makth'}</strong>
      {' ('}
      <span lang="fa">{'\u0645\u06A9\u062B'}</span>
      {'): Persian for '}
      <em>{'pause'}</em>
      {'.'}
    </p>
  );
};
