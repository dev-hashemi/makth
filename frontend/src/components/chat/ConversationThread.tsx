import { api } from '@utils/api';
import React, { useRef, useState, useEffect, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowUp, Square, AlertCircle, ChevronDown } from 'lucide-react';
import { WaitMark } from '@components/common';
import { useChatScroll } from '@hooks/useChatScroll';
import type { ChatAnchor, ChatMessage, ConnectionState } from '@/types/chat';
import { ChatMessageList } from './ChatMessageList';

const MAX_TEXTAREA_ROWS = 8;
const LINE_HEIGHT = 22;
const INPUT_VERTICAL_PADDING = 22;
const SOFT_LIMIT_MESSAGES = 6;

interface ConversationThreadProps {
  isDark: boolean;
  anchor: ChatAnchor | null;
  messages: ChatMessage[];
  isStreaming: boolean;
  isLoadingHistory?: boolean;
  connectionState: ConnectionState;
  error: string | null;
  isClosingFlow?: boolean;
  emptyPrompt?: string;
  autoFocusInput?: boolean;
  onRequestOpening?: () => void;
  onSendMessage: (content: string) => void;
  onSendEdit?: (content: string, messageIndex: number) => void;
  onStopStreaming: () => void;
  onRetry?: () => void;
  failedContent?: string;
  onSaveTakeaway?: (text: string) => Promise<void>;
  onDismissClosing?: () => void;
  onOpenSourceEntry?: (entryId: string) => void;
}

export const ConversationThread: React.FC<ConversationThreadProps> = ({
  isDark,
  anchor,
  messages,
  isStreaming,
  isLoadingHistory = false,
  connectionState,
  error,
  isClosingFlow = false,
  emptyPrompt,
  autoFocusInput = false,
  onRequestOpening,
  onSendMessage,
  onSendEdit,
  onStopStreaming,
  onRetry,
  failedContent,
  onSaveTakeaway,
  onDismissClosing,
  onOpenSourceEntry,
}) => {
  const { t } = useTranslation();
  const resolvedEmptyPrompt = emptyPrompt ?? t('Write a note or question about this passage.');
  const [pause, setPause] = useState<'offer' | 'rest'>();
  const hasConversation = !!anchor || messages.length > 0;
  useEffect(() => {
    if (!hasConversation) return;
    let active = true;
    setPause(undefined);
    const offerPause = async () => {
      const result = await api.get<{pause:boolean}>('/echoes/pause');
      if (active && result?.pause) setPause('offer');
    };
    void offerPause().catch(() => {});
    return () => { active = false; };
  }, [hasConversation, anchor?.linked_entry_id]);
  const [input, setInput] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editContent, setEditContent] = useState('');
  const [expandedMessages, setExpandedMessages] = useState<Set<string>>(new Set());
  const [keepText, setKeepText] = useState('');
  const [savingKeep, setSavingKeep] = useState(false);
  const [keepError, setKeepError] = useState<string | null>(null);

  const inputRef = useRef<HTMLTextAreaElement>(null);
  const editInputRef = useRef<HTMLTextAreaElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  const { messagesEndRef, showScrollButton, scrollToBottom, resetScrollLock } = useChatScroll(
    messages,
    scrollContainerRef,
  );

  const autoResize = useCallback(() => {
    const el = inputRef.current;
    if (!el) return;
    const maxHeight = MAX_TEXTAREA_ROWS * LINE_HEIGHT;
    const minHeight = LINE_HEIGHT + INPUT_VERTICAL_PADDING;
    el.style.height = '0px';
    el.style.height = `${Math.max(minHeight, Math.min(el.scrollHeight, maxHeight))}px`;
    el.style.overflowY = el.scrollHeight > maxHeight ? 'auto' : 'hidden';
  }, []);

  useEffect(() => {
    autoResize();
  }, [input, autoResize, isClosingFlow]);

  useEffect(() => {
    if (!autoFocusInput || messages.length > 0 || isLoadingHistory || isClosingFlow || editingId || connectionState !== 'connected') {
      return;
    }
    inputRef.current?.focus();
  }, [autoFocusInput, messages.length, isLoadingHistory, isClosingFlow, editingId, connectionState, anchor]);

  const handleSend = () => {
    const trimmed = input.trim();
    if (editingId || !trimmed || connectionState !== 'connected' || isStreaming) return;
    resetScrollLock();
    onSendMessage(trimmed);
    setInput('');
    inputRef.current?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const toggleExpand = useCallback((id: string) => {
    setExpandedMessages((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const handleCopy = useCallback(async (id: string, content: string) => {
    await navigator.clipboard.writeText(content);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  }, []);

  const lastUserIdx = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === 'user') return i;
    }
    return -1;
  }, [messages]);

  useEffect(() => {
    if (editingId && messages[lastUserIdx]?.id !== editingId) setEditingId(null);
  }, [editingId, lastUserIdx, messages]);

  const handleSaveKeep = async () => {
    const trimmed = keepText.trim();
    if (!trimmed || !onSaveTakeaway || savingKeep) return;
    setSavingKeep(true);
    setKeepError(null);
    try {
      await onSaveTakeaway(trimmed);
      setKeepText('');
    } catch (err: any) {
      setKeepError(err?.message || t('Could not save entry'));
    } finally {
      setSavingKeep(false);
    }
  };

  const hasAnchorContent = Boolean(anchor && (anchor.source_quote || anchor.source_title));
  const reachedSoftLimit = messages.length >= SOFT_LIMIT_MESSAGES && !isStreaming;

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      {pause && (
        <aside className="px-5 py-3 text-sm text-muted-ink border-b border-line">
          {pause === 'offer' ? t('Want to pause for a moment?') : t('Take a moment to notice something around you.')}
          <div className="flex gap-4">
            {pause === 'offer' && <button className="min-h-11" onClick={() => {
              if (isStreaming) onStopStreaming();
              setPause('rest');
            }}>{t('Pause')}</button>}
            <button className="min-h-11" onClick={() => setPause(undefined)}>{t('Continue')}</button>
          </div>
        </aside>
      )}
      <div
        ref={scrollContainerRef}
        className="flex-1 min-h-0 overflow-y-auto scrollbar-theme px-5 py-4"
      >
        {isLoadingHistory ? (
          <div className="min-h-[200px] flex items-center justify-center">
            <WaitMark size={22} label={t('Loading conversation...')} />
          </div>
        ) : (
          <>
            {hasAnchorContent && anchor && (
              <div className="border-s-2 border-line ps-3.5 py-0.5 mb-5">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="text-[12px] font-medium text-brand-text">
                    {anchor.source_date
                      ? t('echo.wrote', { date: anchor.source_date })
                      : anchor.context_type === 'discoveries'
                        ? t('Pattern')
                        : t('From this entry')}
                  </span>
                  {anchor.linked_entry_id && onOpenSourceEntry && (
                    <button
                      type="button"
                      onClick={() => onOpenSourceEntry(anchor.linked_entry_id!)}
                      className="bg-transparent border-0 p-0 text-[12px] text-muted-ink hover:text-ink underline cursor-pointer"
                    >
                      {t('Open entry')}
                    </button>
                  )}
                </div>
                <p
                  className="m-0 text-[15px] leading-[var(--lh-ui,1.6)] text-ink line-clamp-4 bidi-plaintext"
                  style={{ fontFamily: 'var(--font-write)' }}
                >
                  {anchor.source_quote || anchor.source_title}
                </p>
              </div>
            )}

            {messages.length === 0 ? (
              <div className="py-8 space-y-2">
                <p className="text-[14px] text-muted-ink m-0 leading-[var(--lh-ui,1.6)]">{resolvedEmptyPrompt}</p>
                {anchor && onRequestOpening && (
                  <button
                    type="button"
                    onClick={onRequestOpening}
                    disabled={connectionState !== 'connected' || isStreaming}
                    className="inline-flex items-center min-h-[44px] bg-transparent border-0 p-0 text-[14px] font-medium text-brand-text hover:underline cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    {t('Offer a reflection')}
                  </button>
                )}
              </div>
            ) : (
              <ChatMessageList
                messages={messages}
                isDark={isDark}
                isStreaming={isStreaming}
                lastUserIdx={lastUserIdx}
                editingId={editingId}
                editContent={editContent}
                copiedId={copiedId}
                expandedMessages={expandedMessages}
                editInputRef={editInputRef}
                messagesEndRef={messagesEndRef}
                setEditContent={setEditContent}
                setEditingId={setEditingId}
                sendEdit={onSendEdit}
                handleCopy={handleCopy}
                toggleExpand={toggleExpand}
              />
            )}

            {reachedSoftLimit && (
              <p className="text-[13px] text-muted-ink mt-4 mb-0">
                {t('This might be a good place to stop.')}
              </p>
            )}
          </>
        )}
      </div>

      {isClosingFlow ? (
        <div className="shrink-0 border-t border-line px-5 py-4 space-y-3">
          <label htmlFor="chat-keep-reflection" className="block text-[13px] font-medium text-ink">
            {t('Anything you want to keep?')}
          </label>
          <textarea
            id="chat-keep-reflection"
            rows={3}
            value={keepText}
            onChange={(e) => setKeepText(e.target.value)}
            placeholder={t('Write a brief follow-up note in your own words...')}
            className="input-field bg-paper w-full min-h-[84px] resize-none px-3 py-2 text-[15px] leading-[var(--lh-ui,1.5)] placeholder:text-muted-ink bidi-plaintext"
            autoFocus
          />
          {keepError && (
            <p role="alert" className="text-[12px] text-danger m-0">
              {keepError}
            </p>
          )}
          <div className="flex items-center gap-3 flex-wrap">
            <button
              type="button"
              onClick={handleSaveKeep}
              disabled={!keepText.trim() || savingKeep}
              className="btn-primary min-h-[40px] px-4 text-[14px] font-medium disabled:opacity-45 cursor-pointer"
            >
              {savingKeep ? t('Saving…') : t('Save as an entry')}
            </button>
            {onDismissClosing && (
              <button
                type="button"
                onClick={onDismissClosing}
                className="bg-transparent border-0 p-2 min-h-[40px] text-[14px] text-muted-ink hover:text-ink transition-colors cursor-pointer"
              >
                {t('Close without saving')}
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="shrink-0 px-5 pt-3 pb-4 border-t border-line relative">
          {showScrollButton && (
            <div className="flex justify-center pb-2">
              <button
                type="button"
                onClick={scrollToBottom}
                className="w-8 h-8 rounded-full btn-primary transition-all flex items-center justify-center cursor-pointer"
                title={t('Scroll to bottom')}
              >
                <ChevronDown className="w-4 h-4" />
              </button>
            </div>
          )}

          {error && failedContent && (
            <p className="max-h-24 overflow-y-auto break-words text-sm text-muted-ink">{t('Unsent:')} {failedContent}</p>
          )}
          {error && (
            <div className="mb-2 flex items-center gap-2 text-danger text-xs">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span className="flex-1">{error}</span>
              {onRetry && (
                <button
                  type="button"
                  onClick={onRetry}
                  className="bg-transparent border-0 p-0 text-xs text-brand-text underline cursor-pointer"
                >
                  {t('Retry')}
                </button>
              )}
            </div>
          )}

          <div className="flex gap-2 items-end">
            <textarea
              ref={inputRef}
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={
                connectionState === 'connected'
                  ? t('Type a message...')
                  : connectionState === 'failed'
                    ? t('Connection lost')
                    : t('Disconnected')
              }
              disabled={!!editingId || connectionState !== 'connected'}
              className="input-field bg-paper flex-1 min-h-[44px] resize-none px-3 py-[10px] text-[15px] leading-[22px] placeholder:text-muted-ink scrollbar-theme bidi-plaintext"
            />
            {isStreaming ? (
              <button
                type="button"
                onClick={onStopStreaming}
                aria-label={t('Stop')}
                className="w-[44px] h-[44px] rounded-control flex items-center justify-center shrink-0 text-danger hover:bg-paper/60 bg-transparent border-0 transition-colors cursor-pointer"
              >
                <Square className="w-4 h-4" strokeWidth={1.75} />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSend}
                disabled={!!editingId || !input.trim() || connectionState !== 'connected'}
                aria-label={t('Send')}
                className="w-[44px] h-[44px] rounded-control flex items-center justify-center shrink-0 text-ink hover:bg-paper/60 bg-transparent border-0 transition-colors cursor-pointer disabled:text-muted-ink disabled:opacity-40 disabled:hover:bg-transparent disabled:cursor-not-allowed"
              >
                <ArrowUp className="w-5 h-5" strokeWidth={1.75} />
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
