import React from 'react';
import { render, renderHook, act, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ChatMessageList } from '../ChatMessageList';
import { AnchoredChatPanel } from '../AnchoredChatPanel';
import { PastConversationsView } from '../PastConversationsView';
import { useChatStream } from '@hooks/useChatStream';
import { api, fetchWithAuth } from '@utils/api';
import type { ChatAnchor, ChatMessage } from '@/types/chat';

vi.mock('@utils/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@utils/api')>();
  return {
    ...actual,
    fetchWithAuth: vi.fn(),
    api: {
      ...actual.api,
      get: vi.fn(),
      delete: vi.fn(),
    },
  };
});

describe('Chat v2 components and flows', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const baseProps = {
    isDark: false,
    lastUserIdx: 0,
    editingId: null,
    editContent: '',
    copiedId: null,
    expandedMessages: new Set<string>(),
    editInputRef: React.createRef<HTMLTextAreaElement>(),
    messagesEndRef: React.createRef<HTMLDivElement>(),
    setEditContent: vi.fn(),
    setEditingId: vi.fn(),
    sendEdit: vi.fn(),
    handleCopy: vi.fn(),
    toggleExpand: vi.fn(),
  };

  it('renders user messages in ink without .content-typography and indents assistant replies 40px without copy while thinking', () => {
    const messages: ChatMessage[] = [
      { id: 'u1', role: 'user', content: 'Hello there', timestamp: 1000 },
      { id: 'streaming', role: 'assistant', content: '', timestamp: 1001 },
    ];

    const { container, rerender } = render(
      <ChatMessageList {...baseProps} messages={messages} isStreaming={true} />,
    );

    expect(container.querySelector('.content-typography')).toBeNull();
    expect(screen.getByText('Hello there')).toHaveClass('chat-typography', 'text-ink');
    expect(screen.getByText('Thinking')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Copy message' })).toHaveLength(1);

    const completed: ChatMessage[] = [
      { id: 'u1', role: 'user', content: 'Hello there', timestamp: 1000 },
      { id: 'a1', role: 'assistant', content: 'Hi! How can I help?', timestamp: 1002 },
    ];
    rerender(<ChatMessageList {...baseProps} messages={completed} isStreaming={false} />);

    const assistantText = screen.getByText('Hi! How can I help?');
    expect(assistantText.closest('.ps-\\[40px\\]')).not.toBeNull();
    expect(screen.getAllByRole('button', { name: 'Copy message' })).toHaveLength(2);
  });

  it('renders anchored passage and closing keep-reflection prompt when user replies exist', async () => {
    const onClose = vi.fn();
    const onSaveTakeaway = vi.fn().mockResolvedValue(undefined);
    const messages: ChatMessage[] = [
      { id: 'a1', role: 'assistant', content: 'What kept you waiting?', timestamp: 1000 },
      { id: 'u1', role: 'user', content: 'I did not want to hear no.', timestamp: 1001 },
    ];

    render(
      <AnchoredChatPanel
        isDark={false}
        isOpen={true}
        anchor={{
          linked_entry_id: 'e1',
          context_type: 'journal',
          source_title: 'Not asking',
          source_quote: "I'd rather wait than hear no.",
          source_date: 'Wednesday, October 14',
        }}
        messages={messages}
        isStreaming={false}
        connectionState="connected"
        error={null}
        onClose={onClose}
        onSendMessage={vi.fn()}
        onStopStreaming={vi.fn()}
        onSaveTakeaway={onSaveTakeaway}
      />,
    );

    expect(screen.getByText('About this passage')).toBeInTheDocument();
    expect(screen.getByText('You wrote, Wednesday, October 14')).toBeInTheDocument();
    expect(screen.getByText("I'd rather wait than hear no.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Close conversation' }));

    const keepInput = await screen.findByLabelText('Anything you want to keep?');
    fireEvent.change(keepInput, { target: { value: 'Asking is scarier than guessing.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save as an entry' }));

    await waitFor(() => {
      expect(onSaveTakeaway).toHaveBeenCalledWith('Asking is scarier than guessing.');
    });
    expect(onClose).toHaveBeenCalled();
  });

  it('renders Past conversations list with linked and standalone labels and supports filtering', async () => {
    const firstPage = {
      items: [
        {
          id: 'c1',
          title: 'Why did I wait?',
          message_count: 3,
          linked_entry_id: 'e1',
          context_type: 'journal',
          source_title: 'Not asking',
          source_date: 'October 14',
          created_at: '2026-10-14T10:00:00Z',
          updated_at: '2026-10-14T10:05:00Z',
        },
        {
          id: 'c2',
          title: 'Earlier chat',
          message_count: 2,
          linked_entry_id: null,
          context_type: null,
          source_title: null,
          source_date: null,
          created_at: '2026-09-01T10:00:00Z',
          updated_at: '2026-09-01T10:05:00Z',
        },
      ],
      total: 2,
      page: 1,
      page_size: 50,
      total_pages: 1,
    };
    vi.mocked(api.get).mockResolvedValueOnce(firstPage)
      .mockResolvedValueOnce({ ...firstPage, items: firstPage.items.slice(0, 1), total: 1 });

    const onSelectChat = vi.fn();

    render(
      <PastConversationsView
        isDark={false}
        isActive={true}
        selectedChatId={null}
        onSelectChat={onSelectChat}
        onBack={vi.fn()}
      />,
    );

    expect(await screen.findByRole('heading', { name: 'Past conversations', level: 1 })).toBeInTheDocument();
    expect(await screen.findByText('Why did I wait?')).toBeInTheDocument();
    expect(screen.getByText(/About "Not asking" · October 14/i)).toBeInTheDocument();
    expect(screen.getByText(/Not linked to an entry/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Search past conversations'), { target: { value: 'wait' } });
    expect(screen.getByText('Why did I wait?')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Earlier chat')).not.toBeInTheDocument());
    expect(api.get).toHaveBeenLastCalledWith('/chats?page=1&q=wait', expect.anything());

    fireEvent.click(screen.getByText('Why did I wait?'));
    expect(onSelectChat).toHaveBeenCalledWith('c1');
  });

  it('shows quiet prompt and optional Offer a reflection trigger when anchored thread is empty', () => {
    const onRequestOpening = vi.fn();

    render(
      <AnchoredChatPanel
        isDark={false}
        isOpen={true}
        anchor={{
          linked_entry_id: 'e1',
          context_type: 'journal',
          source_title: 'Not asking',
          source_quote: "I'd rather wait than hear no.",
          source_date: 'Wednesday, October 14',
        }}
        messages={[]}
        isStreaming={false}
        connectionState="connected"
        error={null}
        onClose={vi.fn()}
        onRequestOpening={onRequestOpening}
        onSendMessage={vi.fn()}
        onStopStreaming={vi.fn()}
      />,
    );

    expect(screen.getByText('Write a note or question about this passage.')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Type a message...')).toHaveFocus();

    fireEvent.click(screen.getByRole('button', { name: 'Offer a reflection' }));
    expect(onRequestOpening).toHaveBeenCalledTimes(1);
  });

  it('keeps openAnchoredChat quiet until user sends a message or requests an opening reflection', async () => {
    const makeSseResponse = () => {
      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(encoder.encode('event: context_loaded\ndata: {"chat_id":"c-new"}\n\n'));
          controller.enqueue(encoder.encode('event: token\ndata: {"content":"Okay"}\n\n'));
          controller.enqueue(encoder.encode('event: done\ndata: {"chat_id":"c-new"}\n\n'));
          controller.close();
        },
      });
      return new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
    };

    vi.mocked(fetchWithAuth).mockImplementation(async () => makeSseResponse());

    const anchor: ChatAnchor = {
      linked_entry_id: 'e1',
      context_type: 'journal',
      source_title: 'Not asking',
      source_quote: "I'd rather wait than hear no.",
      source_date: 'Wednesday, October 14',
    };

    const { result } = renderHook(() => useChatStream());

    act(() => {
      result.current.openAnchoredChat(anchor);
    });

    expect(fetchWithAuth).not.toHaveBeenCalled();
    expect(result.current.anchor).toEqual(anchor);
    expect(result.current.messages).toEqual([]);

    await act(async () => {
      result.current.sendMessage('Why did I wait?');
    });

    await waitFor(() => expect(result.current.isStreaming).toBe(false));
    expect(fetchWithAuth).toHaveBeenCalledTimes(1);
    const firstPayload = JSON.parse(String(vi.mocked(fetchWithAuth).mock.calls[0][1]?.body));
    expect(firstPayload.content).toBe('Why did I wait?');
    expect(firstPayload.open_anchored).toBeUndefined();
    expect(firstPayload.linked_entry_id).toBe('e1');
    expect(firstPayload.expected_message_count).toBe(0);

    act(() => {
      result.current.openAnchoredChat(anchor);
    });
    expect(fetchWithAuth).toHaveBeenCalledTimes(1);

    await act(async () => {
      result.current.requestOpening();
    });

    await waitFor(() => expect(result.current.isStreaming).toBe(false));
    expect(fetchWithAuth).toHaveBeenCalledTimes(2);
    const secondPayload = JSON.parse(String(vi.mocked(fetchWithAuth).mock.calls[1][1]?.body));
    expect(secondPayload.open_anchored).toBe(true);
    expect(secondPayload.content).toBeUndefined();
    expect(secondPayload.linked_entry_id).toBe('e1');
  });
});
