import React from 'react';
import { useTranslation } from 'react-i18next';
import lockupFaLight from '@/assets/brand/makth-lockup-fa-light.svg';
import lockupFaDark from '@/assets/brand/makth-lockup-fa-dark.svg';
import { Mark } from './Mark';

interface LockupProps {
  size?: number;
  className?: string;
}

export const Lockup: React.FC<LockupProps> = ({ size = 24, className = '' }) => {
  const { i18n } = useTranslation();

  if (i18n.language === 'fa') {
    const height = Math.round(size * 1.15);
    return (
      <span className={`inline-flex items-center leading-none ${className}`}>
        <img
          src={lockupFaLight}
          alt="مکث"
          style={{ height: `${height}px`, width: 'auto' }}
          className="block dark:hidden shrink-0 select-none"
        />
        <img
          src={lockupFaDark}
          alt="مکث"
          style={{ height: `${height}px`, width: 'auto' }}
          className="hidden dark:block shrink-0 select-none"
        />
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-baseline gap-[0.22em] font-brand font-bold leading-none tracking-[0.04em] text-ink ${className}`}
      style={{ fontSize: `${size}px` }}
    >
      <Mark
        size="1.1em"
        className="mb-[-0.19em]"
      />
      <span>
        mak
        <span style={{ marginInlineStart: 'var(--wordmark-gap, 0)' }}>th</span>
      </span>
    </span>
  );
};
