import React, { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { ViewType } from '@/types';
import { useShell } from '@/contexts/ShellContext';
import { useIsDesktop } from '@/hooks/useIsDesktop';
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

const NAV_ITEMS: { view: ViewType; label: string }[] = [
  { view: 'journal', label: 'Journal' },
  { view: 'discoveries', label: 'Patterns' },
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
  const { t } = useTranslation();
  const isDesktop = useIsDesktop();
  const { isWriting, sidebarCollapsed, toggleSidebar } = useShell();
  const navRef = useRef<HTMLElement>(null);
  const hideBtnRef = useRef<HTMLButtonElement>(null);
  const showBtnRef = useRef<HTMLButtonElement>(null);
  const sidebarShortcut =
    typeof navigator !== 'undefined' && /Mac|iPod|iPhone|iPad/i.test(navigator.platform || navigator.userAgent)
      ? '⌘\\'
      : 'Ctrl+\\';

  useEffect(() => {
    if (!isDesktop) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.code === 'Backslash') {
        if (document.querySelector('[role="dialog"]')) return;
        e.preventDefault();
        const focusWasInNav = Boolean(
          navRef.current && document.activeElement && navRef.current.contains(document.activeElement),
        );
        toggleSidebar();
        if (!sidebarCollapsed && focusWasInNav) {
          requestAnimationFrame(() => showBtnRef.current?.focus());
        }
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isDesktop, sidebarCollapsed, toggleSidebar]);

  const handleHideSidebar = (e: React.MouseEvent<HTMLButtonElement>) => {
    const keyboardActivated = e.detail === 0;
    if (!keyboardActivated) {
      e.currentTarget.blur();
    }
    toggleSidebar();
    if (keyboardActivated) {
      requestAnimationFrame(() => showBtnRef.current?.focus());
    }
  };

  const handleShowSidebar = (e: React.MouseEvent<HTMLButtonElement>) => {
    const keyboardActivated = e.detail === 0;
    toggleSidebar();
    if (keyboardActivated) {
      requestAnimationFrame(() => hideBtnRef.current?.focus());
    }
  };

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
      <span>{t('Write')}</span>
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
          {t(label)}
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
        <div
          className={`makth-sidebar-slot h-full ${sidebarCollapsed ? 'is-collapsed' : ''}`}
          aria-hidden={sidebarCollapsed || undefined}
        >
          <nav
            ref={navRef}
            aria-label={t('Main')}
            className="makth-chrome w-[220px] h-full flex flex-col gap-1 px-6 py-7 border-e border-line bg-paper"
          >
            <div className="flex items-center justify-between gap-2">
              <Lockup size={24} />
              <button
                ref={hideBtnRef}
                type="button"
                onClick={handleHideSidebar}
                aria-label={t('Hide sidebar')}
                aria-expanded={true}
                aria-keyshortcuts="Meta+Backslash Control+Backslash"
                title={`${t('Hide sidebar')} (${sidebarShortcut})`}
                className="w-[44px] h-[44px] -me-2 -my-2 inline-flex items-center justify-center rounded-control text-muted-ink hover:text-ink hover:bg-panel transition-colors bg-transparent border-0 cursor-pointer shrink-0"
              >
                <PanelLeftClose className="w-4 h-4 rtl:-scale-x-100" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>
            {renderWriteButton(true)}
            {renderNavLinks(false)}
            <div className="flex-1" />
            <button
              type="button"
              onClick={onToggleTheme}
              className="bg-transparent border-0 p-0 min-h-[44px] text-[15px] text-start text-muted-ink hover:text-ink transition-colors cursor-pointer"
            >
              {t('Light / dark')}
            </button>
          </nav>
        </div>
      )}

      <div className="flex-1 min-h-0 min-w-0 flex flex-col relative">
        {isDesktop && sidebarCollapsed && (
          <button
            ref={showBtnRef}
            type="button"
            onClick={handleShowSidebar}
            aria-label={t('Show sidebar')}
            aria-expanded={false}
            aria-keyshortcuts="Meta+Backslash Control+Backslash"
            title={`${t('Show sidebar')} (${sidebarShortcut})`}
            className="makth-chrome absolute top-3 start-4 z-20 w-[44px] h-[44px] inline-flex items-center justify-center rounded-control text-muted-ink hover:text-ink hover:bg-panel transition-colors bg-paper border-0 cursor-pointer"
          >
            <PanelLeftOpen className="w-4 h-4 rtl:-scale-x-100" strokeWidth={1.75} aria-hidden="true" />
          </button>
        )}

        {children}

        {showMobileTabs && (
          <nav
            aria-label={t('Main')}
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
