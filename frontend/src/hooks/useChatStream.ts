import { useReducer, useRef, useCallback, useEffect, useState } from 'react';
import type { ChatAnchor, ChatMessage, ConnectionState } from '@/types/chat';
import { api, ApiError, fetchWithAuth } from '@utils/api';
import { chatResponseSchema } from '@/types/schemas';
import { chatReducer, initialChatState } from './chatReducer';
import { buildUserMessage, buildPlaceholder } from './chatHelpers';
import { getAuthSession } from '@utils/authSession';

interface Turn {
  before: ChatMessage[];
  messageId?: string;
  savedUser?: ChatMessage;
  content?: string;
  editIndex?: number;
  opening?: ChatAnchor;
}

function persistedMessages(turn: Turn) {
  return turn.savedUser ? [...turn.before, turn.savedUser] : turn.before;
}

interface UseChatStreamReturn {
  chatId: string | null;
  anchor: ChatAnchor | null;
  messages: ChatMessage[];
  connectionState: ConnectionState;
  isStreaming: boolean;
  error: string | null;
  sendMessage: (content: string) => void;
  openAnchoredChat: (anchor: ChatAnchor) => void;
  requestOpening: () => void;
  sendEdit: (content: string, messageIndex: number) => void;
  stopStreaming: () => void;
  retry?: () => void;
  failedContent?: string;
  disconnect: () => void;
  loadChat: (chatId: string) => Promise<void>;
}

export function useChatStream(): UseChatStreamReturn {
  const [state, dispatch] = useReducer(chatReducer, {
    ...initialChatState,
    connectionState: 'connected',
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

  const pending = useRef<Turn | null>(null);
  const [failed, setFailed] = useState<(Turn & { stale?: boolean }) | null>(null);

  const stopStreaming = useCallback(() => {
    const turn = pending.current;
    if (!turn) return;
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    pending.current = null;
    dispatch({ type: 'LOAD_MESSAGES', messages: persistedMessages(turn) });
    setFailed(turn);
    dispatch({ type: 'STREAM_ERROR', error: 'Reply stopped.' });
  }, []);

  const executeStream = useCallback(
    async (turn: Turn) => {
      if (abortControllerRef.current) return;
      pending.current = turn;
      setFailed(null);
      const { content, editIndex, opening, before } = turn;
      const targetChatId = chatIdRef.current;
      const messageId = turn.messageId ?? crypto.randomUUID();
      turn.messageId = messageId;
      if (content !== undefined) {
        dispatch({
          type: 'APPEND_MESSAGE',
          userMsg: buildUserMessage(messageId, content, 'sending'),
          placeholder: buildPlaceholder(),
          truncateTo: editIndex ?? before.length,
        });
      } else {
        dispatch({ type: 'START_ASSISTANT_PLACEHOLDER', placeholder: buildPlaceholder() });
      }
      const controller = new AbortController();
      abortControllerRef.current = controller;
      const activeAnchor = opening ?? anchorRef.current;
      const fail = (error: string, stale = false) => {
        if (controller.signal.aborted) return;
        dispatch({ type: 'LOAD_MESSAGES', messages: persistedMessages(turn) });
        dispatch({ type: 'STREAM_ERROR', error });
        setFailed({ ...turn, stale });
      };

      try {
        const payload: Record<string, unknown> = {
          chat_id: targetChatId,
          message_id: messageId,
          edit_message_index: editIndex,
          expected_message_count: before.length,
          original_content: editIndex === undefined ? undefined : before[editIndex].content,
        };
        if (content !== undefined) {
          payload.content = content;
        }
        if (opening) {
          payload.open_anchored = true;
        }
        if (activeAnchor && (!targetChatId || opening)) {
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
          fail('No response body received');
          return;
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder('utf-8');
        let buffer = '';

        while (true) {
          const { done, value } = await reader.read();
          if (controller.signal.aborted) return;
          if (done) return fail('The reply was interrupted.');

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
                  if (data.message_id === messageId) {
                    if (data.saved === true && content !== undefined && editIndex === undefined) {
                      turn.savedUser = buildUserMessage(messageId, content, 'delivered');
                    }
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
                  return;
                case 'error':
                  return fail((data.content as string) || 'An error occurred', data.stale === true);
              }
            }
          }
        }
      } catch (err: unknown) {
        fail(err instanceof ApiError ? err.message : 'Network error during stream response');
      } finally {
        if (abortControllerRef.current === controller) {
          pending.current = null;
          abortControllerRef.current = null;
        }
      }
    },
    [],
  );

  const sendMessage = useCallback((content: string) => {
    void executeStream({ before: messagesRef.current, content });
  }, [executeStream]);

  const sendEdit = useCallback((content: string, editIndex: number) => {
    const before = messagesRef.current;
    if (!chatIdRef.current || !content.trim() || before[editIndex]?.role !== 'user'
      || before.slice(editIndex + 1).some(m => m.role === 'user')
      || before[editIndex].content.trim() === content.trim()) return;
    void executeStream({ before, content: content.trim(), editIndex });
  }, [executeStream]);

  const openAnchoredChat = useCallback(
    (nextAnchor: ChatAnchor) => {
      pending.current = null;
      setFailed(null);
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
        abortControllerRef.current = null;
      }
      dispatch({ type: 'RESET' });
      dispatch({ type: 'CONNECTED' });
      chatIdRef.current = null;
      loadGenRef.current++;
      setAnchor(nextAnchor);
    },
    [setAnchor],
  );

  const requestOpening = useCallback(() => {
    const currentAnchor = anchorRef.current;
    if (!currentAnchor || chatIdRef.current || messagesRef.current.length > 0) return;
    void executeStream({ before: [], opening: currentAnchor });
  }, [executeStream]);

  const disconnect = useCallback(() => {
    loadGenRef.current++;
    pending.current = null;
    setFailed(null);
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    dispatch({ type: 'RESET' });
    dispatch({ type: 'CONNECTED' });
    chatIdRef.current = null;
    setAnchor(null);
  }, [setAnchor]);

  const loadChat = useCallback(
    async (targetChatId: string) => {
      pending.current = null;
      setFailed(null);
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
    error: state.error,
    sendMessage,
    openAnchoredChat,
    requestOpening,
    sendEdit,
    stopStreaming,
    retry: failed && !failed.stale ? () => void executeStream(failed) : undefined,
    failedContent: failed?.savedUser ? undefined : failed?.content,
    disconnect,
    loadChat,
  };
}
