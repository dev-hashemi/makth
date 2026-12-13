export type MessageStatus = 'sending' | 'delivered' | 'failed' | 'queued';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
  aborted?: boolean;
  status?: MessageStatus;
}

export interface ChatAnchor {
  linked_entry_id?: string | null;
  context_type?: 'journal' | 'echo' | 'discoveries' | 'standalone' | null;
  source_title?: string | null;
  source_quote?: string | null;
  source_date?: string | null;
}

export interface ChatSummary {
  id: string;
  title: string;
  message_count: number;
  linked_entry_id?: string | null;
  context_type?: string | null;
  source_title?: string | null;
  source_quote?: string | null;
  source_date?: string | null;
  created_at: string;
  updated_at: string;
}

export type ConnectionState = 'connected' | 'disconnected' | 'failed';

export type SSEServerEvent =
  | { type: 'context_loaded'; chat_id: string }
  | { type: 'token'; content: string }
  | { type: 'done'; chat_id?: string; is_first?: boolean }
  | { type: 'error'; content: string; retry_after_seconds?: number }
  | { type: 'ack'; message_id: string };

export interface ChatState {
  chatId: string | null;
  messages: ChatMessage[];
  connectionState: ConnectionState;
  isStreaming: boolean;
  isContextLoaded: boolean;
  error: string | null;
  resumed: boolean;
}

export type ChatContext =
  | {
      type: 'journal';
      entryId?: string | number;
      title: string;
      quote?: string;
      date?: string;
    }
  | {
      type: 'discoveries';
      insight: string;
      excerpts?: { entryId: string; quote: string; entryDate?: string | null }[];
    };
