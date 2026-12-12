import React from 'react';
import { Lockup } from '@components/common';

interface AuthShellProps {
  onBack?: () => void;
  children: React.ReactNode;
}

export const AuthShell: React.FC<AuthShellProps> = ({ onBack, children }) => {
  return (
    <div className="min-h-screen bg-paper text-ink flex items-center justify-center px-6 py-10">
      <div className="w-full max-w-[360px] flex flex-col gap-5">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="self-start bg-transparent border-0 p-0 min-h-[44px] inline-flex items-center text-[15px] text-muted-ink hover:text-ink transition-colors cursor-pointer"
          >
            ‹ Back
          </button>
        )}

        <div className="flex flex-col items-start gap-2">
          <Lockup size={32} />
          <p className="text-[13px] text-muted-ink m-0">
            <strong className="font-semibold text-ink">makth</strong> (<span lang="fa">مکث</span>): Persian for <em>pause</em>.
          </p>
        </div>

        {children}
      </div>
    </div>
  );
};
