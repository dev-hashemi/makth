import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { ModalPortal } from '@components/common/ModalPortal';
import { useShell } from '@/contexts/ShellContext';
import { useIsDesktop } from '@/hooks/useIsDesktop';
import {
  DEFAULT_CHAT_PANEL_WIDTH,
  MIN_CHAT_PANEL_WIDTH,
  clampChatPanelWidth,
  getMaxChatPanelWidth,
} from '@/hooks/useDesktopPanelLayout';
import type { ChatAnchor, ChatMessage, ConnectionState } from '@/types/chat';
import { ConversationThread } from './ConversationThread';

interface AnchoredChatPanelProps {
  isDark: boolean;
  isOpen: boolean;
  anchor: ChatAnchor | null;
  messages: ChatMessage[];
  isStreaming: boolean;
  isLoadingHistory?: boolean;
  connectionState: ConnectionState;
  error: string | null;
  onClose: () => void;
  onRequestOpening?: () => void;
  onSendEdit?: (content: string, index: number) => void;
  onSendMessage: (content: string) => void;
  onStopStreaming: () => void;
  onRetry?: () => void;
  failedContent?: string;
  onSaveTakeaway?: (text: string) => Promise<void>;
  onOpenSourceEntry?: (entryId: string) => void;
}

export const AnchoredChatPanel: React.FC<AnchoredChatPanelProps> = ({
  isDark,
  isOpen,
  anchor,
  messages,
  isStreaming,
  isLoadingHistory = false,
  connectionState,
  error,
  onClose,
  onRequestOpening,
  onSendMessage,
  onSendEdit,
  onStopStreaming,
  onRetry,
  failedContent,
  onSaveTakeaway,
  onOpenSourceEntry,
}) => {
  const { t } = useTranslation();
  const isDesktop = useIsDesktop();
  const shell = useShell();
  const [isClosingFlow, setIsClosingFlow] = useState(false);
  const [standaloneWidth, setStandaloneWidth] = useState(DEFAULT_CHAT_PANEL_WIDTH);
  const [isResizing, setIsResizing] = useState(false);
  const dragRef = useRef<{ startX: number; startWidth: number; isRtl: boolean } | null>(null);

  const hasUserMessages = messages.some((m) => m.role === 'user');
  const viewportWidth = typeof window !== 'undefined' ? window.innerWidth : 1280;

  const minWidth = shell.isProvided ? shell.minChatPanelWidth : MIN_CHAT_PANEL_WIDTH;
  const maxWidth = shell.isProvided
    ? shell.maxChatPanelWidth
    : getMaxChatPanelWidth(viewportWidth, false);
  const effectiveWidth = shell.isProvided
    ? shell.chatPanelWidth
    : clampChatPanelWidth(standaloneWidth, viewportWidth, false);

  const applyWidth = (nextWidth: number) => {
    if (shell.isProvided) {
      shell.setChatPanelWidth(nextWidth);
    } else {
      setStandaloneWidth(clampChatPanelWidth(nextWidth, viewportWidth, false));
    }
  };
  const applyWidthRef = useRef(applyWidth);
  applyWidthRef.current = applyWidth;

  const resetWidth = () => {
    if (shell.isProvided) {
      shell.resetChatPanelWidth();
    } else {
      setStandaloneWidth(DEFAULT_CHAT_PANEL_WIDTH);
    }
  };

  const registerOpenChatPanel = shell.registerOpenChatPanel;
  useEffect(() => {
    if (!isOpen || !isDesktop) return;
    return registerOpenChatPanel();
  }, [isOpen, isDesktop, registerOpenChatPanel]);

  useEffect(() => {
    if (!isOpen) {
      setIsClosingFlow(false);
      setIsResizing(false);
      dragRef.current = null;
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isResizing) return;

    const prevUserSelect = document.body.style.userSelect;
    const prevCursor = document.body.style.cursor;
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'col-resize';

    const handlePointerMove = (e: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag) return;
      const delta = drag.isRtl ? e.clientX - drag.startX : drag.startX - e.clientX;
      applyWidthRef.current(drag.startWidth + delta);
    };

    const stopResizing = () => {
      dragRef.current = null;
      setIsResizing(false);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', stopResizing);
    window.addEventListener('pointercancel', stopResizing);

    return () => {
      document.body.style.userSelect = prevUserSelect;
      document.body.style.cursor = prevCursor;
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', stopResizing);
      window.removeEventListener('pointercancel', stopResizing);
    };
  }, [isResizing]);

  if (!isOpen) return null;

  const handleResizePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button && e.button !== 0) return;
    e.preventDefault();
    dragRef.current = {
      startX: e.clientX,
      startWidth: effectiveWidth,
      isRtl: typeof document !== 'undefined' && document.documentElement.dir === 'rtl',
    };
    setIsResizing(true);
  };

  const handleResizeKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const isRtl = typeof document !== 'undefined' && document.documentElement.dir === 'rtl';
    const step = e.shiftKey ? 48 : 16;

    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      applyWidth(effectiveWidth + (isRtl ? -step : step));
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      applyWidth(effectiveWidth + (isRtl ? step : -step));
    } else if (e.key === 'Home') {
      e.preventDefault();
      applyWidth(minWidth);
    } else if (e.key === 'End') {
      e.preventDefault();
      applyWidth(maxWidth);
    }
  };

  const handleRequestClose = () => {
    if (isClosingFlow) {
      onStopStreaming();
      setIsClosingFlow(false);
      onClose();
      return;
    }
    if (hasUserMessages && onSaveTakeaway) {
      setIsClosingFlow(true);
      return;
    }
    onStopStreaming();
    onClose();
  };

  const handleDismissClosing = () => {
    onStopStreaming();
    setIsClosingFlow(false);
    onClose();
  };

  const handleSaveTakeaway = async (text: string) => {
    if (!onSaveTakeaway) return;
    await onSaveTakeaway(text);
    setIsClosingFlow(false);
    onClose();
  };

  const panelHeaderLabel =
    anchor?.context_type === 'discoveries' ? t('About this pattern') : t('About this passage');

  const panelContent = (
    <aside
      aria-label={t('Conversation about this passage')}
      style={isDesktop ? { width: `${effectiveWidth}px` } : undefined}
      className={
        isDesktop
          ? 'relative shrink-0 max-w-full h-full border-s border-line bg-panel flex flex-col makth-fade-in'
          : 'fixed inset-x-0 bottom-0 h-[78dvh] rounded-t-sheet bg-panel z-50 shadow-[0_-8px_24px_rgba(0,0,0,0.16)] flex flex-col makth-fade-in'
      }
    >
      {isDesktop && (
        <div
          role="separator"
          tabIndex={0}
          aria-orientation="vertical"
          aria-label={t('Resize conversation panel')}
          aria-valuenow={Math.round(effectiveWidth)}
          aria-valuemin={minWidth}
          aria-valuemax={Math.round(maxWidth)}
          onPointerDown={handleResizePointerDown}
          onDoubleClick={resetWidth}
          onKeyDown={handleResizeKeyDown}
          className={`makth-resize-handle ${isResizing ? 'is-active' : ''}`}
        />
      )}

      <header className="shrink-0 flex items-center justify-between gap-2 px-5 pe-2 pt-3 min-h-[52px]">
        <span className="text-[13px] font-medium text-muted-ink">{panelHeaderLabel}</span>
        <button
          type="button"
          onClick={handleRequestClose}
          aria-label={t('Close conversation')}
          className="w-[44px] h-[44px] inline-flex items-center justify-center rounded-control text-ink hover:bg-paper/60 transition-colors bg-transparent border-0 cursor-pointer"
        >
          <X className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />
        </button>
      </header>

      <ConversationThread
        isDark={isDark}
        anchor={anchor}
        messages={messages}
        isStreaming={isStreaming}
        isLoadingHistory={isLoadingHistory}
        connectionState={connectionState}
        error={error}
        isClosingFlow={isClosingFlow}
        autoFocusInput={isDesktop && Boolean(anchor)}
        onRequestOpening={onRequestOpening}
        onSendMessage={onSendMessage}
        onStopStreaming={onStopStreaming}
        onRetry={onRetry}
        failedContent={failedContent}
        onSendEdit={onSendEdit}
        onSaveTakeaway={onSaveTakeaway ? handleSaveTakeaway : undefined}
        onDismissClosing={handleDismissClosing}
        onOpenSourceEntry={onOpenSourceEntry}
      />
    </aside>
  );

  if (!isDesktop) {
    return (
      <ModalPortal>
        <div
          className="fixed inset-0 bg-scrim z-40 makth-scrim-in"
          onClick={handleRequestClose}
          aria-hidden="true"
        />
        {panelContent}
      </ModalPortal>
    );
  }

  return panelContent;
};
