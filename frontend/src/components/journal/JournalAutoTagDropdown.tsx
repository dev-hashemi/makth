import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { createPortal } from 'react-dom';

interface JournalAutoTagDropdownProps {
  autoPos: { top: number; left: number };
  filteredAutoTags: string[];
  autoActiveIndex: number;
  onSelectAutoTag: (tag: string) => void;
  onAutoActiveIndexChange: (idx: number) => void;
  onCloseAuto: () => void;
}

export function JournalAutoTagDropdown({
  autoPos, filteredAutoTags, autoActiveIndex,
  onSelectAutoTag, onAutoActiveIndexChange, onCloseAuto,
}: JournalAutoTagDropdownProps) {
  const { t } = useTranslation();
  const menu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const close = (event: Event) => {
      if (!menu.current?.contains(event.target as Node)) onCloseAuto();
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('scroll', close, true);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('scroll', close, true);
    };
  }, [onCloseAuto]);

  const height = filteredAutoTags.length * 44 + 10;
  const bottom = window.visualViewport?.height ?? window.innerHeight;
  const isRtl = typeof document !== 'undefined' && document.documentElement.dir === 'rtl';
  const menuWidth = 192;
  const viewportLeft = isRtl
    ? Math.max(8, Math.min(autoPos.left - menuWidth, window.innerWidth - menuWidth - 8))
    : Math.max(8, Math.min(autoPos.left, window.innerWidth - menuWidth - 8));

  return createPortal(
    <div
      ref={menu}
      data-quiet-safe="true"
      role="group"
      aria-label={t('Hashtag suggestions')}
      className="fixed z-50 w-48 max-w-[90vw] rounded-menu bg-panel border border-line py-1 shadow-lg overflow-y-auto"
      style={{
        maxHeight: bottom - 16,
        top: autoPos.top + height <= bottom ? autoPos.top : Math.max(8, autoPos.top - height - 36),
        left: viewportLeft,
      }}
    >
      {filteredAutoTags.map((tag, i) => (
        <button
          key={tag}
          type="button"
          onMouseDown={e => e.preventDefault()}
          onClick={() => onSelectAutoTag(tag)}
          onMouseEnter={() => onAutoActiveIndexChange(i)}
          className={`block h-11 w-full truncate text-start px-3 text-sm text-ink ${i === autoActiveIndex ? 'bg-paper' : ''}`}
        >
          <bdi>#{tag}</bdi>
        </button>
      ))}
    </div>,
    document.body,
  );
}
