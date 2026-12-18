import React, { useState, useRef, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronLeft, MoreHorizontal } from 'lucide-react';
import { useShell } from '@/contexts/ShellContext';

interface JournalHeaderProps {
  isNew: boolean;
  onBack: () => void;
  onCopy: () => void;
  onChat: () => void;
  onDeleteClick: () => void;
  statusSlot?: React.ReactNode;
}

export const JournalHeader: React.FC<JournalHeaderProps> = ({
  isNew,
  onBack,
  onCopy,
  onChat,
  onDeleteClick,
  statusSlot,
}) => {
  const { t } = useTranslation();
  const { sidebarCollapsed } = useShell();
  const [showMenu, setShowMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setShowMenu(false);
      }
    };
    if (showMenu) document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showMenu]);

  return (
    <header
      className={`relative flex items-center justify-between gap-2 pt-3 px-2 min-h-[56px] ${
        sidebarCollapsed ? 'min-[900px]:ps-16 min-[900px]:pe-6' : 'min-[900px]:px-6'
      }`}
    >
      <button
        type="button"
        onClick={onBack}
        className="makth-chrome w-[44px] h-[44px] inline-flex items-center justify-center rounded-control text-ink bg-transparent border-0 cursor-pointer hover:bg-panel transition-colors shrink-0"
        aria-label={t('Back to journal')}
      >
        <ChevronLeft className="w-5 h-5 rtl:rotate-180" strokeWidth={1.75} aria-hidden="true" />
      </button>

      {statusSlot && (
        <div className="pointer-events-none absolute inset-x-5 top-3 bottom-0 flex items-center justify-center">
          {statusSlot}
        </div>
      )}

      {!isNew ? (
        <div className="makth-chrome flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onChat}
            className="min-h-[44px] px-2.5 inline-flex items-center rounded-control text-[14px] font-medium text-brand-text hover:bg-panel transition-colors bg-transparent border-0 cursor-pointer whitespace-nowrap"
          >
            {t('Explore in chat')}
          </button>
          <div className="relative shrink-0" ref={menuRef}>
            <button
              type="button"
              onClick={() => setShowMenu((prev) => !prev)}
              className="w-[44px] h-[44px] inline-flex items-center justify-center rounded-control text-ink bg-transparent border-0 cursor-pointer hover:bg-panel transition-colors"
              aria-label={t('Entry options')}
              aria-expanded={showMenu}
            >
              <MoreHorizontal className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />
            </button>

            {showMenu && (
              <div
                data-quiet-safe="true"
                className="absolute end-0 top-[44px] min-w-[190px] rounded-menu bg-panel shadow-[0_8px_24px_rgba(0,0,0,0.18)] p-1.5 z-30 flex flex-col"
              >
                <button
                  type="button"
                  onClick={() => { onCopy(); setShowMenu(false); }}
                  className="w-full min-h-[44px] px-3 text-start text-[15px] text-ink rounded-control hover:bg-paper/60 transition-colors bg-transparent border-0 cursor-pointer"
                >
                  {t('Copy')}
                </button>
                <button
                  type="button"
                  onClick={() => { onDeleteClick(); setShowMenu(false); }}
                  className="w-full min-h-[44px] px-3 text-start text-[15px] text-danger rounded-control hover:bg-paper/60 transition-colors bg-transparent border-0 cursor-pointer"
                >
                  {t('Delete')}
                </button>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="w-[44px] h-[44px] shrink-0" aria-hidden="true" />
      )}
    </header>
  );
};
