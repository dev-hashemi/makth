import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { EditorContent } from '@tiptap/react';
import { useOptionalTheme } from '@/contexts/ThemeContext';
import { formatCompactDate, formatDate, formatNumber, type AppCalendar, type AppLanguage } from '@utils/localeFormat';
import { useJournalEditor } from '@hooks/useJournalEditor';
import { api } from '@utils/api';
import {
  JournalEntry,
  JOURNAL_TITLE_MAX_LENGTH,
  ChatSummary,
  ChatAnchor,
  chatListResponseSchema,
} from '@/types';
import { useShell } from '@/contexts/ShellContext';
import { WaitMark } from '@components/common';
import { AnchoredChatPanel } from '@components/chat';
import { ConfirmModal } from './ConfirmModal';
import { EditorBubbleMenu } from './EditorBubbleMenu';
import { useJournalAutosave } from '@hooks/useJournalAutosave';
import { useChatStream } from '@hooks/useChatStream';
import { JournalHeader } from './JournalHeader';
import { JournalMetaBar } from './JournalMetaBar';
import { JournalAutoTagDropdown } from './JournalAutoTagDropdown';
import { Trash2 } from 'lucide-react';

const QUIET_HINT_STORAGE_KEY = 'makth.quietWritingHintSeen';

function hasSeenQuietHint(): boolean {
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem(QUIET_HINT_STORAGE_KEY) === '1';
  } catch {
    return true;
  }
}

function markQuietHintSeen(): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(QUIET_HINT_STORAGE_KEY, '1');
    }
  } catch {
    // Ignore storage errors (private browsing, quota exceeded)
  }
}

function isCoarsePointer(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches
  );
}

interface JournalPageProps {
  echo?: React.ReactNode;
  onEvaluate?: (id: string, json: unknown) => Promise<void>;
  entry: JournalEntry;
  isDark?: boolean;
  isNew?: boolean;
  initialChatId?: string | null;
  allAppTags?: string[];
  onUpdate?: (updates: Partial<JournalEntry>) => void;
  onUpdateById?: (id: string | number, updates: Partial<JournalEntry>) => Promise<void>;
  onCreate?: (title: string, content: string, tags: string[], created_at?: string, content_json?: JournalEntry['content_json'], client_id?: string) => Promise<number | string>;
  onDraftCreated?: (draftId: string) => void;
  onRemoveEntry?: (id: string | number) => Promise<void>;
  onDelete: () => void;
  onSaveTakeawayEntry?: (text: string, sourceTitle: string) => Promise<void>;
  onBack: () => void;
}

export const JournalPage: React.FC<JournalPageProps> = ({
  echo, onEvaluate,
  entry,
  isDark: isDarkProp,
  isNew = false,
  initialChatId = null,
  allAppTags = [],
  onUpdate,
  onUpdateById,
  onCreate,
  onDraftCreated,
  onRemoveEntry,
  onDelete,
  onSaveTakeawayEntry,
  onBack,
}) => {
  const { t, i18n } = useTranslation();
  const theme = useOptionalTheme();
  const language: AppLanguage = theme?.language ?? (i18n.language === 'fa' ? 'fa' : 'en');
  const calendar: AppCalendar = theme?.calendar ?? 'persian';
  const [emptyDecision, setEmptyDecision] = useState<((remove: boolean) => void) | null>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  const [edits, markEdited] = React.useReducer(n => n + 1, 0);
  const [entryDate, setEntryDate] = useState(() => {
    if (entry.created_at) {
      const d = new Date(entry.created_at);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      const hours = String(d.getHours()).padStart(2, '0');
      const mins = String(d.getMinutes()).padStart(2, '0');
      return `${y}-${m}-${day}T${hours}:${mins}`;
    }
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const day = now.getDate();
    const hours = String(now.getHours()).padStart(2, '0');
    const mins = String(now.getMinutes()).padStart(2, '0');
    return `${y}-${m}-${String(day).padStart(2, '0')}T${hours}:${mins}`;
  });

  const originalDate = useRef(entryDate);
  const originalTimestamp = useRef(entry.created_at);
  const changeDate = (value: string) => {
    markEdited();
    setEntryDate(value);
  };
  const formattedDate = useMemo(
    () => formatDate(entryDate, language, calendar, 'full'),
    [entryDate, language, calendar],
  );

  const { setIsWriting, registerBeforeLeave } = useShell();
  const [writingActive, setWritingActive] = useState(isNew);
  const [showQuietHint, setShowQuietHint] = useState(() => !hasSeenQuietHint());
  const titleInputRef = useRef<HTMLInputElement>(null);

  const [panelOpen, setPanelOpen] = useState(false);
  const [linkedChats, setLinkedChats] = useState<ChatSummary[]>([]);
  const [chatToDeleteId, setChatToDeleteId] = useState<string | null>(null);
  const lastOpenedAnchorRef = useRef<ChatAnchor | null>(null);
  const initialChatLoadedRef = useRef<string | null>(null);

  const {
    chatId: panelChatId,
    anchor: panelAnchor,
    messages: panelMessages,
    connectionState: panelConnectionState,
    isStreaming: panelIsStreaming,
    error: panelError,
    sendMessage: sendPanelMessage,
    sendEdit, retry, failedContent,
    openAnchoredChat,
    requestOpening,
    stopStreaming: stopPanelStreaming,
    loadChat: loadPanelChat,
    disconnect: resetPanelChat,
  } = useChatStream();

  const resolvedIsDark =
    isDarkProp ?? (typeof document !== 'undefined' && document.documentElement.dataset.mode === 'dark');

  const isNavigatingBackRef = useRef(false);
  const {
    title, setTitle, content, contentJson, ydoc, isLoaded, editor, echoEdit, allTags,
    showAuto, setShowAuto, autoPos, autoActiveIndex, setAutoActiveIndex, filteredAutoTags, selectAutoTag,
  } = useJournalEditor(entry, isNew, allAppTags, markEdited);

  const { saveStatus, save, handleRetry, startedNew, isBlank, getCreatedId } = useJournalAutosave({
    entry,
    isNew,
    title,
    content,
    contentJson,
    editor,
    allTags,
    edits,
    entryDate: entryDate === originalDate.current ? originalTimestamp.current ?? entryDate : entryDate,
    onCreate,
    onDraftCreated,
    onUpdate,
    onUpdateById,
  });

  const updateTitle = (rawVal: string) => {
    const val = rawVal.replace(/[\r\n]+/g, ' ').slice(0, JOURNAL_TITLE_MAX_LENGTH);
    markEdited();
    setTitle(val);
    if (isLoaded) {
      ydoc.transact(() => {
        const titleText = ydoc.getText('title');
        titleText.delete(0, titleText.length);
        titleText.insert(0, val);
      });
    }
  };

  const handleTitlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pastedText = e.clipboardData.getData('text');
    if (/[\r\n]/.test(pastedText)) {
      e.preventDefault();
      const sanitized = pastedText.replace(/[\r\n]+/g, ' ');
      const input = e.currentTarget;
      const start = input.selectionStart ?? 0;
      const end = input.selectionEnd ?? 0;
      const current = title;
      const next = (current.slice(0, start) + sanitized + current.slice(end)).slice(0, JOURNAL_TITLE_MAX_LENGTH);
      updateTitle(next);
    }
  };

  const flushAndSave = useCallback(async () => {
    try {
      const edit = echoEdit.current;
      const json = editor?.getJSON();
      const savedId = await save();
      if (onEvaluate && savedId && edit && edit === echoEdit.current) {
        echoEdit.current = 0;
        void onEvaluate(savedId, json);
      }
    } catch (err) {
      console.error('Save on navigation failed:', err);
    }
  }, [save, editor, onEvaluate, echoEdit]);

  // Resolve blank entries only on navigation, never on blur or an autosave tick.
  const beforeLeave = useCallback(async (reason?: 'history') => {
    if (!isBlank || !isLoaded || !onRemoveEntry) {
      if (reason !== 'history') await flushAndSave();
      return;
    }
    if (startedNew) {
      const id = await getCreatedId();
      if (id !== null) await onRemoveEntry(id);
      return;
    }
    if (!entry.title.trim() && !entry.content.trim()) return;

    const remove = await new Promise<boolean>(resolve => setEmptyDecision(() => resolve));
    setEmptyDecision(null);
    if (remove) {
      await onRemoveEntry(entry.id);
    } else {
      // Undo the clear in local persistence too, so reopening shows the saved text.
      const localTitle = ydoc.getText('title');
      ydoc.transact(() => {
        localTitle.delete(0, localTitle.length);
        localTitle.insert(0, entry.title);
      });
      editor?.commands.setContent(entry.content_json || entry.content);
    }
  }, [isBlank, isLoaded, onRemoveEntry, flushAndSave, startedNew, getCreatedId, entry, ydoc, editor]);

  useEffect(() => {
    registerBeforeLeave(beforeLeave);
    return () => registerBeforeLeave(null);
  }, [registerBeforeLeave, beforeLeave]);

  const wasWriting = useRef(writingActive);
  useEffect(() => {
    if (wasWriting.current && !writingActive) {
      if (showQuietHint) {
        markQuietHintSeen();
        setShowQuietHint(false);
      }
      if (onEvaluate && echoEdit.current && !isNavigatingBackRef.current) {
        void flushAndSave();
      }
    }
    wasWriting.current = writingActive;
  }, [writingActive, showQuietHint, flushAndSave, onEvaluate, echoEdit]);

  const handleBack = useCallback(async () => {
    if (isNavigatingBackRef.current) return;
    isNavigatingBackRef.current = true;

    try {
      await beforeLeave();
    } finally {
      onBack();
    }
  }, [beforeLeave, onBack]);

  useEffect(() => {
    setIsWriting(writingActive);
  }, [writingActive, setIsWriting]);

  useEffect(() => {
    return () => setIsWriting(false);
  }, [setIsWriting]);

  useEffect(() => {
    const isInWritingField = (target: EventTarget | null): boolean => {
      if (!(target instanceof Node)) return false;
      if (titleInputRef.current && titleInputRef.current.contains(target)) return true;
      const pm = editor && !editor.isDestroyed ? editor.view?.dom : null;
      return Boolean(pm && pm.contains(target));
    };

    const isInSafeOverlay = (target: EventTarget | null): boolean => {
      if (!(target instanceof Element)) return false;
      return Boolean(target.closest('[data-quiet-safe="true"], [role="dialog"]'));
    };

    const handleFocusIn = (e: FocusEvent) => {
      if (panelOpen) return;
      if (isInWritingField(e.target)) {
        setWritingActive(true);
      }
    };

    const handlePointerDown = (e: PointerEvent) => {
      if (showDeleteConfirm || panelOpen) return;
      if (isInWritingField(e.target) || isInSafeOverlay(e.target)) return;
      setWritingActive(false);
    };

    const handleFocusOut = (e: FocusEvent) => {
      if (!isInWritingField(e.target)) return;
      const next = e.relatedTarget;
      if (next && !isInWritingField(next) && !isInSafeOverlay(next)) {
        setWritingActive(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !writingActive || (showAuto && filteredAutoTags.length > 0) || showDeleteConfirm) return;
      if (isInSafeOverlay(document.activeElement)) return;
      setWritingActive(false);
      titleInputRef.current?.blur();
      if (editor && !editor.isDestroyed && editor.commands?.blur) {
        editor.commands.blur();
      }
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
    };

    document.addEventListener('focusin', handleFocusIn);
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('focusout', handleFocusOut);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('focusin', handleFocusIn);
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('focusout', handleFocusOut);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [editor, writingActive, showAuto, filteredAutoTags.length, showDeleteConfirm, panelOpen]);

  const entryBackendId =
    !isNew && entry.id !== 'new' && !String(entry.id).startsWith('draft-')
      ? String(entry.id)
      : null;

  const fetchLinkedChats = useCallback(async () => {
    if (!entryBackendId) {
      setLinkedChats([]);
      return;
    }
    try {
      const data = await api.get(
        `/chats?linked_entry_id=${encodeURIComponent(entryBackendId)}`,
        chatListResponseSchema,
      );
      if (data?.items) {
        setLinkedChats(data.items);
      }
    } catch {
      // Quietly degrade in offline or unmocked test environments
    }
  }, [entryBackendId]);

  useEffect(() => {
    fetchLinkedChats();
  }, [fetchLinkedChats]);

  const prevPanelStreamingRef = useRef(panelIsStreaming);
  useEffect(() => {
    if (prevPanelStreamingRef.current && !panelIsStreaming && panelChatId) {
      fetchLinkedChats();
    }
    prevPanelStreamingRef.current = panelIsStreaming;
  }, [panelIsStreaming, panelChatId, fetchLinkedChats]);

  useEffect(() => {
    if (initialChatId && initialChatLoadedRef.current !== initialChatId) {
      initialChatLoadedRef.current = initialChatId;
      setWritingActive(false);
      setPanelOpen(true);
      loadPanelChat(initialChatId);
    }
  }, [initialChatId, loadPanelChat]);

  const handleExploreInChat = useCallback(async () => {
    await flushAndSave();
    setWritingActive(false);

    const bodyText = (editor ? editor.getText() : content).trim();
    const anchor: ChatAnchor = {
      linked_entry_id: entryBackendId,
      context_type: 'journal',
      source_title: title.trim() || 'Untitled entry',
      source_quote: bodyText.slice(0, 600) || title.trim(),
      source_date: formattedDate,
    };
    lastOpenedAnchorRef.current = anchor;
    setPanelOpen(true);
    openAnchoredChat(anchor);
  }, [flushAndSave, editor, content, entryBackendId, title, formattedDate, openAnchoredChat]);

  const handleOpenExistingChat = useCallback(
    (targetChatId: string) => {
      setWritingActive(false);
      setPanelOpen(true);
      loadPanelChat(targetChatId);
    },
    [loadPanelChat],
  );

  const handleClosePanel = useCallback(() => {
    setPanelOpen(false);
    resetPanelChat();
    fetchLinkedChats();
  }, [resetPanelChat, fetchLinkedChats]);

  const handleDeleteLinkedChat = useCallback(
    async (targetChatId: string) => {
      setLinkedChats((prev) => prev.filter((c) => c.id !== targetChatId));
      if (panelChatId === targetChatId) {
        setPanelOpen(false);
        resetPanelChat();
      }
      try {
        await api.delete(`/chats/${targetChatId}`);
      } catch {
        fetchLinkedChats();
      }
    },
    [panelChatId, resetPanelChat, fetchLinkedChats],
  );

  const copyToClipboard = async () => {
    const plainText = `${title.trim()}\n\n${editor ? editor.getText() : content}`;
    const htmlText = `<h1>${title.trim()}</h1>${editor ? editor.getHTML() : `<p>${content}</p>`}`;

    try {
      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard && navigator.clipboard.write) {
        const textBlob = new Blob([plainText], { type: 'text/plain' });
        const htmlBlob = new Blob([htmlText], { type: 'text/html' });
        await navigator.clipboard.write([
          new ClipboardItem({
            'text/plain': textBlob,
            'text/html': htmlBlob,
          }),
        ]);
      } else {
        await navigator.clipboard.writeText(plainText);
      }
    } catch {
      try {
        await navigator.clipboard.writeText(plainText);
      } catch {}
    }
  };

  const handleConfirmDelete = () => {
    onDelete();
    setShowDeleteConfirm(false);
  };

  if (!isLoaded) {
    return (
      <div className="w-full max-w-[640px] mx-auto flex items-center justify-center min-h-[50vh]">
        <WaitMark size={24} label={t('Loading...')} />
      </div>
    );
  }

  return (
    <div className={`w-full relative flex flex-1 min-h-0 overflow-hidden ${writingActive ? 'is-writing' : ''}`}>
      <div className="flex-1 min-w-0 min-h-0 overflow-y-auto scrollbar-theme flex flex-col">
        <JournalHeader
          isNew={isNew}
          onBack={handleBack}
          onCopy={copyToClipboard}
          onChat={handleExploreInChat}
          onDeleteClick={() => setShowDeleteConfirm(true)}
          statusSlot={
            writingActive && showQuietHint && !saveStatus && !panelOpen ? (
              <span className="text-[12px] leading-[1.4] text-muted-ink text-center">
                {isCoarsePointer()
                  ? t('Tap outside for controls · saves automatically')
                  : t('Esc or click outside for controls · saves automatically')}
              </span>
            ) : undefined
          }
        />

        {saveStatus && (
          <div className="flex justify-center px-5 pb-1">
            <JournalMetaBar
              mode="status"
              entryDate={entryDate}
              formattedDate={formattedDate}
              saveStatus={saveStatus}
              onEntryDateChange={changeDate}
              onRetrySave={handleRetry}
            />
          </div>
        )}

        <div className="w-full max-w-[704px] mx-auto px-5 min-[900px]:px-8 pt-5 pb-14 flex flex-col flex-1">
          <JournalMetaBar
            mode="date"
            entryDate={entryDate}
            formattedDate={formattedDate}
            saveStatus={saveStatus}
            onEntryDateChange={changeDate}
            onRetrySave={handleRetry}
          />

          <input
            ref={titleInputRef}
            type="text"
            dir={title.trim() ? 'auto' : undefined}
            value={title}
            maxLength={JOURNAL_TITLE_MAX_LENGTH}
            onChange={e => updateTitle(e.target.value)}
            onPaste={handleTitlePaste}
            onBlur={() => { if (title.trim()) void save(); }}
            placeholder={t('Title...')}
            aria-label={t('Title')}
            className="w-full text-[24px] leading-[var(--lh-title,1.3)] font-semibold text-ink bg-transparent border-none focus:outline-none p-0 mt-2 mb-4 break-words text-start placeholder:text-muted-ink placeholder:opacity-55"
            style={{ fontFamily: 'var(--font-write)' }}
          />

          <div
            className="relative flex-1 flex flex-col w-full"
            style={{ fontFamily: 'var(--font-write)', fontSize: 'var(--content-font-size)', lineHeight: 'var(--content-leading, 1.7)' }}
          >
            <EditorBubbleMenu editor={editor} />
            <EditorContent editor={editor} className="w-full flex-1 min-h-[12rem] text-start" />

            {showAuto && filteredAutoTags.length > 0 && (
              <JournalAutoTagDropdown
                autoPos={autoPos}
                filteredAutoTags={filteredAutoTags}
                autoActiveIndex={autoActiveIndex}
                onSelectAutoTag={selectAutoTag}
                onAutoActiveIndexChange={setAutoActiveIndex}
                onCloseAuto={() => setShowAuto(false)}
              />
            )}
          </div>

          {!writingActive && !panelOpen && echo}
          {!isNew && linkedChats.length > 0 && (
            <section
              aria-label={t('Conversations about this entry')}
              className="makth-chrome mt-12 pt-6 border-t border-line"
            >
              <div className="flex items-center justify-between gap-2 mb-3">
                <span className="text-[13px] font-medium text-muted-ink">
                  {t('Conversations about this entry')}
                </span>
                <button
                  type="button"
                  onClick={handleExploreInChat}
                  className="bg-transparent border-0 p-1 min-h-[36px] text-[13px] text-brand-text hover:underline cursor-pointer"
                >
                  {t('New conversation')}
                </button>
              </div>
              <div className="space-y-1">
                {linkedChats.map((chat) => (
                  <div
                    key={chat.id}
                    className={`group flex items-center justify-between gap-3 py-2 px-2 -mx-2 rounded-control transition-colors ${
                      panelOpen && panelChatId === chat.id ? 'bg-panel' : 'hover:bg-panel/60'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleOpenExistingChat(chat.id)}
                      className="flex-1 min-w-0 text-start bg-transparent border-0 p-0 cursor-pointer"
                    >
                      <span className="block text-[15px] text-ink truncate bidi-plaintext">
                        {chat.title || chat.source_title || t('Conversation')}
                      </span>
                      <span className="block text-[12px] text-muted-ink mt-0.5">
                        {formatNumber(chat.message_count, language)} {t(chat.message_count === 1 ? 'message' : 'messages')}
                        {' · '}
                        {formatCompactDate(chat.updated_at, language, calendar)}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setChatToDeleteId(chat.id)}
                      aria-label={t('journal.deleteConversationAria', { title: chat.title || t('Conversation') })}
                      className="md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100 p-2 rounded-control text-muted-ink hover:text-danger bg-transparent border-0 transition-opacity cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>

      <AnchoredChatPanel
        isDark={resolvedIsDark}
        isOpen={panelOpen}
        anchor={panelAnchor || lastOpenedAnchorRef.current}
        messages={panelMessages}
        isStreaming={panelIsStreaming}
        isLoadingHistory={false}
        connectionState={panelConnectionState}
        error={panelError}
        onClose={handleClosePanel}
        onRequestOpening={panelAnchor ? requestOpening : undefined}
        onSendMessage={sendPanelMessage}
        onStopStreaming={stopPanelStreaming}
        onSendEdit={sendEdit}
        onRetry={retry}
        failedContent={failedContent}
        onSaveTakeaway={
          onSaveTakeawayEntry
            ? (text) => onSaveTakeawayEntry(text, title.trim() || t('Entry reflection'))
            : undefined
        }
      />

      <ConfirmModal
        isOpen={!!emptyDecision}
        title={t('Delete this entry?')}
        message={t('You cleared the title and text. Keep the last saved version or delete the entry permanently.')}
        confirmLabel={t('Delete')}
        cancelLabel={t('Keep entry')}
        variant="danger"
        onConfirm={() => emptyDecision?.(true)}
        onCancel={() => emptyDecision?.(false)}
      />

      <ConfirmModal
        isOpen={showDeleteConfirm}
        title={t('Delete this entry?')}
        message={t("This can't be undone.")}
        confirmLabel={t('Delete')}
        variant="danger"
        onConfirm={handleConfirmDelete}
        onCancel={() => setShowDeleteConfirm(false)}
      />

      <ConfirmModal
        isOpen={chatToDeleteId !== null}
        title={t('Delete conversation')}
        message={t('This removes this conversation permanently.')}
        confirmLabel={t('Delete')}
        variant="danger"
        onConfirm={() => {
          if (chatToDeleteId) handleDeleteLinkedChat(chatToDeleteId);
          setChatToDeleteId(null);
        }}
        onCancel={() => setChatToDeleteId(null)}
      />
    </div>
  );
};
