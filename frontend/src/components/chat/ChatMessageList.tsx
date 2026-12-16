import React from 'react';
import { useTranslation } from 'react-i18next';
import { Pencil, ChevronDown, ChevronUp } from 'lucide-react';
import { WaitMark } from '@components/common';
import { MarkdownRenderer } from './MarkdownRenderer';
import { CopyButton } from './CopyButton';
import type { ChatMessage } from '@/types/chat';

interface ChatMessageListProps {
  messages: ChatMessage[];
  isDark: boolean;
  isStreaming: boolean;
  lastUserIdx: number;
  editingId: string | null;
  editContent: string;
  copiedId: string | null;
  expandedMessages: Set<string>;
  editInputRef: React.RefObject<HTMLTextAreaElement>;
  messagesEndRef: React.RefObject<HTMLDivElement>;
  setEditContent: (val: string) => void;
  setEditingId: (id: string | null) => void;
  sendEdit?: (content: string, lastUserIdx: number) => void;
  handleCopy: (id: string, content: string) => void;
  toggleExpand: (id: string) => void;
}

const COLLAPSE_THRESHOLD = 280;

export const ChatMessageList: React.FC<ChatMessageListProps> = ({
  messages,
  isDark,
  isStreaming,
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
}) => {
  const { t } = useTranslation();

  return (
    <div className="py-5 space-y-5">
      {messages.map((msg, idx) => {
        const isLastUserMsg = idx === lastUserIdx;
        const canSave = !!editContent.trim() && editContent.trim() !== msg.content.trim() && !isStreaming;
        const saveEdit = () => {
          if (!canSave || !sendEdit || !isLastUserMsg) return;
          sendEdit(editContent.trim(), idx);
          setEditingId(null);
          setEditContent('');
        };
        return (
          <div
            key={msg.id}
            className="group flex justify-start"
          >
            {msg.role === 'user' ? (
              <div className="flex flex-col items-start gap-1 w-full">
                {isLastUserMsg && editingId === msg.id ? (
                  <div className="rounded-control border border-line bg-panel p-3 w-full">
                    <textarea
                      aria-label={t('Edit last message')}
                      maxLength={10000}
                      ref={editInputRef}
                      value={editContent}
                      onChange={(e) => setEditContent(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                          e.preventDefault();
                          saveEdit();
                        }
                        if (e.key === 'Escape') {
                          setEditingId(null);
                          setEditContent('');
                        }
                      }}
                      className="w-full resize-none bg-transparent outline-none text-[15px] text-ink placeholder:text-muted-ink scrollbar-theme bidi-plaintext"
                      autoFocus
                    />
                    <div className="flex gap-2 justify-end mt-2">
                      <button
                        type="button"
                        onClick={() => { setEditingId(null); setEditContent(''); }}
                        className="text-xs text-muted-ink hover:text-ink transition-colors px-2 py-1"
                      >
                        {t('Cancel')}
                      </button>
                      <button
                        type="button"
                        disabled={!canSave}
                        onClick={saveEdit}
                        className="btn-primary text-xs px-3 py-1 rounded-control"
                      >
                        {t('Save and resend')}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="w-full">
                    <div
                      className={`chat-typography whitespace-pre-wrap text-ink ${!expandedMessages.has(msg.id) && msg.content.length > COLLAPSE_THRESHOLD ? 'max-h-36 overflow-hidden' : ''}`}
                      style={{ unicodeBidi: 'plaintext' }}
                    >
                      {msg.content}
                    </div>

                    {msg.content.length > COLLAPSE_THRESHOLD && (
                      <button
                        type="button"
                        onClick={() => toggleExpand(msg.id)}
                        className="flex items-center gap-1 text-xs text-muted-ink hover:text-ink transition-colors mt-1.5 bg-transparent border-0 p-0 cursor-pointer"
                      >
                        {expandedMessages.has(msg.id)
                          ? <><ChevronUp className="w-3.5 h-3.5" /> <span>{t('Show less')}</span></>
                          : <><ChevronDown className="w-3.5 h-3.5" /> <span>{t('Show more')}</span></>}
                      </button>
                    )}
                  </div>
                )}
                {msg.content && (
                  <div className="flex items-center gap-0.5">
                    {editingId !== msg.id && (
                      <CopyButton messageId={msg.id} content={msg.content} copiedId={copiedId} onCopy={handleCopy} />
                    )}
                    {sendEdit && isLastUserMsg && !editingId && !isStreaming && (
                      <button
                        type="button"
                        onClick={() => { setEditingId(msg.id); setEditContent(msg.content); }}
                        className="[@media(hover:hover)]:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity p-2.5 rounded-control hover:bg-panel text-muted-ink hover:text-ink"
                        title={t('Edit last message')}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="flex flex-col items-start gap-1 w-full ps-[40px]">
                <div className="min-w-0 w-full">
                  {msg.content ? (
                    <MarkdownRenderer content={msg.content} isDark={isDark} />
                  ) : isStreaming ? (
                    <WaitMark size={20} label={t('Thinking')} />
                  ) : null}
                </div>
                {msg.content && (
                  <div className="flex items-center gap-0.5">
                    <CopyButton messageId={msg.id} content={msg.content} copiedId={copiedId} onCopy={handleCopy} />
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
      <div ref={messagesEndRef} />
    </div>
  );
};
