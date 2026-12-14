import { Extension } from '@tiptap/core';
import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import { StarterKit } from '@tiptap/starter-kit';
import { Collaboration } from '@tiptap/extension-collaboration';
import { Placeholder } from '@tiptap/extension-placeholder';
import Link from '@tiptap/extension-link';

import { sanitizeTag, parseHashTags, replaceHashtagInTiptapAst } from '@utils/tagUtils';
import { api } from '@utils/api';
import {
  JournalEntry,
  FontStyle,
  ContentFontSize,
  JOURNAL_TITLE_MAX_LENGTH,
  ChatSummary,
  ChatAnchor,
  chatListResponseSchema,
} from '@/types';
import { features } from '@/config/features';
import { useShell } from '@/contexts/ShellContext';
import { WaitMark } from '@components/common';
import { AnchoredChatPanel } from '@components/chat';
import { detectRTL } from '@utils/textDirection';
import { ConfirmModal } from './ConfirmModal';
import { EditorBubbleMenu } from './EditorBubbleMenu';
import { useJournalDoc } from '@hooks/useJournalDoc';
import { useJournalAutosave } from '@hooks/useJournalAutosave';
import { useChatStream } from '@hooks/useChatStream';
import { JournalHeader } from './JournalHeader';
import { JournalMetaBar } from './JournalMetaBar';
import { JournalTagBar } from './JournalTagBar';
import { JournalAutoTagDropdown } from './JournalAutoTagDropdown';
import { Trash2 } from 'lucide-react';

const EchoSource = Extension.create({
  name: 'echoSource',
  addGlobalAttributes() {
    return [{ types: ['blockquote'], attributes: { echoSource: { default: null, rendered: false } } }];
  },
});

interface JournalPageProps {
  echo?: React.ReactNode;
  onEvaluate?: (id: string, json: unknown) => Promise<void>;
  entry: JournalEntry;
  font: FontStyle;
  fontSize: ContentFontSize;
  isDark?: boolean;
  isNew?: boolean;
  initialChatId?: string | null;
  allAppTags?: string[];
  tagColorMap?: Record<string, string | null>;
  onUpdate?: (updates: Partial<JournalEntry>) => void;
  onUpdateById?: (id: string | number, updates: Partial<JournalEntry>) => Promise<void>;
  onCreate?: (title: string, content: string, tags: string[], created_at?: string, content_json?: any) => Promise<number | string>;
  onDraftCreated?: (draftId: string) => void;
  onRemoveEntry?: (id: string | number) => Promise<void>;
  onDelete: () => void;
  onChat?: () => void;
  onSaveTakeawayEntry?: (text: string, sourceTitle: string) => Promise<void>;
  onBack: () => void;
  onSelectTagFilter?: (tag: string) => void;
}

export const JournalPage: React.FC<JournalPageProps> = ({
  echo, onEvaluate,
  entry,
  font: _font,
  fontSize: _fontSize,
  isDark: isDarkProp,
  isNew = false,
  initialChatId = null,
  allAppTags = [],
  tagColorMap = {},
  onUpdate,
  onUpdateById,
  onCreate,
  onDraftCreated,
  onRemoveEntry,
  onDelete,
  onChat,
  onSaveTakeawayEntry,
  onBack,
  onSelectTagFilter,
}) => {
  const [title, setTitle] = useState(entry.title);
  const [content, setContent] = useState(entry.content);
  const [explicitTags, setExplicitTags] = useState<string[]>([]);
  const [emptyDecision, setEmptyDecision] = useState<((remove: boolean) => void) | null>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showTagInput, setShowTagInput] = useState(false);
  const [tagInputValue, setTagInputValue] = useState('');
  const [tagAutoActiveIndex, setTagAutoActiveIndex] = useState(0);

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

  const formattedDate = useMemo(() => {
    const d = new Date(entryDate);
    if (Number.isNaN(d.getTime())) return entryDate;
    const currentYear = new Date().getFullYear();
    return d.toLocaleDateString('en-US', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      ...(d.getFullYear() !== currentYear ? { year: 'numeric' } : {}),
    });
  }, [entryDate]);

  const { setIsWriting, registerBeforeLeave } = useShell();
  const [writingActive, setWritingActive] = useState(isNew);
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
    openAnchoredChat,
    stopStreaming: stopPanelStreaming,
    loadChat: loadPanelChat,
    disconnect: resetPanelChat,
  } = useChatStream();

  const resolvedIsDark =
    isDarkProp ?? (typeof document !== 'undefined' && document.documentElement.dataset.mode === 'dark');

  const [showAuto, setShowAuto] = useState(false);
  const [autoQuery, setAutoQuery] = useState('');
  const [autoPos, setAutoPos] = useState({ top: 0, left: 0 });
  const autoTriggerPosRef = useRef(0);
  const [autoActiveIndex, setAutoActiveIndex] = useState(0);
  const isNavigatingBackRef = useRef(false);

  const docEntryId = useMemo(() => entry.id, [entry.id]);
  const { ydoc, isLoaded } = useJournalDoc(docEntryId, entry.title);

  const checkAutocomplete = useCallback((ed: any) => {
    if (!features.tagUI) {
      setShowAuto(false);
      return;
    }
    const { from } = ed.state.selection;
    const $from = ed.state.selection.$from;
    const textBefore = $from.parent.textBetween(0, $from.parentOffset);
    const match = textBefore.match(/(?:^|\s)(#([\p{L}\p{N}_-]*))$/u);

    if (match) {
      setAutoQuery(match[2]);
      setShowAuto(true);
      autoTriggerPosRef.current = from - match[1].length;
      
      const coords = ed.view.coordsAtPos(from);
      setAutoPos({
        top: coords.bottom + 4,
        left: coords.left,
      });
    } else {
      setShowAuto(false);
    }
  }, []);

  const [contentJson, setContentJson] = useState<any>(entry.content_json);

  const extensions = useMemo(() => [
    EchoSource,
    StarterKit.configure({
      heading: { levels: [1, 2, 3] },
    }),
    Link.configure({
      openOnClick: false,
      autolink: true,
      defaultProtocol: 'https',
      HTMLAttributes: {
        class: 'text-accent underline underline-offset-2 hover:opacity-80 transition-opacity cursor-pointer',
        target: '_blank',
        rel: 'noopener noreferrer',
      },
    }),
    Collaboration.configure({
      document: ydoc,
      field: 'content',
    }),
    Placeholder.configure({
      placeholder: "Write what's on your mind.",
    }),
  ], [ydoc]);

  const checkAutocompleteRef = useRef(checkAutocomplete);
  useEffect(() => {
    checkAutocompleteRef.current = checkAutocomplete;
  }, [checkAutocomplete]);

  const echoEdit = useRef(0);
  const handleEditorUpdate = useCallback(({ editor: ed }: { editor: any }) => {
    if (ed.isFocused) echoEdit.current++;
    const json = ed.getJSON();
    setContentJson(json);
    setContent(ed.getText());
    checkAutocompleteRef.current(ed);
  }, []);

  const editor = useEditor({
    extensions,
    autofocus: isNew ? 'end' : false,
    editorProps: {
      attributes: {
        class: 'focus:outline-none min-h-[12rem] leading-[1.7] text-ink max-w-none',
        style: 'unicode-bidi: plaintext;',
      },
    },
    onUpdate: handleEditorUpdate,
    onSelectionUpdate: ({ editor: ed }) => {
      checkAutocomplete(ed);
    },
  }, [ydoc]);

  const hydratedEditor = useRef<typeof editor | null>(null);
  useEffect(() => {
    if (editor && !editor.isDestroyed && isLoaded && hydratedEditor.current !== editor) {
      hydratedEditor.current = editor;
      const contentFragment = ydoc.getXmlFragment('content');
      // A reload can interrupt an unconfirmed clear. Recover the saved body
      // once on open, without restoring erased text on subsequent autosaves.
      if (contentFragment.length === 0 || (!editor.getText().trim() && !ydoc.getText('title').toString().trim())) {
        if (entry.content_json) {
          editor.commands.setContent(entry.content_json);
        } else if (entry.content) {
          editor.commands.setContent(entry.content);
        }
      }
    }
  }, [editor, isLoaded, entry.content_json, entry.content, ydoc]);

  useEffect(() => {
    if (isLoaded) {
      const localTitle = ydoc.getText('title').toString();
      if (localTitle) {
        setTitle(localTitle);
      }
    }
  }, [isLoaded, ydoc]);

  const entryTagsKey = (entry.tags || []).join(',');
  useEffect(() => {
    const fromContent = parseHashTags(entry.content || '');
    const orphaned = (entry.tags || []).filter(t => !fromContent.includes(t));
    setExplicitTags(prev => {
      if (prev.length === orphaned.length && prev.every((t, i) => t === orphaned[i])) {
        return prev;
      }
      return orphaned;
    });
  }, [entry.id, entryTagsKey, entry.content, entry.tags]);

  useEffect(() => {
    const handleTagUpdated = (e: Event) => {
      const { action, oldName, newName } = (e as CustomEvent).detail;
      if (!oldName) return;

      if (action === 'delete') {
        setExplicitTags(prev => prev.filter(t => t.toLowerCase() !== oldName.toLowerCase()));
        if (editor) {
          const currentJson = editor.getJSON();
          const updatedJson = replaceHashtagInTiptapAst(currentJson, oldName, null);
          editor.commands.setContent(updatedJson);
        }
      } else if (action === 'rename' && newName) {
        setExplicitTags(prev => prev.map(t => t.toLowerCase() === oldName.toLowerCase() ? newName.toLowerCase() : t));
        if (editor) {
          const currentJson = editor.getJSON();
          const updatedJson = replaceHashtagInTiptapAst(currentJson, oldName, newName);
          editor.commands.setContent(updatedJson);
        }
      }
    };
    window.addEventListener('journal:tag-updated', handleTagUpdated);
    return () => window.removeEventListener('journal:tag-updated', handleTagUpdated);
  }, [editor]);

  const parsedTags = useMemo(() => parseHashTags(content), [content]);

  const allTags = useMemo(() => {
    return [...new Set([...explicitTags, ...parsedTags])];
  }, [explicitTags, parsedTags]);

  const filteredAutoTags = useMemo(() => {
    if (!showAuto) return [];
    return allAppTags.filter(t =>
      t.toLowerCase().includes(autoQuery.toLowerCase())
    );
  }, [showAuto, autoQuery, allAppTags]);

  const filteredTagInputSuggestions = useMemo(() => {
    if (!showTagInput || !tagInputValue) return [];
    const q = tagInputValue.toLowerCase();
    return allAppTags.filter(t =>
      t.toLowerCase().includes(q) && !allTags.includes(t)
    );
  }, [showTagInput, tagInputValue, allAppTags, allTags]);

  const { saveStatus, save, handleRetry, startedNew, isBlank, getCreatedId } = useJournalAutosave({
    entry,
    isNew,
    title,
    content,
    contentJson,
    editor,
    allTags,
    entryDate,
    onCreate,
    onDraftCreated,
    onUpdate,
    onUpdateById,
  });

  const handleTitleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawVal = e.target.value;
    const val = rawVal.replace(/[\r\n]+/g, ' ').slice(0, JOURNAL_TITLE_MAX_LENGTH);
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
      setTitle(next);
      if (isLoaded) {
        ydoc.transact(() => {
          const titleText = ydoc.getText('title');
          titleText.delete(0, titleText.length);
          titleText.insert(0, next);
        });
      }
    }
  };

  const flushAndSave = useCallback(async () => {
    let finalTags = allTags;
    if (showTagInput && tagInputValue.trim()) {
      const t = sanitizeTag(tagInputValue);
      if (t && !explicitTags.includes(t)) {
        const updatedExplicit = [...explicitTags, t];
        setExplicitTags(updatedExplicit);
        finalTags = [...new Set([...updatedExplicit, ...parsedTags])];
      }
      setShowTagInput(false);
      setTagInputValue('');
    }

    try {
      const edit = echoEdit.current;
      const json = editor?.getJSON();
      const savedId = await save(finalTags);
      if (onEvaluate && savedId && edit && edit === echoEdit.current) {
        echoEdit.current = 0;
        void onEvaluate(savedId, json);
      }
    } catch (err) {
      console.error('Save on navigation failed:', err);
    }
  }, [showTagInput, tagInputValue, explicitTags, parsedTags, allTags, save, editor, onEvaluate]);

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
    if (onEvaluate && wasWriting.current && !writingActive && echoEdit.current && !isNavigatingBackRef.current) {
      void flushAndSave();
    }
    wasWriting.current = writingActive;
  }, [writingActive, flushAndSave, onEvaluate]);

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
      if (e.key !== 'Escape' || !writingActive || showAuto || showDeleteConfirm) return;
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
  }, [editor, writingActive, showAuto, showDeleteConfirm, panelOpen]);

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

  const removeTag = (tag: string) => {
    setExplicitTags(prev => prev.filter(t => t !== tag));
    if (editor) {
      const currentJson = editor.getJSON();
      const updatedJson = replaceHashtagInTiptapAst(currentJson, tag, null);
      editor.commands.setContent(updatedJson);
    }
  };

  const addTagDirect = (name: string) => {
    const t = sanitizeTag(name);
    if (t && !allTags.includes(t)) {
      setExplicitTags(prev => [...prev, t]);
    }
    setShowTagInput(false);
    setTagInputValue('');
  };

  const selectAutoTag = useCallback((tag: string) => {
    if (!editor) return;
    const from = autoTriggerPosRef.current;
    const to = editor.state.selection.from;
    
    editor.chain()
      .focus()
      .insertContentAt({ from, to }, `#${tag} `)
      .run();
      
    setShowAuto(false);
  }, [editor]);

  useEffect(() => {
    if (!editor || editor.isDestroyed || !editor.view) return;
    const el = editor.view.dom;
    if (!el) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (!showAuto) return;
      if (e.key === 'Escape') {
        setShowAuto(false);
        e.preventDefault();
        e.stopPropagation();
      } else if (e.key === 'Enter') {
        if (filteredAutoTags.length > 0) {
          selectAutoTag(filteredAutoTags[autoActiveIndex]);
        } else if (autoQuery) {
          selectAutoTag(autoQuery);
        }
        e.preventDefault();
        e.stopPropagation();
      } else if (e.key === 'ArrowDown') {
        setAutoActiveIndex(i => Math.min(i + 1, filteredAutoTags.length - 1));
        e.preventDefault();
        e.stopPropagation();
      } else if (e.key === 'ArrowUp') {
        setAutoActiveIndex(i => Math.max(i - 1, 0));
        e.preventDefault();
        e.stopPropagation();
      }
    };

    el.addEventListener('keydown', handleKeyDown, true);
    return () => el.removeEventListener('keydown', handleKeyDown, true);
  }, [editor, showAuto, filteredAutoTags, autoActiveIndex, autoQuery, selectAutoTag]);

  useEffect(() => {
    setAutoActiveIndex(0);
  }, [showAuto, autoQuery]);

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
        <WaitMark size={24} label="Loading..." />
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
          onChat={onSaveTakeawayEntry ? handleExploreInChat : (onChat || handleExploreInChat)}
          onDeleteClick={() => setShowDeleteConfirm(true)}
          statusSlot={
            <JournalMetaBar
              mode="status"
              entryDate={entryDate}
              formattedDate={formattedDate}
              saveStatus={saveStatus}
              onEntryDateChange={setEntryDate}
              onRetrySave={handleRetry}
            />
          }
        />

        <div className="w-full max-w-[640px] mx-auto px-5 min-[900px]:px-0 pt-5 pb-14 flex flex-col flex-1">
          <JournalMetaBar
            mode="date"
            entryDate={entryDate}
            formattedDate={formattedDate}
            saveStatus={saveStatus}
            onEntryDateChange={setEntryDate}
            onRetrySave={handleRetry}
          />

          <input
            ref={titleInputRef}
            type="text"
            value={title}
            maxLength={JOURNAL_TITLE_MAX_LENGTH}
            onChange={handleTitleChange}
            onPaste={handleTitlePaste}
            onBlur={() => { if (title.trim()) void save(); }}
            placeholder="Title..."
            aria-label="Title"
            className="w-full text-[24px] leading-[1.3] font-semibold text-ink bg-transparent border-none focus:outline-none p-0 mt-2 mb-4 break-words placeholder:text-muted-ink placeholder:opacity-55"
            style={{ direction: detectRTL(title) ? 'rtl' : 'ltr', fontFamily: 'var(--font-write)' }}
          />

          {features.tagUI && (
            <JournalTagBar
              allTags={allTags}
              tagColorMap={tagColorMap}
              showTagInput={showTagInput}
              tagInputValue={tagInputValue}
              filteredTagInputSuggestions={filteredTagInputSuggestions}
              tagAutoActiveIndex={tagAutoActiveIndex}
              onSelectTagFilter={onSelectTagFilter}
              onRemoveTag={removeTag}
              onShowTagInput={() => setShowTagInput(true)}
              onHideTagInput={() => { setShowTagInput(false); setTagInputValue(''); }}
              onTagInputValueChange={setTagInputValue}
              onTagAutoActiveIndexChange={setTagAutoActiveIndex}
              onAddTagDirect={addTagDirect}
            />
          )}

          <div
            className="relative flex-1 flex flex-col w-full"
            style={{ fontFamily: 'var(--font-write)', fontSize: 'var(--content-font-size)', lineHeight: 'var(--content-leading, 1.7)' }}
          >
            <EditorBubbleMenu editor={editor} />
            <EditorContent editor={editor} className="w-full flex-1 min-h-[12rem] text-start" />

            {features.tagUI && (
              <JournalAutoTagDropdown
                showAuto={showAuto}
                autoPos={autoPos}
                filteredAutoTags={filteredAutoTags}
                autoActiveIndex={autoActiveIndex}
                autoQuery={autoQuery}
                editor={editor}
                onSelectAutoTag={selectAutoTag}
                onAutoActiveIndexChange={setAutoActiveIndex}
                onCloseAuto={() => setShowAuto(false)}
              />
            )}
          </div>

          {!writingActive && !panelOpen && echo}
          {!isNew && linkedChats.length > 0 && (
            <section
              aria-label="Conversations about this entry"
              className="makth-chrome mt-12 pt-6 border-t border-line"
            >
              <div className="flex items-center justify-between gap-2 mb-3">
                <span className="text-[13px] font-medium text-muted-ink">
                  Conversations about this entry
                </span>
                <button
                  type="button"
                  onClick={handleExploreInChat}
                  className="bg-transparent border-0 p-1 min-h-[36px] text-[13px] text-brand-text hover:underline cursor-pointer"
                >
                  New conversation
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
                      <span className="block text-[15px] text-ink truncate">
                        {chat.title || chat.source_title || 'Conversation'}
                      </span>
                      <span className="block text-[12px] text-muted-ink mt-0.5">
                        {chat.message_count} message{chat.message_count !== 1 ? 's' : ''}
                        {' · '}
                        {new Date(chat.updated_at).toLocaleDateString()}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setChatToDeleteId(chat.id)}
                      aria-label={`Delete conversation ${chat.title || 'Conversation'}`}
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
        onSendMessage={sendPanelMessage}
        onStopStreaming={stopPanelStreaming}
        onRetryOpening={() => {
          if (lastOpenedAnchorRef.current) {
            openAnchoredChat(lastOpenedAnchorRef.current);
          }
        }}
        onSaveTakeaway={
          onSaveTakeawayEntry
            ? (text) => onSaveTakeawayEntry(text, title.trim() || 'Entry reflection')
            : undefined
        }
      />

      <ConfirmModal
        isOpen={!!emptyDecision}
        title="Delete this entry?"
        message="You cleared the title and text. Keep the last saved version or delete the entry permanently."
        confirmLabel="Delete"
        cancelLabel="Keep entry"
        variant="danger"
        onConfirm={() => emptyDecision?.(true)}
        onCancel={() => emptyDecision?.(false)}
      />

      <ConfirmModal
        isOpen={showDeleteConfirm}
        title="Delete this entry?"
        message="This can't be undone."
        confirmLabel="Delete"
        variant="danger"
        onConfirm={handleConfirmDelete}
        onCancel={() => setShowDeleteConfirm(false)}
      />

      <ConfirmModal
        isOpen={chatToDeleteId !== null}
        title="Delete conversation"
        message="This removes this conversation permanently."
        confirmLabel="Delete"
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
