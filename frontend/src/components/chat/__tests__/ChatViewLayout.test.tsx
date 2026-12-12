import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { ChatMessageList } from '../ChatMessageList';
import { ChatHistorySidebar } from '../ChatHistorySidebar';
import type { ChatMessage } from '@/types/chat';

describe('Chat UI layout and consistency', () => {
  const baseProps = {
    isDark: false,
    isContextLoaded: false,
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
    regenerate: vi.fn(),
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
    // Only the user message has a copy button while the assistant reply is still empty/thinking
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

  it('exposes close chat history control for narrow viewports and renders sidebar errors cleanly', () => {
    const onClose = vi.fn();
    render(
      <ChatHistorySidebar
        isOpen={true}
        chats={[]}
        activeChatId={null}
        error="Failed to load chats"
        onClose={onClose}
        onSelectChat={vi.fn()}
        onDeleteChat={vi.fn()}
        onNewChat={vi.fn()}
      />,
    );

    expect(screen.getByRole('alert')).toHaveTextContent('Failed to load chats');
    fireEvent.click(screen.getByRole('button', { name: 'Close chat history' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
