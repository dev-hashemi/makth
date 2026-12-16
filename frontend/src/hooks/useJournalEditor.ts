import { Extension, type Editor } from '@tiptap/core';
import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { useEditor } from '@tiptap/react';
import { StarterKit } from '@tiptap/starter-kit';
import { Collaboration } from '@tiptap/extension-collaboration';
import { Placeholder } from '@tiptap/extension-placeholder';
import Link from '@tiptap/extension-link';

import { parseHashTags, tagPrefix } from '@utils/tagUtils';
import i18n from '@/i18n';
import { useJournalDoc } from '@hooks/useJournalDoc';
import type { JournalEntry } from '@/types';

const EchoSource = Extension.create({
  name: 'echoSource',
  addGlobalAttributes() {
    return [{ types: ['blockquote'], attributes: { echoSource: { default: null, rendered: false } } }];
  },
});


export function useJournalEditor(entry: JournalEntry, isNew: boolean, allAppTags: string[], markEdited: () => void) {
  const [title, setTitle] = useState(entry.title);
  const [content, setContent] = useState(entry.content);
  const [explicitTags, setExplicitTags] = useState<string[]>([]);
  const [showAuto, setShowAuto] = useState(false);
  const [autoQuery, setAutoQuery] = useState('');
  const [autoPos, setAutoPos] = useState({ top: 0, left: 0 });
  const autoTriggerPosRef = useRef(0);
  const [autoActiveIndex, setAutoActiveIndex] = useState(-1);

  const docEntryId = useMemo(() => entry.id, [entry.id]);
  const { ydoc, isLoaded } = useJournalDoc(docEntryId, entry.title);

  const checkAutocomplete = useCallback((ed: Editor) => {
    const { from, $from, empty } = ed.state.selection;
    const prefix = tagPrefix($from.parent.textBetween(0, $from.parentOffset));
    if (ed.isFocused && empty && prefix !== null && !ed.isActive('codeBlock') && !ed.isActive('code')
      && !/^[\p{L}\p{M}\p{N}\u200c_-]/u.test($from.nodeAfter?.text ?? '')) {
      setAutoQuery(prefix);
      setShowAuto(true);
      autoTriggerPosRef.current = from - prefix.length - 1;
      const coords = ed.view.coordsAtPos(from);
      setAutoPos({
        top: coords.bottom + 4,
        left: coords.left,
      });
    } else {
      setShowAuto(false);
    }
  }, []);

  const [contentJson, setContentJson] = useState(entry.content_json);

  const extensions = useMemo(() => [
    EchoSource,
    StarterKit.configure({
      link: false,
      undoRedo: false,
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
      placeholder: () => i18n.t("Write what's on your mind."),
    }),
  ], [ydoc]);

  const hydratedEditor = useRef<Editor | null>(null);
  const echoEdit = useRef(0);
  const handleEditorUpdate = useCallback(({ editor: ed }: { editor: Editor }) => {
    if (ed.isFocused) echoEdit.current++;
    if (isLoaded && hydratedEditor.current === ed) markEdited();
    const json = ed.getJSON();
    setContentJson(json);
    setContent(ed.getText());
    checkAutocomplete(ed);
  }, [checkAutocomplete, isLoaded, markEdited]);

  const editor = useEditor({
    extensions,
    autofocus: isNew ? 'end' : false,
    editorProps: {
      attributes: {
        class: 'focus:outline-none min-h-[12rem] text-ink max-w-none',
        style: 'unicode-bidi: plaintext;',
      },
    },
    onUpdate: handleEditorUpdate,
    onSelectionUpdate: ({ editor: ed }) => {
      checkAutocomplete(ed);
    },
  }, [ydoc]);

  useEffect(() => {
    const refreshPlaceholder = () => {
      if (editor && !editor.isDestroyed) {
        editor.view.dispatch(editor.state.tr);
      }
    };
    i18n.on('languageChanged', refreshPlaceholder);
    return () => {
      i18n.off('languageChanged', refreshPlaceholder);
    };
  }, [editor]);

  useEffect(() => {
    if (editor && !editor.isDestroyed && isLoaded && hydratedEditor.current !== editor) {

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
      hydratedEditor.current = editor;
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

  const allTags = useMemo(() => parseHashTags(content, explicitTags), [content, explicitTags]);

  const filteredAutoTags = useMemo(() => {
    if (!showAuto) return [];
    const prefix = autoQuery.toLowerCase();
    return allAppTags.filter(tag => tag.length > prefix.length && tag.toLowerCase().startsWith(prefix)).slice(0, 5);
  }, [showAuto, autoQuery, allAppTags]);

  const selectAutoTag = useCallback((tag: string) => {
    if (!editor) return;
    const from = autoTriggerPosRef.current;
    const to = editor.state.selection.from;
    editor.view.dispatch(editor.state.tr.insertText('#' + tag + ' ', from, to).scrollIntoView());
    editor.view.focus();
    setShowAuto(false);
  }, [editor]);

  useEffect(() => {
    if (!editor || editor.isDestroyed || !editor.view) return;
    const el = editor.view.dom;
    if (!el) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (!showAuto || !filteredAutoTags.length || e.isComposing) return;
      if (e.key === 'Escape') {
        setShowAuto(false);
        e.preventDefault();
        e.stopPropagation();
      } else if (e.key === 'Enter' && autoActiveIndex >= 0 && filteredAutoTags[autoActiveIndex]) {
        selectAutoTag(filteredAutoTags[autoActiveIndex]);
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
    setAutoActiveIndex(-1);
  }, [showAuto, autoQuery]);

  return {
    title, setTitle, content, contentJson, ydoc, isLoaded, editor, echoEdit, allTags,
    showAuto, setShowAuto, autoPos, autoActiveIndex, setAutoActiveIndex, filteredAutoTags, selectAutoTag,
  };
}
