import React from 'react';
import { Mark } from './Mark';

interface LockupProps {
  size?: number;
  className?: string;
}

export const Lockup: React.FC<LockupProps> = ({ size = 24, className = '' }) => {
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
