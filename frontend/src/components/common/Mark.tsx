import React from 'react';

interface MarkProps {
  size?: number | string;
  bar1Color?: string;
  bar2Color?: string;
  animate?: 'none' | 'drop' | 'hover-drop';
  className?: string;
}

export const Mark: React.FC<MarkProps> = ({
  size = 24,
  bar1Color = 'var(--ink, #1E1A16)',
  bar2Color = 'var(--accent, #A9651F)',
  animate = 'none',
  className = '',
}) => {
  const bar2Class =
    animate === 'drop'
      ? 'makth-mark-drop'
      : animate === 'hover-drop'
        ? 'makth-write-b2'
        : undefined;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      aria-hidden="true"
      className={`overflow-visible shrink-0 rtl:-scale-x-100 ${className}`}
    >
      <rect x="12" y="11" width="16" height="34" rx="6.5" fill={bar1Color} />
      <rect
        x="36"
        y="19"
        width="16"
        height="34"
        rx="6.5"
        fill={bar2Color}
        className={bar2Class}
      />
    </svg>
  );
};
