export type MessageStatus = 'sending' | 'delivered' | 'failed' | 'queued';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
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

export interface ChatState {
  chatId: string | null;
  messages: ChatMessage[];
  connectionState: ConnectionState;
  isStreaming: boolean;
  error: string | null;
}
