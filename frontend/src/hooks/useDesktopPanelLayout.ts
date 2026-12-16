import { useState, useEffect, useCallback, useMemo } from 'react';
import { useIsDesktop } from './useIsDesktop';

export const DESKTOP_SIDEBAR_WIDTH = 220;
export const DEFAULT_CHAT_PANEL_WIDTH = 380;
export const MIN_CHAT_PANEL_WIDTH = 300;
export const MAX_CHAT_PANEL_WIDTH = 580;
export const MIN_CENTER_CONTENT_WIDTH = 400;
export const NARROW_DESKTOP_MAX_WIDTH = 1120;

const SIDEBAR_COLLAPSED_KEY = 'makth.desktopSidebarCollapsed';
const CHAT_WIDTH_KEY = 'makth.chatPanelWidth';

function readStoredBoolean(key: string, fallback: boolean): boolean {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === 'true') return true;
    if (raw === 'false') return false;
  } catch {
    // Ignore storage access failures in restricted contexts
  }
  return fallback;
}

function readStoredNumber(key: string, fallback: number, min: number, max: number): number {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (raw !== null) {
      const parsed = Number(raw);
      if (Number.isFinite(parsed)) {
        return Math.min(max, Math.max(min, Math.round(parsed)));
      }
    }
  } catch {
    // Ignore storage access failures in restricted contexts
  }
  return fallback;
}

function writeStorage(key: string, value: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage access failures in restricted contexts
  }
}

export function getMaxChatPanelWidth(viewportWidth: number, sidebarVisible: boolean): number {
  const sidebarWidth = sidebarVisible ? DESKTOP_SIDEBAR_WIDTH : 0;
  const available = viewportWidth - sidebarWidth - MIN_CENTER_CONTENT_WIDTH;
  return Math.min(MAX_CHAT_PANEL_WIDTH, Math.max(MIN_CHAT_PANEL_WIDTH, available));
}

export function clampChatPanelWidth(
  width: number,
  viewportWidth: number,
  sidebarVisible: boolean,
): number {
  const maxAllowed = getMaxChatPanelWidth(viewportWidth, sidebarVisible);
  return Math.round(Math.min(maxAllowed, Math.max(MIN_CHAT_PANEL_WIDTH, width)));
}

export function useDesktopPanelLayout() {
  const isDesktop = useIsDesktop();
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1280,
  );
  const [userSidebarCollapsed, setUserSidebarCollapsed] = useState<boolean>(() =>
    readStoredBoolean(SIDEBAR_COLLAPSED_KEY, false),
  );
  const [preferredChatWidth, setPreferredChatWidth] = useState<number>(() =>
    readStoredNumber(CHAT_WIDTH_KEY, DEFAULT_CHAT_PANEL_WIDTH, MIN_CHAT_PANEL_WIDTH, MAX_CHAT_PANEL_WIDTH),
  );
  const [openChatPanelCount, setOpenChatPanelCount] = useState(0);
  const [autoHideOverride, setAutoHideOverride] = useState<'open' | 'closed' | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const isNarrowDesktop = isDesktop && viewportWidth < NARROW_DESKTOP_MAX_WIDTH;
  const isAutoHideActive = isNarrowDesktop && openChatPanelCount > 0;

  useEffect(() => {
    if (!isAutoHideActive && autoHideOverride !== null) {
      setAutoHideOverride(null);
    }
  }, [isAutoHideActive, autoHideOverride]);

  const sidebarCollapsed = useMemo(() => {
    if (!isDesktop) return false;
    if (isAutoHideActive) {
      return autoHideOverride !== null ? autoHideOverride === 'closed' : true;
    }
    return userSidebarCollapsed;
  }, [isDesktop, isAutoHideActive, autoHideOverride, userSidebarCollapsed]);

  const toggleSidebar = useCallback(() => {
    if (!isDesktop) return;
    if (isAutoHideActive) {
      setAutoHideOverride(sidebarCollapsed ? 'open' : 'closed');
      return;
    }
    setUserSidebarCollapsed((prev) => {
      const next = !prev;
      writeStorage(SIDEBAR_COLLAPSED_KEY, String(next));
      return next;
    });
  }, [isDesktop, isAutoHideActive, sidebarCollapsed]);

  const registerOpenChatPanel = useCallback(() => {
    setOpenChatPanelCount((count) => count + 1);
    return () => {
      setOpenChatPanelCount((count) => Math.max(0, count - 1));
    };
  }, []);

  const maxChatPanelWidth = useMemo(
    () => getMaxChatPanelWidth(viewportWidth, isDesktop && !sidebarCollapsed),
    [viewportWidth, isDesktop, sidebarCollapsed],
  );

  const chatPanelWidth = useMemo(
    () => clampChatPanelWidth(preferredChatWidth, viewportWidth, isDesktop && !sidebarCollapsed),
    [preferredChatWidth, viewportWidth, isDesktop, sidebarCollapsed],
  );

  const setChatPanelWidth = useCallback(
    (width: number) => {
      const clamped = clampChatPanelWidth(width, viewportWidth, isDesktop && !sidebarCollapsed);
      setPreferredChatWidth(clamped);
      writeStorage(CHAT_WIDTH_KEY, String(clamped));
    },
    [viewportWidth, isDesktop, sidebarCollapsed],
  );

  const resetChatPanelWidth = useCallback(() => {
    setPreferredChatWidth(DEFAULT_CHAT_PANEL_WIDTH);
    writeStorage(CHAT_WIDTH_KEY, String(DEFAULT_CHAT_PANEL_WIDTH));
  }, []);

  return {
    isDesktop,
    sidebarCollapsed,
    toggleSidebar,
    chatPanelWidth,
    minChatPanelWidth: MIN_CHAT_PANEL_WIDTH,
    maxChatPanelWidth,
    setChatPanelWidth,
    resetChatPanelWidth,
    registerOpenChatPanel,
  };
}
