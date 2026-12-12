import React from 'react';
import { Pencil, ChevronDown, ChevronUp, RotateCw } from 'lucide-react';
import { features } from '@/config/features';
import { WaitMark } from '@components/common';
import { MarkdownRenderer } from './MarkdownRenderer';
import { CopyButton } from './CopyButton';
import type { ChatMessage } from '@/types/chat';

interface ChatMessageListProps {
  messages: ChatMessage[];
  isDark: boolean;
  isStreaming: boolean;
  isContextLoaded: boolean;
  lastUserIdx: number;
  editingId: string | null;
  editContent: string;
  copiedId: string | null;
  expandedMessages: Set<string>;
  editInputRef: React.RefObject<HTMLTextAreaElement>;
  messagesEndRef: React.RefObject<HTMLDivElement>;
  setEditContent: (val: string) => void;
  setEditingId: (id: string | null) => void;
  sendEdit: (content: string, lastUserIdx: number) => void;
  handleCopy: (id: string, content: string) => void;
  toggleExpand: (id: string) => void;
  regenerate: () => void;
}

const COLLAPSE_THRESHOLD = 280;

export const ChatMessageList: React.FC<ChatMessageListProps> = ({
  messages,
  isDark,
  isStreaming,
  isContextLoaded,
  lastUserIdx,
  editingId,
  editContent,
  copiedId,
  expandedMessages,
  editInputRef,
  messagesEndRef,
  setEditContent,
  setEditingId,
  sendEdit,
  handleCopy,
  toggleExpand,
  regenerate,
}) => {
  return (
    <div className="py-6 space-y-6 pb-32 min-h-[calc(100dvh-10rem)]">
      {isContextLoaded && messages.length > 1 && (
        <div className="flex justify-start">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs border border-line text-muted-ink">
            <span className="w-1.5 h-1.5 rounded-full bg-brand" />
            Journals loaded
          </span>
        </div>
      )}
      {messages.map((msg, idx) => {
        const isLastUserMsg = idx === lastUserIdx;
        const isLastAssistant = idx === messages.length - 1 && msg.role === 'assistant' && lastUserIdx !== -1;
        return (
          <div
            key={msg.id}
            className="group flex justify-start"
          >
            {msg.role === 'user' ? (
              <div className="flex flex-col items-start gap-1 w-full">
                {features.chatEditRegenerate && editingId === msg.id ? (
                  <div className="rounded-control border border-line bg-panel p-3 w-full">
                    <textarea
                      ref={editInputRef}
                      value={editContent}
                      onChange={(e) => setEditContent(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          sendEdit(editContent, lastUserIdx);
                          setEditingId(null);
                          setEditContent('');
                        }
                        if (e.key === 'Escape') {
                          setEditingId(null);
                          setEditContent('');
                        }
                      }}
                      className="w-full resize-none bg-transparent outline-none text-ink placeholder:text-muted-ink scrollbar-theme"
                      autoFocus
                    />
                    <div className="flex gap-2 justify-end mt-2">
                      <button
                        type="button"
                        onClick={() => { setEditingId(null); setEditContent(''); }}
                        className="text-xs text-muted-ink hover:text-ink transition-colors px-2 py-1"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          sendEdit(editContent, lastUserIdx);
                          setEditingId(null);
                          setEditContent('');
                        }}
                        className="btn-primary text-xs px-3 py-1 rounded-control"
                      >
                        Save
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="w-full">
                    <div
                      className={`content-typography chat-typography whitespace-pre-wrap text-ink leading-[1.6] ${msg.content === '' ? 'animate-pulse' : ''} ${!expandedMessages.has(msg.id) && msg.content.length > COLLAPSE_THRESHOLD ? 'max-h-32 overflow-hidden' : ''}`}
                      style={{ unicodeBidi: 'plaintext' }}
                    >
                      {msg.content || '▊'}
                    </div>

                    {msg.content.length > COLLAPSE_THRESHOLD && (
                      <button
                        type="button"
                        onClick={() => toggleExpand(msg.id)}
                        className="flex items-center gap-1 text-xs text-muted-ink hover:text-ink transition-colors mt-1"
                      >
                        {expandedMessages.has(msg.id) ? <><ChevronUp className="w-3.5 h-3.5" /> Show less</> : <><ChevronDown className="w-3.5 h-3.5" /> Show more</>}
                      </button>
                    )}
                  </div>
                )}
                <div className="flex items-center gap-0.5">
                  {editingId !== msg.id && (
                    <CopyButton messageId={msg.id} content={msg.content} copiedId={copiedId} onCopy={handleCopy} />
                  )}
                  {features.chatEditRegenerate && isLastUserMsg && !editingId && !isStreaming && (
                    <button
                      type="button"
                      onClick={() => { setEditingId(msg.id); setEditContent(msg.content); }}
                      className="md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100 transition-opacity p-1.5 rounded-control hover:bg-panel text-muted-ink hover:text-ink"
                      title="Edit"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-start gap-1 w-full ps-[40px]">
                <div className="min-w-0 w-full">
                  {msg.content ? (
                    <MarkdownRenderer content={msg.content} isDark={isDark} />
                  ) : isStreaming ? (
                    <WaitMark size={20} label="Thinking" />
                  ) : (
                    <WaitMark size={20} label="Thinking" />
                  )}
                </div>
                <div className="flex items-center gap-0.5">
                  <CopyButton messageId={msg.id} content={msg.content} copiedId={copiedId} onCopy={handleCopy} />
                  {features.chatEditRegenerate && isLastAssistant && !isStreaming && (
                    <button
                      type="button"
                      onClick={regenerate}
                      className="md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100 transition-opacity p-1.5 rounded-control hover:bg-panel text-muted-ink hover:text-ink"
                      title="Regenerate"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        );
      })}
      <div ref={messagesEndRef} />
    </div>
  );
};
