import React, { createContext, useContext, useState, useRef, useCallback, useMemo } from 'react';
import {
  DEFAULT_CHAT_PANEL_WIDTH,
  MAX_CHAT_PANEL_WIDTH,
  MIN_CHAT_PANEL_WIDTH,
  useDesktopPanelLayout,
} from '@/hooks/useDesktopPanelLayout';

type BeforeLeaveFn = (reason?: 'history') => Promise<void>;

interface ShellContextValue {
  isProvided: boolean;
  isWriting: boolean;
  setIsWriting: (writing: boolean) => void;
  registerBeforeLeave: (fn: BeforeLeaveFn | null) => void;
  runBeforeLeave: BeforeLeaveFn;
  sidebarCollapsed: boolean;
  toggleSidebar: () => void;
  chatPanelWidth: number;
  minChatPanelWidth: number;
  maxChatPanelWidth: number;
  setChatPanelWidth: (width: number) => void;
  resetChatPanelWidth: () => void;
  registerOpenChatPanel: () => () => void;
}

const noopRelease = () => {};

const ShellContext = createContext<ShellContextValue>({
  isProvided: false,
  isWriting: false,
  setIsWriting: () => {},
  registerBeforeLeave: () => {},
  runBeforeLeave: async () => {},
  sidebarCollapsed: false,
  toggleSidebar: () => {},
  chatPanelWidth: DEFAULT_CHAT_PANEL_WIDTH,
  minChatPanelWidth: MIN_CHAT_PANEL_WIDTH,
  maxChatPanelWidth: MAX_CHAT_PANEL_WIDTH,
  setChatPanelWidth: () => {},
  resetChatPanelWidth: () => {},
  registerOpenChatPanel: () => noopRelease,
});

export const ShellProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isWriting, setIsWriting] = useState(false);
  const beforeLeaveRef = useRef<BeforeLeaveFn | null>(null);
  const panelLayout = useDesktopPanelLayout();

  const registerBeforeLeave = useCallback((fn: BeforeLeaveFn | null) => {
    beforeLeaveRef.current = fn;
  }, []);

  const runBeforeLeave = useCallback<BeforeLeaveFn>(async (reason) => {
    if (beforeLeaveRef.current) {
      await beforeLeaveRef.current(reason);
    }
  }, []);

  const value = useMemo<ShellContextValue>(
    () => ({
      isProvided: true,
      isWriting,
      setIsWriting,
      registerBeforeLeave,
      runBeforeLeave,
      sidebarCollapsed: panelLayout.sidebarCollapsed,
      toggleSidebar: panelLayout.toggleSidebar,
      chatPanelWidth: panelLayout.chatPanelWidth,
      minChatPanelWidth: panelLayout.minChatPanelWidth,
      maxChatPanelWidth: panelLayout.maxChatPanelWidth,
      setChatPanelWidth: panelLayout.setChatPanelWidth,
      resetChatPanelWidth: panelLayout.resetChatPanelWidth,
      registerOpenChatPanel: panelLayout.registerOpenChatPanel,
    }),
    [
      isWriting,
      registerBeforeLeave,
      runBeforeLeave,
      panelLayout.sidebarCollapsed,
      panelLayout.toggleSidebar,
      panelLayout.chatPanelWidth,
      panelLayout.minChatPanelWidth,
      panelLayout.maxChatPanelWidth,
      panelLayout.setChatPanelWidth,
      panelLayout.resetChatPanelWidth,
      panelLayout.registerOpenChatPanel,
    ],
  );

  return <ShellContext.Provider value={value}>{children}</ShellContext.Provider>;
};

export function useShell(): ShellContextValue {
  return useContext(ShellContext);
}
