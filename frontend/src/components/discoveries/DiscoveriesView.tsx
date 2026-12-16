import React, { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '@/utils/api';
import { useOptionalTheme } from '@/contexts/ThemeContext';
import { useShell } from '@/contexts/ShellContext';
import { formatDate, type AppCalendar, type AppLanguage } from '@utils/localeFormat';
import { DiscoveriesPayload, PatternExcerpt } from '@/types/discoveries';
import type { ChatAnchor } from '@/types/chat';
import { useChatStream } from '@hooks/useChatStream';
import { WaitMark } from '@components/common';
import { AnchoredChatPanel } from '@components/chat';
import { JourneySection } from './JourneySection';
import { EmergingSection } from './EmergingSection';

interface DiscoveriesViewProps {
  isDark?: boolean;
  onSaveTakeawayEntry?: (text: string, sourceTitle: string) => Promise<void>;
  onOpenEntry?: (entryId: string) => void;
}

export const DiscoveriesView: React.FC<DiscoveriesViewProps> = ({
  isDark,
  onSaveTakeawayEntry,
  onOpenEntry,
}) => {
  const { t, i18n } = useTranslation();
  const theme = useOptionalTheme();
  const { sidebarCollapsed } = useShell();
  const language: AppLanguage = theme?.language ?? (i18n.language === 'fa' ? 'fa' : 'en');
  const calendar: AppCalendar = theme?.calendar ?? 'persian';
  const [data, setData] = useState<DiscoveriesPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const lastAnchorRef = useRef<ChatAnchor | null>(null);

  const {
    anchor: panelAnchor,
    messages: panelMessages,
    connectionState: panelConnectionState,
    isStreaming: panelIsStreaming,
    error: panelError,
    sendMessage: sendPanelMessage,
    sendEdit, retry, failedContent,
    openAnchoredChat,
    requestOpening,
    stopStreaming: stopPanelStreaming,
    disconnect: resetPanelChat,
  } = useChatStream();

  const resolvedIsDark =
    isDark ?? (typeof document !== 'undefined' && document.documentElement.dataset.mode === 'dark');

  const handleExplorePattern = (insight: string, excerpts?: PatternExcerpt[]) => {
    const firstExcerpt = excerpts?.[0];
    const rawDate = firstExcerpt?.entryDate;
    const sourceDate = rawDate
      ? (language === 'fa' && /^\d{4}-\d{2}-\d{2}/.test(rawDate)
          ? formatDate(rawDate, 'fa', calendar, 'short')
          : rawDate)
      : undefined;
    const nextAnchor: ChatAnchor = {
      context_type: 'discoveries',
      source_title: insight,
      source_quote: firstExcerpt?.quote || insight,
      source_date: sourceDate,
    };
    lastAnchorRef.current = nextAnchor;
    setPanelOpen(true);
    openAnchoredChat(nextAnchor);
  };

  useEffect(() => {
    let isMounted = true;

    async function fetchDiscoveries() {
      try {
        setLoading(true);
        setError(null);
        const res = await api.get<DiscoveriesPayload>('/discoveries');
        if (isMounted) {
          setData(res);
        }
      } catch (err) {
        if (isMounted) {
          console.error('Failed to fetch discoveries:', err);
          setError(t('Unable to load discoveries. Please try again later.'));
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    }

    fetchDiscoveries();

    return () => {
      isMounted = false;
    };
  }, [t]);

  if (loading) {
    return (
      <div className="max-w-[640px] w-full mx-auto px-6 md:px-10 py-10 md:py-12">
        <header className="mb-9">
          <h1 className="text-[24px] leading-[1.2] tracking-[-0.015em] font-semibold text-ink m-0">
            {t('Patterns')}
          </h1>
        </header>
        <WaitMark size={24} label={t("Looking for threads in what you've written.")} />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="max-w-[640px] w-full mx-auto px-6 md:px-10 py-10 md:py-12">
        <header className="mb-9">
          <h1 className="text-[24px] leading-[1.2] tracking-[-0.015em] font-semibold text-ink m-0">
            {t('Patterns')}
          </h1>
        </header>
        <div className="py-4">
          <p className="text-danger text-sm mb-4">{error || t('Something went wrong.')}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="btn min-h-[44px] px-4 text-sm font-medium border border-line bg-transparent text-ink hover:bg-panel transition-colors"
          >
            {t('Retry')}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 min-h-0 flex relative overflow-hidden">
      <div className="flex-1 min-w-0 min-h-0 overflow-y-auto scrollbar-theme">
        <div
          className={`max-w-[640px] w-full mx-auto px-6 md:px-10 pb-10 md:pb-12 ${
            panelOpen && sidebarCollapsed ? 'pt-10 md:pt-16' : 'pt-10 md:pt-12'
          }`}
        >
          <header className="mb-9">
            <h1 className="text-[24px] leading-[1.2] tracking-[-0.015em] font-semibold text-ink m-0">
              {t('Patterns')}
            </h1>
          </header>
          <JourneySection journey={data.journey} />
          <EmergingSection
            patterns={data.patterns}
            onStartChat={handleExplorePattern}
            onOpenEntry={onOpenEntry}
          />
        </div>
      </div>

      <AnchoredChatPanel
        isDark={resolvedIsDark}
        isOpen={panelOpen}
        anchor={panelAnchor || lastAnchorRef.current}
        messages={panelMessages}
        isStreaming={panelIsStreaming}
        connectionState={panelConnectionState}
        error={panelError}
        onClose={() => {
          setPanelOpen(false);
          resetPanelChat();
        }}
        onRequestOpening={panelAnchor ? requestOpening : undefined}
        onSendMessage={sendPanelMessage}
        onStopStreaming={stopPanelStreaming}
        onSendEdit={sendEdit}
        onRetry={retry}
        failedContent={failedContent}
        onSaveTakeaway={
          onSaveTakeawayEntry
            ? (text) =>
                onSaveTakeawayEntry(
                  text,
                  (panelAnchor || lastAnchorRef.current)?.source_title || t('Pattern reflection'),
                )
            : undefined
        }
        onOpenSourceEntry={onOpenEntry}
      />
    </div>
  );
};
