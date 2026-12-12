import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { Send, Square, AlertCircle, ChevronDown, ChevronLeft, List, Plus } from 'lucide-react';
import { Mark, WaitMark } from '@components/common';
import { useChatStream } from '@hooks/useChatStream';
import { useChatScroll } from '@hooks/useChatScroll';
import { ChatHistorySidebar } from './ChatHistorySidebar';
import { ChatMessageList } from './ChatMessageList';
import { api } from '@utils/api';
import { chatListResponseSchema } from '@/types/schemas';
import type { ChatSummary } from '@/types/chat';

const MAX_TEXTAREA_ROWS = 8;
const LINE_HEIGHT = 22;
const INPUT_VERTICAL_PADDING = 8;

import { ChatContext } from '@/types/chat';

interface ChatViewProps {
  isDark: boolean;
  initialMessage?: string | null;
  onInitialMessageSent?: () => void;
  chatHistoryOpen: boolean;
  onToggleChatHistory: () => void;
  selectedChatId: string | null;
  onSelectChat: (id: string | null, action?: 'push' | 'replace') => void;
  chatContext?: ChatContext | null;
  onBack?: () => void;
}


export const ChatView: React.FC<ChatViewProps> = ({
  isDark,
  initialMessage,
  onInitialMessageSent,
  chatHistoryOpen,
  onToggleChatHistory,
  selectedChatId,
  onSelectChat,
  chatContext,
  onBack,
}) => {
  const {
    chatId,
    messages,
    connectionState,
    isStreaming,
    isContextLoaded,
    error,
    sendMessage,
    sendEdit,
    stopStreaming,
    regenerate,
    startNewChat,
    loadChat,
  } = useChatStream();

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const { messagesEndRef, showScrollButton, scrollToBottom, resetScrollLock } = useChatScroll(messages, scrollContainerRef);

  const isLoadingHistory = selectedChatId !== null && selectedChatId !== 'new' && chatId !== selectedChatId;

  const chatIdRef = useRef(chatId);
  useEffect(() => {
    chatIdRef.current = chatId;
  }, [chatId]);

  useEffect(() => {
    setChatListError(null);
    const currentChatId = chatIdRef.current;
    if (selectedChatId === 'new') {
      if (currentChatId !== null) {
        startNewChat();
      }
    } else if (selectedChatId !== null) {
      if (currentChatId !== selectedChatId) {
        loadChat(selectedChatId);
      }
    }
  }, [selectedChatId, loadChat, startNewChat]);


  const selectedChatIdRef = useRef(selectedChatId);
  useEffect(() => {
    selectedChatIdRef.current = selectedChatId;
  }, [selectedChatId]);

  const onSelectChatRef = useRef(onSelectChat);
  useEffect(() => {
    onSelectChatRef.current = onSelectChat;
  }, [onSelectChat]);

  const prevChatIdRef = useRef<string | null>(null);
  useEffect(() => {
    const currentSelected = selectedChatIdRef.current;
    if (chatId && chatId !== prevChatIdRef.current && (currentSelected === 'new' || currentSelected === null)) {
      onSelectChatRef.current(chatId, 'replace');
    }
    prevChatIdRef.current = chatId;
  }, [chatId]);

  const [input, setInput] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editContent, setEditContent] = useState('');
  const [expandedMessages, setExpandedMessages] = useState<Set<string>>(new Set());
  const [chatList, setChatList] = useState<ChatSummary[]>([]);
  const [chatListError, setChatListError] = useState<string | null>(null);
  
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const editInputRef = useRef<HTMLTextAreaElement>(null);
  const processedMessageRef = useRef<string>('');
  const prevStreaming = useRef(isStreaming);
  const titleRefreshed = useRef(false);


  const loadChatList = useCallback(async () => {
    try {
      const data = await api.get('/chats', chatListResponseSchema);
      if (data?.items) {
        setChatList(data.items);
      }
      setChatListError(null);
    } catch {
      setChatListError('Failed to load chat history');
    }
  }, []);

  useEffect(() => {
    loadChatList();
  }, [loadChatList]);

  useEffect(() => {
    if (chatId) {
      loadChatList();
    }
  }, [chatId, loadChatList]);

  useEffect(() => {
    if (!titleRefreshed.current && messages.length >= 2 && chatId) {
      titleRefreshed.current = true;
      const title = messages[0].content.replace(/\n/g, ' ').slice(0, 100).trim() || 'New chat';
      setChatList(prev => prev.map(c => c.id === chatId ? { ...c, title } : c));
    }
  }, [messages, chatId]);

  useEffect(() => {
    if (prevStreaming.current && !isStreaming && messages.length > 0) {
      loadChatList();
    }
    prevStreaming.current = isStreaming;
  }, [isStreaming, messages.length, loadChatList]);

  useEffect(() => {
    if (initialMessage && initialMessage !== processedMessageRef.current) {
      processedMessageRef.current = initialMessage;
      startNewChat();
      sendMessage(initialMessage);
      onInitialMessageSent?.();
    } else if (!initialMessage) {
      processedMessageRef.current = '';
    }
  }, [initialMessage, startNewChat, sendMessage, onInitialMessageSent]);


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
  }, [input, autoResize]);

  const handleSend = () => {
    const trimmed = input.trim();
    if (!trimmed || connectionState !== 'connected' || isStreaming) return;
    resetScrollLock();
    sendMessage(trimmed);
    setInput('');
    inputRef.current?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  useEffect(() => {
    if (connectionState === 'connected' && !isStreaming) {
      inputRef.current?.focus();
    }
  }, [connectionState, isStreaming]);

  const toggleExpand = useCallback((id: string) => {
    setExpandedMessages(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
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

  const handleSelectChat = (id: string) => {
    onSelectChat(id);
  };

  const handleDeleteChat = async (id: string) => {
    const previous = chatList;
    setChatList(prev => prev.filter(c => c.id !== id));
    if (chatId === id) {
      onSelectChat('new');
    }
    try {
      await api.delete(`/chats/${id}`);
    } catch {
      setChatList(previous);
    }
  };

  const handleNewChat = () => {
    titleRefreshed.current = false;
    processedMessageRef.current = '';
    startNewChat();
    onSelectChat('new');
  };

  return (
    <div className="flex flex-1 min-h-0 h-full">
      <div className="flex-1 min-w-0 min-h-0 flex flex-col">
        <header className="shrink-0 pt-3 px-6 min-[900px]:px-10 min-h-[56px]">
          <div className="max-w-[640px] mx-auto w-full flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 -ms-3">
              {onBack && (
                <button
                  type="button"
                  onClick={onBack}
                  className="w-[44px] h-[44px] inline-flex items-center justify-center rounded-control text-ink hover:bg-panel transition-colors bg-transparent border-0 cursor-pointer"
                  aria-label="Back to journal"
                >
                  <ChevronLeft className="w-5 h-5" strokeWidth={1.75} />
                </button>
              )}
              <h1 className="text-[20px] font-semibold tracking-[-0.015em] text-ink m-0">Chat</h1>
            </div>
            <div className="flex items-center gap-1 -me-3">
              <button
                type="button"
                onClick={handleNewChat}
                className="min-h-[44px] px-3 inline-flex items-center gap-1.5 rounded-control text-[14px] text-muted-ink hover:text-ink hover:bg-panel transition-colors bg-transparent border-0 cursor-pointer"
                aria-label="New chat"
              >
                <Plus className="w-4 h-4" strokeWidth={1.75} />
                <span>New chat</span>
              </button>
              <button
                type="button"
                onClick={onToggleChatHistory}
                className="w-[44px] h-[44px] inline-flex items-center justify-center rounded-control text-ink hover:bg-panel transition-colors bg-transparent border-0 cursor-pointer"
                title="Chat History"
                aria-label="Chat History"
              >
                <List className="w-5 h-5" strokeWidth={1.75} />
              </button>
            </div>
          </div>
        </header>

        <div
          ref={scrollContainerRef}
          className="flex-1 min-h-0 overflow-y-auto scrollbar-theme px-6 min-[900px]:px-10"
        >
          <div className="max-w-[640px] w-full mx-auto min-h-full flex flex-col">
            {isLoadingHistory ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
                <WaitMark size={24} label="Loading chat history..." />
              </div>
            ) : (
              <>
                {chatContext && (
                  <div className="pt-4 pb-2 border-s-2 border-line ps-4 my-2">
                    <span className="block text-[12px] font-medium text-brand-text">
                      {chatContext.type === 'journal'
                        ? `About: ${chatContext.title}`
                        : 'Exploring a pattern'}
                    </span>
                  </div>
                )}

                {messages.length === 0 ? (
                  <div className="flex-1 flex flex-col items-center justify-center py-12 text-center">
                    <div className="mb-4">
                      <Mark size={28} />
                    </div>
                    <h2 className="text-[18px] font-medium text-ink mb-2 mt-0">Ask me anything</h2>
                    <p className="text-[14px] text-muted-ink max-w-sm leading-[1.6] m-0">
                      {"I've loaded your recent journal entries for context. Ask me about patterns, insights, or anything on your mind."}
                    </p>
                    {error && (
                      <div className="mt-4 flex items-center gap-2 text-danger text-sm">
                        <AlertCircle className="w-4 h-4" />
                        {error}
                      </div>
                    )}
                  </div>
                ) : (
                  <ChatMessageList
                    messages={messages}
                    isDark={isDark}
                    isStreaming={isStreaming}
                    isContextLoaded={isContextLoaded}
                    lastUserIdx={lastUserIdx}
                    editingId={editingId}
                    editContent={editContent}
                    copiedId={copiedId}
                    expandedMessages={expandedMessages}
                    editInputRef={editInputRef}
                    messagesEndRef={messagesEndRef}
                    setEditContent={setEditContent}
                    setEditingId={setEditingId}
                    sendEdit={sendEdit}
                    handleCopy={handleCopy}
                    toggleExpand={toggleExpand}
                    regenerate={regenerate}
                  />
                )}
              </>
            )}
          </div>
        </div>

        <div className="shrink-0 bg-paper px-6 min-[900px]:px-10 pt-2 pb-5">
          <div className="max-w-[640px] mx-auto w-full relative">
            {showScrollButton && (
              <div className="flex justify-center pb-2">
                <button
                  type="button"
                  onClick={scrollToBottom}
                  className="w-8 h-8 rounded-full btn-primary transition-all flex items-center justify-center cursor-pointer"
                  title="Scroll to bottom"
                >
                  <ChevronDown className="w-4 h-4" />
                </button>
              </div>
            )}

            {error && (
              <div className="mb-2 flex items-center gap-2 text-danger text-xs">
                <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
                <span className="flex-1">{error}</span>
              </div>
            )}

            <div className="flex gap-2 items-end bg-paper rounded-control border border-line px-2.5 py-1.5 focus-within:border-ink transition-colors">
              <textarea
                ref={inputRef}
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={
                  connectionState === 'connected' ? 'Type a message...'
                  : connectionState === 'failed' ? 'Connection lost'
                  : 'Disconnected'
                }
                disabled={connectionState !== 'connected'}
                className="flex-1 resize-none bg-transparent px-1.5 py-1 text-[15px] leading-[22px] outline-none disabled:opacity-50 scrollbar-theme text-ink placeholder:text-muted-ink"
              />
              {isStreaming ? (
                <button
                  type="button"
                  onClick={stopStreaming}
                  aria-label="Stop"
                  className="w-9 h-9 rounded-control flex items-center justify-center shrink-0 border border-line text-danger hover:bg-panel transition-colors cursor-pointer"
                >
                  <Square className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleSend}
                  disabled={!input.trim() || connectionState !== 'connected'}
                  aria-label="Send"
                  className={`w-9 h-9 rounded-control flex items-center justify-center transition-colors shrink-0 ${
                    input.trim() && connectionState === 'connected'
                      ? 'btn-primary cursor-pointer'
                      : 'bg-panel text-muted-ink'
                  } disabled:cursor-not-allowed`}
                >
                  <Send className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      <ChatHistorySidebar
        isOpen={chatHistoryOpen}
        chats={chatList}
        activeChatId={chatId}
        error={chatListError}
        onClose={onToggleChatHistory}
        onSelectChat={handleSelectChat}
        onDeleteChat={handleDeleteChat}
        onNewChat={handleNewChat}
      />
    </div>
  );
};
