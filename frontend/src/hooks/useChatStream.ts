import { useReducer, useRef, useCallback, useEffect, useState } from 'react';
import type { ChatAnchor, ChatMessage, ConnectionState, MessageStatus } from '@/types/chat';
import { api, ApiError, fetchWithAuth } from '@utils/api';
import { chatResponseSchema } from '@/types/schemas';
import { chatReducer, initialChatState } from './chatReducer';
import { buildUserMessage, buildPlaceholder } from './chatHelpers';
import { getAuthSession } from '@utils/authSession';

interface UseChatStreamReturn {
  chatId: string | null;
  anchor: ChatAnchor | null;
  messages: ChatMessage[];
  connectionState: ConnectionState;
  isStreaming: boolean;
  isContextLoaded: boolean;
  error: string | null;
  resumed: boolean;
  sendMessage: (content: string) => void;
  openAnchoredChat: (anchor: ChatAnchor) => void;
  setAnchor: (anchor: ChatAnchor | null) => void;
  sendEdit: (content: string, messageIndex: number) => void;
  stopStreaming: () => void;
  regenerate: () => void;
  disconnect: () => void;
  startNewChat: () => void;
  loadChat: (chatId: string) => Promise<void>;
}

export function useChatStream(): UseChatStreamReturn {
  const [state, dispatch] = useReducer(chatReducer, {
    ...initialChatState,
    connectionState: 'connected',
    isContextLoaded: true, // SSE needs no connection handshake; ready immediately
  });
  const [anchor, setAnchorState] = useState<ChatAnchor | null>(null);
  const anchorRef = useRef<ChatAnchor | null>(null);

  const setAnchor = useCallback((next: ChatAnchor | null) => {
    anchorRef.current = next;
    setAnchorState(next);
  }, []);

  const chatIdRef = useRef<string | null>(state.chatId);
  chatIdRef.current = state.chatId;

  const messagesRef = useRef(state.messages);
  messagesRef.current = state.messages;

  const loadGenRef = useRef(0);
  const abortControllerRef = useRef<AbortController | null>(null);

  const stopStreaming = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    dispatch({ type: 'STOP_STREAMING' });
  }, []);

  const executeStream = useCallback(
    async (
      content: string | undefined,
      targetChatId: string | null,
      messageId?: string,
      editMessageIndex?: number,
      openAnchored?: boolean,
      anchorOverride?: ChatAnchor | null,
    ) => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }

      const controller = new AbortController();
      abortControllerRef.current = controller;
      const activeAnchor = anchorOverride !== undefined ? anchorOverride : anchorRef.current;

      try {
        const payload: Record<string, unknown> = {
          chat_id: targetChatId,
          message_id: messageId,
          edit_message_index: editMessageIndex,
        };
        if (content !== undefined) {
          payload.content = content;
        }
        if (openAnchored) {
          payload.open_anchored = true;
        }
        if (activeAnchor && (!targetChatId || openAnchored)) {
          if (activeAnchor.linked_entry_id) payload.linked_entry_id = activeAnchor.linked_entry_id;
          if (activeAnchor.context_type) payload.context_type = activeAnchor.context_type;
          if (activeAnchor.source_title) payload.source_title = activeAnchor.source_title;
          if (activeAnchor.source_quote) payload.source_quote = activeAnchor.source_quote;
          if (activeAnchor.source_date) payload.source_date = activeAnchor.source_date;
        }

        const response = await fetchWithAuth('/chat/stream', {
          method: 'POST',
          body: JSON.stringify(payload),
          signal: controller.signal,
        });

        if (!response.body) {
          dispatch({ type: 'STREAM_ERROR', error: 'No response body received' });
          return;
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder('utf-8');
        let buffer = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const parts = buffer.split('\n\n');
          buffer = parts.pop() || '';

          for (const block of parts) {
            if (!block.trim()) continue;
            let eventName = 'message';
            let eventData: unknown = null;

            for (const line of block.split('\n')) {
              const trimmed = line.trim();
              if (trimmed.startsWith('event:')) {
                eventName = trimmed.slice(6).trim();
              } else if (trimmed.startsWith('data:')) {
                const rawData = trimmed.slice(5).trim();
                try {
                  eventData = JSON.parse(rawData);
                } catch {
                  eventData = rawData;
                }
              }
            }

            if (eventData !== null) {
              const data = eventData as Record<string, unknown>;
              switch (eventName) {
                case 'context_loaded':
                  if (typeof data.chat_id === 'string') {
                    chatIdRef.current = data.chat_id;
                    dispatch({ type: 'CONTEXT_LOADED', chatId: data.chat_id });
                  }
                  break;
                case 'ack':
                  if (typeof data.message_id === 'string') {
                    dispatch({
                      type: 'SET_MESSAGE_STATUS',
                      messageId: data.message_id,
                      status: 'delivered',
                    });
                  }
                  break;
                case 'token':
                  if (typeof data.content === 'string') {
                    dispatch({ type: 'STREAM_TOKEN', content: data.content });
                  }
                  break;
                case 'done':
                  dispatch({
                    type: 'STREAM_DONE',
                    chatId: (data.chat_id as string) || chatIdRef.current || undefined,
                  });
                  break;
                case 'error':
                  dispatch({
                    type: 'STREAM_ERROR',
                    error: (data.content as string) || 'An error occurred',
                  });
                  break;
              }
            }
          }
        }
      } catch (err: unknown) {
        if (err instanceof Error && err.name === 'AbortError') {
          dispatch({ type: 'STOP_STREAMING' });
        } else if (err instanceof ApiError) {
          dispatch({ type: 'STREAM_ERROR', error: err.message });
        } else {
          dispatch({
            type: 'STREAM_ERROR',
            error: 'Network error during stream response',
          });
        }
      } finally {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
      }
    },
    [],
  );

  const sendMessage = useCallback(
    (content: string) => {
      const msgId = crypto.randomUUID();
      const status: MessageStatus = 'sending';

      dispatch({
        type: 'APPEND_MESSAGE',
        userMsg: buildUserMessage(msgId, content, status),
        placeholder: buildPlaceholder(),
      });

      executeStream(content, chatIdRef.current, msgId);
    },
    [executeStream],
  );

  const sendEdit = useCallback(
    (content: string, messageIndex: number) => {
      const msgId = crypto.randomUUID();
      const status: MessageStatus = 'sending';

      dispatch({
        type: 'APPEND_MESSAGE',
        userMsg: buildUserMessage(msgId, content, status),
        placeholder: buildPlaceholder(),
        truncateTo: messageIndex,
      });

      executeStream(content, chatIdRef.current, msgId, messageIndex);
    },
    [executeStream],
  );

  const regenerate = useCallback(() => {
    const msgs = messagesRef.current;
    let idx = -1;
    for (let i = msgs.length - 1; i >= 0; i--) {
      if (msgs[i].role === 'user') {
        idx = i;
        break;
      }
    }
    if (idx < 0) return;
    sendEdit(msgs[idx].content, idx);
  }, [sendEdit]);

  const openAnchoredChat = useCallback(
    (nextAnchor: ChatAnchor) => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
        abortControllerRef.current = null;
      }
      dispatch({ type: 'RESET' });
      dispatch({ type: 'CONNECTED' });
      chatIdRef.current = null;
      setAnchor(nextAnchor);
      dispatch({
        type: 'START_ASSISTANT_PLACEHOLDER',
        placeholder: buildPlaceholder(),
      });
      executeStream(undefined, null, undefined, undefined, true, nextAnchor);
    },
    [executeStream, setAnchor],
  );

  const disconnect = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    dispatch({ type: 'RESET' });
    dispatch({ type: 'CONNECTED' });
    chatIdRef.current = null;
    setAnchor(null);
  }, [setAnchor]);

  const startNewChat = useCallback(() => {
    disconnect();
  }, [disconnect]);

  const loadChat = useCallback(
    async (targetChatId: string) => {
      const gen = ++loadGenRef.current;
      const genSnapshot = getAuthSession().generation;
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
        abortControllerRef.current = null;
      }
      dispatch({ type: 'DISCONNECTED' });
      dispatch({ type: 'LOAD_MESSAGES', messages: [] });

      try {
        const chat = await api.get(`/chats/${targetChatId}`, chatResponseSchema);
        if (loadGenRef.current !== gen || genSnapshot !== getAuthSession().generation) return;
        if (chat?.messages) {
          const loadedMessages: ChatMessage[] = chat.messages.map(
            (m: { role: string; content: string; created_at: string }) => ({
              id: crypto.randomUUID(),
              role: m.role as 'user' | 'assistant',
              content: m.content,
              timestamp: new Date(m.created_at).getTime(),
            }),
          );
          dispatch({ type: 'LOAD_MESSAGES', messages: loadedMessages });
          dispatch({ type: 'CONTEXT_LOADED', chatId: targetChatId });
          dispatch({ type: 'CONNECTED' });
          chatIdRef.current = targetChatId;
          if (
            chat.linked_entry_id ||
            chat.source_title ||
            chat.source_quote ||
            chat.source_date ||
            chat.context_type
          ) {
            setAnchor({
              linked_entry_id: chat.linked_entry_id ?? null,
              context_type:
                chat.context_type === 'journal' ||
                chat.context_type === 'echo' ||
                chat.context_type === 'discoveries' ||
                chat.context_type === 'standalone'
                  ? chat.context_type
                  : null,
              source_title: chat.source_title ?? null,
              source_quote: chat.source_quote ?? null,
              source_date: chat.source_date ?? null,
            });
          } else {
            setAnchor(null);
          }
        }
      } catch {
        if (loadGenRef.current !== gen || genSnapshot !== getAuthSession().generation) return;
        dispatch({ type: 'FAILED', error: 'Failed to load chat' });
      }
    },
    [setAnchor],
  );

  useEffect(() => {
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, []);

  return {
    chatId: state.chatId,
    anchor,
    messages: state.messages,
    connectionState: state.connectionState,
    isStreaming: state.isStreaming,
    isContextLoaded: state.isContextLoaded,
    error: state.error,
    resumed: state.resumed,
    sendMessage,
    openAnchoredChat,
    setAnchor,
    sendEdit,
    stopStreaming,
    regenerate,
    disconnect,
    startNewChat,
    loadChat,
  };
}
