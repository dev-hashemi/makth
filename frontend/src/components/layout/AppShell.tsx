import React, { useEffect, useState } from 'react';
import { ViewType } from '@/types';
import { features } from '@/config/features';
import { useShell } from '@/contexts/ShellContext';
import { Lockup, Mark } from '@components/common';

interface AppShellProps {
  activeView: ViewType;
  isEntryOpen: boolean;
  isDark: boolean;
  onNavigate: (view: ViewType) => void;
  onWrite: () => void;
  onToggleTheme: () => void;
  children: React.ReactNode;
}

function useIsDesktop(): boolean {
  const [isDesktop, setIsDesktop] = useState(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return true;
    }
    return window.matchMedia('(min-width: 900px)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mq = window.matchMedia('(min-width: 900px)');
    const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    setIsDesktop(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return isDesktop;
}

const NAV_ITEMS: { view: ViewType; label: string }[] = [
  { view: 'journal', label: 'Journal' },
  { view: 'discoveries', label: 'Patterns' },
  ...(features.standaloneChatNav ? [{ view: 'chat' as ViewType, label: 'Chat' }] : []),
  { view: 'settings', label: 'Settings' },
];

export const AppShell: React.FC<AppShellProps> = ({
  activeView,
  isEntryOpen,
  onNavigate,
  onWrite,
  onToggleTheme,
  children,
}) => {
  const isDesktop = useIsDesktop();
  const { isWriting } = useShell();

  const isNavActive = (view: ViewType): boolean => {
    if (view === 'journal') return activeView === 'journal' || activeView === 'chat';
    if (view === 'settings') {
      return activeView === 'settings' || activeView === 'admin' || activeView === 'feedback';
    }
    return activeView === view;
  };

  const showMobileTabs =
    !isDesktop &&
    ((activeView === 'journal' && !isEntryOpen) ||
      activeView === 'discoveries' ||
      activeView === 'settings');

  const renderWriteButton = (fullWidth = false) => (
    <button
      type="button"
      onClick={onWrite}
      className={`btn-primary makth-write-btn inline-flex items-center justify-center gap-2.5 min-h-[44px] px-5 text-[15px] font-medium cursor-pointer ${
        fullWidth ? 'w-full my-6' : ''
      }`}
    >
      <span>Write</span>
      <Mark
        size={14}
        bar1Color="var(--paper)"
        bar2Color="var(--accent)"
        animate="hover-drop"
      />
    </button>
  );

  const renderNavLinks = (isRow = false) =>
    NAV_ITEMS.map(({ view, label }) => {
      const active = isNavActive(view);
      return (
        <button
          key={view}
          type="button"
          onClick={() => onNavigate(view)}
          aria-current={active ? 'page' : undefined}
          className={`bg-transparent border-0 p-0 min-h-[44px] text-[15px] text-start cursor-pointer transition-colors ${
            isRow ? 'px-0.5' : 'w-full'
          } ${active ? 'text-ink font-medium' : 'text-muted-ink hover:text-ink'}`}
        >
          {label}
        </button>
      );
    });

  return (
    <div
      className={`h-[100dvh] bg-paper text-ink flex flex-col min-[900px]:flex-row overflow-hidden ${
        isWriting ? 'is-writing' : ''
      }`}
    >
      {isDesktop && (
        <nav
          aria-label="Main"
          className="makth-chrome w-[220px] shrink-0 flex flex-col gap-1 px-6 py-7 border-e border-line bg-paper"
        >
          <Lockup size={24} />
          {renderWriteButton(true)}
          {renderNavLinks(false)}
          <div className="flex-1" />
          <button
            type="button"
            onClick={onToggleTheme}
            className="bg-transparent border-0 p-0 min-h-[44px] text-[15px] text-start text-muted-ink hover:text-ink transition-colors cursor-pointer"
          >
            Light / dark
          </button>
        </nav>
      )}

      <div className="flex-1 min-h-0 min-w-0 flex flex-col">
        {children}

        {showMobileTabs && (
          <nav
            aria-label="Main"
            className="flex items-center justify-between gap-3 px-5 pt-2.5 pb-[18px] border-t border-line bg-paper shrink-0"
          >
            <div className="flex items-center gap-[18px]">
              {renderNavLinks(true)}
            </div>
            {renderWriteButton(false)}
          </nav>
        )}
      </div>
    </div>
  );
};
