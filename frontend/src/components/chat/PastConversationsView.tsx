import React, { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronLeft, Search, Trash2, X } from 'lucide-react';
import { useChatStream } from '@hooks/useChatStream';
import { api } from '@utils/api';
import { chatListResponseSchema } from '@/types/schemas';
import type { ChatSummary } from '@/types/chat';
import { WaitMark } from '@components/common';
import { ConfirmModal } from '@components/journal';
import { useOptionalTheme } from '@/contexts/ThemeContext';
import { formatDate, formatNumber, type AppCalendar, type AppLanguage } from '@utils/localeFormat';
import { ConversationThread } from './ConversationThread';

interface PastConversationsViewProps {
  isDark: boolean;
  isActive: boolean;
  selectedChatId: string | null;
  onSelectChat: (id: string | null, action?: 'push' | 'replace') => void;
  onBack: () => void;
  onGoToJournal?: () => void;
  onOpenEntry?: (entryId: string, chatId?: string) => void;
  onSaveTakeawayEntry?: (text: string, sourceTitle: string) => Promise<void>;
}

const ISO_DATE_PREFIX_RE = /^\d{4}-\d{2}-\d{2}/;

function formatContextDate(rawDate: string, language: AppLanguage, calendar: AppCalendar): string {
  if (language === 'fa' && ISO_DATE_PREFIX_RE.test(rawDate)) {
    return formatDate(rawDate, 'fa', calendar, 'short');
  }
  return rawDate;
}

export const PastConversationsView: React.FC<PastConversationsViewProps> = ({
  isDark,
  isActive,
  selectedChatId,
  onSelectChat,
  onBack,
  onGoToJournal,
  onOpenEntry,
  onSaveTakeawayEntry,
}) => {
  const { t, i18n } = useTranslation();
  const theme = useOptionalTheme();
  const language: AppLanguage = theme?.language ?? (i18n.language === 'fa' ? 'fa' : 'en');
  const calendar: AppCalendar = theme?.calendar ?? 'persian';

  const getConversationContextLabel = (chat: ChatSummary): string => {
    const formattedDate = chat.source_date ? formatContextDate(chat.source_date, language, calendar) : null;
    if (chat.linked_entry_id) {
      if (chat.source_title) {
        return formattedDate
          ? t('conversations.aboutTitled', { title: chat.source_title, date: formattedDate })
          : t('conversations.aboutTitledNoDate', { title: chat.source_title });
      }
      return formattedDate
        ? t('conversations.aboutUntitled', { date: formattedDate })
        : t('conversations.aboutUntitledNoDate');
    }
    if (chat.context_type === 'discoveries') {
      return chat.source_title
        ? t('conversations.aboutPattern', { title: chat.source_title })
        : t('About a pattern');
    }
    return t('Not linked to an entry');
  };

  const {
    chatId,
    anchor,
    messages,
    connectionState,
    isStreaming,
    error,
    sendMessage,
    sendEdit,
    stopStreaming,
    retry,
    failedContent,
    loadChat,
    disconnect,
  } = useChatStream();

  const [chatList, setChatList] = useState<ChatSummary[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [chatToDelete, setChatToDelete] = useState<string | null>(null);
  const [isClosingFlow, setIsClosingFlow] = useState(false);

  const activeChatId = selectedChatId && selectedChatId !== 'new' ? selectedChatId : null;
  const isLoadingHistory = activeChatId !== null && chatId !== activeChatId;

  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(0);
  useEffect(() => {
    if (!isActive) return;
    let active = true;
    setLoadingList(true);
    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams({ page: String(page), q: searchQuery.trim() });
        const data = await api.get('/chats?' + params, chatListResponseSchema);
        if (!active) return;
        setChatList(data.items);
        setPages(data.total_pages);
        setListError(null);
      } catch {
        if (active) setListError(t('Failed to load past conversations'));
      } finally {
        if (active) setLoadingList(false);
      }
    }, searchQuery ? 250 : 0);
    return () => { active = false; clearTimeout(timer); };
  }, [isActive, page, searchQuery, t]);

  useEffect(() => {
    setIsClosingFlow(false);
    if (activeChatId) {
      if (chatId !== activeChatId) {
        loadChat(activeChatId);
      }
    } else if (chatId) {
      disconnect();
    }
  }, [activeChatId, chatId, loadChat, disconnect]);

  const handleDeleteChat = async (id: string) => {
    const previous = chatList;
    setChatList((prev) => prev.filter((c) => c.id !== id));
    if (activeChatId === id) {
      onSelectChat(null);
    }
    try {
      await api.delete(`/chats/${id}`);
    } catch {
      setChatList(previous);
      setListError(t('Could not delete conversation'));
    }
  };

  const activeSummary = useMemo(
    () => (activeChatId ? chatList.find((c) => c.id === activeChatId) ?? null : null),
    [chatList, activeChatId],
  );

  const hasUserMessages = messages.some((m) => m.role === 'user');

  const handleBackFromThread = () => {
    if (hasUserMessages && onSaveTakeawayEntry && !isClosingFlow) {
      setIsClosingFlow(true);
      return;
    }
    stopStreaming();
    setIsClosingFlow(false);
    onSelectChat(null);
  };

  if (activeChatId) {
    const threadTitle =
      activeSummary?.title || anchor?.source_title || activeSummary?.source_title || t('Conversation');

    return (
      <div className="flex-1 min-h-0 h-full flex flex-col">
        <header className="shrink-0 pt-3 px-6 min-[900px]:px-10 min-h-[56px]">
          <div className="max-w-[640px] mx-auto w-full flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 min-w-0 -ms-3">
              <button
                type="button"
                onClick={handleBackFromThread}
                className="w-[44px] h-[44px] inline-flex items-center justify-center rounded-control text-ink hover:bg-panel transition-colors bg-transparent border-0 cursor-pointer shrink-0"
                aria-label={t('Back to past conversations')}
              >
                <ChevronLeft className="w-5 h-5 rtl:rotate-180" strokeWidth={1.75} />
              </button>
              <h1 className="text-[18px] font-semibold text-ink m-0 truncate bidi-plaintext">{threadTitle}</h1>
            </div>

            <div className="flex items-center gap-1 shrink-0 -me-2">
              {anchor?.linked_entry_id && onOpenEntry && (
                <button
                  type="button"
                  onClick={() => onOpenEntry(anchor.linked_entry_id!, activeChatId)}
                  className="bg-transparent border-0 px-2.5 min-h-[44px] text-[13px] text-brand-text hover:underline cursor-pointer"
                >
                  {t('Open entry')}
                </button>
              )}
              <button
                type="button"
                onClick={() => setChatToDelete(activeChatId)}
                aria-label={t('Delete conversation')}
                className="w-[44px] h-[44px] inline-flex items-center justify-center rounded-control text-muted-ink hover:text-danger hover:bg-panel transition-colors bg-transparent border-0 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>
          </div>
        </header>

        <div className="flex-1 min-h-0 flex flex-col max-w-[640px] mx-auto w-full min-[900px]:px-5">
          <ConversationThread
            isDark={isDark}
            anchor={anchor}
            messages={messages}
            isStreaming={isStreaming}
            isLoadingHistory={isLoadingHistory}
            connectionState={connectionState}
            error={error}
            isClosingFlow={isClosingFlow}
            onSendMessage={sendMessage}
            onSendEdit={sendEdit}
            onRetry={retry}
            failedContent={failedContent}
            onStopStreaming={stopStreaming}
            onOpenSourceEntry={
              onOpenEntry ? (entryId) => onOpenEntry(entryId, activeChatId) : undefined
            }
            onSaveTakeaway={
              onSaveTakeawayEntry
                ? async (text) => {
                    await onSaveTakeawayEntry(text, threadTitle);
                    setIsClosingFlow(false);
                    onSelectChat(null);
                  }
                : undefined
            }
            onDismissClosing={() => {
              stopStreaming();
              setIsClosingFlow(false);
              onSelectChat(null);
            }}
          />
        </div>

        <ConfirmModal
          isOpen={chatToDelete !== null}
          title={t('Delete conversation')}
          message={t('conversations.deletePrompt', { title: threadTitle })}
          confirmLabel={t('Delete')}
          variant="danger"
          onConfirm={() => {
            if (chatToDelete) handleDeleteChat(chatToDelete);
            setChatToDelete(null);
          }}
          onCancel={() => setChatToDelete(null)}
        />
      </div>
    );
  }

  return (
    <div className="flex-1 min-h-0 overflow-y-auto scrollbar-theme">
      <div className="max-w-[640px] w-full mx-auto px-6 md:px-10 py-6 md:py-10">
        <div className="mb-4 -ms-3">
          <button
            type="button"
            onClick={onBack}
            className="w-[44px] h-[44px] inline-flex items-center justify-center rounded-control text-ink hover:bg-panel transition-colors bg-transparent border-0 cursor-pointer"
            aria-label={t('Back to settings')}
          >
            <ChevronLeft className="w-5 h-5 rtl:rotate-180" strokeWidth={1.75} />
          </button>
        </div>

        <header className="mb-8">
          <h1 className="text-[24px] leading-[1.2] tracking-[-0.015em] font-semibold text-ink m-0">
            {t('Past conversations')}
          </h1>
        </header>

        {(chatList.length > 0 || searchQuery || page > 1) && (
          <div className="relative mb-6">
            <Search
              className="absolute start-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-ink pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              maxLength={200}
              onChange={(e) => { setPage(1); setSearchQuery(e.target.value); }}
              placeholder={t('Search conversations...')}
              aria-label={t('Search past conversations')}
              className="input-field w-full min-h-[44px] ps-9 pe-9 text-[15px]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => { setPage(1); setSearchQuery(''); }}
                aria-label={t('Clear search')}
                className="absolute end-2 top-1/2 -translate-y-1/2 p-1.5 text-muted-ink hover:text-ink bg-transparent border-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        )}

        {listError && (
          <p role="alert" className="text-[13px] text-danger mb-4">
            {listError}
          </p>
        )}

        {loadingList && chatList.length === 0 ? (
          <div className="py-12">
            <WaitMark size={24} label={t('Loading conversations...')} />
          </div>
        ) : chatList.length === 0 && !searchQuery && page === 1 ? (
          <div className="py-4 space-y-4">
            <p className="text-[15px] text-ink m-0">{t('No conversations yet.')}</p>
            <p className="text-[14px] text-muted-ink m-0 leading-[var(--lh-ui,1.6)]">
              {t('Open any journal entry or pattern and choose Explore in chat to begin a conversation grounded in your writing.')}
            </p>
            {onGoToJournal && (
              <button
                type="button"
                onClick={onGoToJournal}
                className="btn-primary min-h-[44px] px-5 text-[15px] font-medium cursor-pointer"
              >
                {t('Go to Journal')}
              </button>
            )}
          </div>
        ) : chatList.length === 0 ? (
          <p role="status" className="text-[14px] text-muted-ink py-6">
            {t('No conversations match your search.')}
          </p>
        ) : (
          <div>
            {chatList.map((chat) => (
              <div
                key={chat.id}
                className="group border-t border-line py-4 flex items-center justify-between gap-4"
              >
                <button
                  type="button"
                  onClick={() => onSelectChat(chat.id)}
                  className="flex-1 min-w-0 text-start bg-transparent border-0 p-0 cursor-pointer"
                >
                  <h2 className="m-0 text-[16px] leading-[var(--lh-title,1.4)] font-medium text-ink truncate bidi-plaintext">
                    {chat.title || chat.source_title || t('Conversation')}
                  </h2>
                  <span className="block text-[13px] text-muted-ink mt-1">
                    {getConversationContextLabel(chat)}
                    {' · '}
                    {formatNumber(chat.message_count, language)} {t(chat.message_count === 1 ? 'message' : 'messages')}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setChatToDelete(chat.id)}
                  aria-label={t('journal.deleteConversationAria', {
                    title: chat.title || chat.source_title || t('Conversation'),
                  })}
                  className="md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100 p-2 rounded-control text-muted-ink hover:text-danger bg-transparent border-0 transition-opacity cursor-pointer shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
        {(pages > 1 || page > 1) && (
          <nav aria-label={t('Conversation pages')} className="flex justify-between mt-4">
            <button disabled={loadingList || page === 1} onClick={() => setPage(page - 1)}>{t('Previous')}</button>
            <button disabled={loadingList || page >= pages} onClick={() => setPage(page + 1)}>{t('Next')}</button>
          </nav>
        )}
      </div>

      <ConfirmModal
        isOpen={chatToDelete !== null}
        title={t('Delete conversation')}
        message={t('conversations.deletePrompt', {
          title:
            chatList.find((c) => c.id === chatToDelete)?.title ||
            chatList.find((c) => c.id === chatToDelete)?.source_title ||
            t('this conversation'),
        })}
        confirmLabel={t('Delete')}
        variant="danger"
        onConfirm={() => {
          if (chatToDelete) handleDeleteChat(chatToDelete);
          setChatToDelete(null);
        }}
        onCancel={() => setChatToDelete(null)}
      />
    </div>
  );
};
