import type { ChatMessage, ChatState } from '@/types/chat';

export const initialChatState: ChatState = {
  chatId: null,
  messages: [],
  connectionState: 'disconnected',
  isStreaming: false,
  error: null,
};

export type ChatAction =
  | { type: 'CONNECTED' }
  | { type: 'DISCONNECTED' }
  | { type: 'FAILED'; error: string }
  | { type: 'RESET' }
  | { type: 'CONTEXT_LOADED'; chatId: string | null }
  | { type: 'STREAM_TOKEN'; content: string }
  | { type: 'STREAM_DONE'; chatId?: string }
  | { type: 'STREAM_ERROR'; error: string }
  | { type: 'SET_MESSAGE_STATUS'; messageId: string; status: ChatMessage['status'] }
  | { type: 'APPEND_MESSAGE'; userMsg: ChatMessage; placeholder: ChatMessage; truncateTo?: number }
  | { type: 'START_ASSISTANT_PLACEHOLDER'; placeholder: ChatMessage }
  | { type: 'LOAD_MESSAGES'; messages: ChatMessage[] };

export function chatReducer(state: ChatState, action: ChatAction): ChatState {
  switch (action.type) {
    case 'CONNECTED':
      return { ...state, connectionState: 'connected', error: null };

    case 'DISCONNECTED':
      return { ...state, connectionState: 'disconnected', isStreaming: false };

    case 'FAILED':
      return { ...state, connectionState: 'failed', error: action.error };

    case 'RESET':
      return { ...initialChatState };

    case 'CONTEXT_LOADED':
      return { ...state, chatId: action.chatId, error: null };

    case 'STREAM_TOKEN':
      return {
        ...state,
        messages: state.messages.map(m =>
          m.id === 'streaming' && m.role === 'assistant'
            ? { ...m, content: m.content + action.content }
            : m
        ),
        isStreaming: true,
      };

    case 'STREAM_DONE':
      return {
        ...state,
        messages: state.messages.map(m =>
          m.id === 'streaming' && m.role === 'assistant'
            ? { ...m, id: crypto.randomUUID() }
            : m
        ),
        chatId: action.chatId ?? state.chatId,
        isStreaming: false,
      };

    case 'STREAM_ERROR':
      return { ...state, isStreaming: false, error: action.error };

    case 'SET_MESSAGE_STATUS':
      return {
        ...state,
        messages: state.messages.map(m =>
          m.id === action.messageId ? { ...m, status: action.status } : m
        ),
      };

    case 'APPEND_MESSAGE':
      return {
        ...state,
        messages: [
          ...(action.truncateTo !== undefined
            ? state.messages.slice(0, action.truncateTo)
            : state.messages
          ),
          action.userMsg,
          action.placeholder,
        ],
        isStreaming: true,
        error: null,
      };

    case 'START_ASSISTANT_PLACEHOLDER':
      return {
        ...state,
        messages: [...state.messages, action.placeholder],
        isStreaming: true,
        error: null,
      };

    case 'LOAD_MESSAGES':
      return { ...state, messages: action.messages };
  }
}
