import React from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronLeft } from 'lucide-react';
import { BrandColophon, Lockup } from '@components/common';

interface AuthShellProps {
  onBack?: () => void;
  children: React.ReactNode;
}

export const AuthShell: React.FC<AuthShellProps> = ({ onBack, children }) => {
  const { t } = useTranslation();

  return (
    <div className="min-h-screen bg-paper text-ink flex items-center justify-center px-6 py-10">
      <div className="w-full max-w-[360px] flex flex-col gap-5">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="self-start bg-transparent border-0 p-0 min-h-[44px] inline-flex items-center gap-1 text-[15px] text-muted-ink hover:text-ink transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4 rtl:rotate-180" aria-hidden="true" />
            <span>{t('Back')}</span>
          </button>
        )}

        <div className="flex flex-col items-start gap-2">
          <Lockup size={32} />
          <BrandColophon />
        </div>

        {children}
      </div>
    </div>
  );
};
