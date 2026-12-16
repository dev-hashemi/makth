import React from 'react';
import { useTranslation } from 'react-i18next';

interface WaitMarkProps {
  size?: number;
  label?: string;
  className?: string;
}

export const WaitMark: React.FC<WaitMarkProps> = ({
  size = 24,
  label,
  className = '',
}) => {
  const { t } = useTranslation();

  return (
    <div
      role="status"
      aria-label={label ? undefined : t('Loading...')}
      className={`inline-flex items-center gap-3 ${className}`}
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        aria-hidden="true"
        className="overflow-visible shrink-0 rtl:-scale-x-100"
      >
        <rect
          className="makth-wait-b1"
          x="12"
          y="11"
          width="16"
          height="34"
          rx="6.5"
          style={{ fill: 'var(--ink, #1E1A16)' }}
        />
        <rect
          className="makth-wait-b2"
          x="36"
          y="19"
          width="16"
          height="34"
          rx="6.5"
          style={{ fill: 'var(--accent, #A9651F)' }}
        />
      </svg>
      {label && (
        <span
          className="text-[13px] leading-[1.4]"
          style={{ color: 'var(--muted, #5E554A)' }}
        >
          {label}
        </span>
      )}
    </div>
  );
};
