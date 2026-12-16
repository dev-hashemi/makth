import { useState, useRef, useEffect, useCallback } from 'react';
import { JournalEntry, JOURNAL_TITLE_MAX_LENGTH } from '@/types';
import type { Editor } from '@tiptap/core';
import { getOfflineOwner, getUnsyncedEntries, isEntryUnsynced, saveUnsyncedEntry, removeUnsyncedEntry } from '@utils/offlineStorage';
import { getAuthSession, isCurrentAuthSession } from '@utils/authSession';
import { ApiError } from '@utils/api';
import { toast } from 'sonner';
import i18n from '@/i18n';

export type SaveStatus = 'error' | 'unsynced' | null;

interface UseJournalAutosaveParams {
  entry: JournalEntry;
  isNew: boolean;
  title: string;
  content: string;
  edits: number;
  contentJson: JournalEntry['content_json'];
  editor: Editor | null;
  allTags: string[];
  entryDate: string;
  onCreate?: (title: string, content: string, tags: string[], created_at?: string, content_json?: JournalEntry['content_json'], client_id?: string) => Promise<number | string>;
  onDraftCreated?: (draftId: string) => void;
  onUpdate?: (updates: Partial<JournalEntry>) => void;
  onUpdateById?: (id: string | number, updates: Partial<JournalEntry>) => Promise<void>;
}

function isRealId(v: string | number | null): boolean {
  return v !== null && !v.toString().startsWith('draft-');
}

function sanitizeTitle(val: string): string {
  return val.trim().replace(/[\r\n]+/g, ' ').slice(0, JOURNAL_TITLE_MAX_LENGTH);
}

export function useJournalAutosave({
  entry,
  edits,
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
}: UseJournalAutosaveParams) {
  const [saveStatus, setSaveStatus] = useState<SaveStatus>(() => {
    return isEntryUnsynced(entry.id) ? 'unsynced' : null;
  });

  // Only IDs created by this editor session can be discarded without confirmation.
  const startedNew = useRef(isNew).current;
  const isBlank = !title.trim() && !content.trim();
  const entryIdRef = useRef<string | number | null>(isNew ? null : entry.id);
  const [draftId] = useState(() => 'draft-' + crypto.randomUUID());
  const [session] = useState(getAuthSession);
  const [owner] = useState(getOfflineOwner);
  const active = useCallback(() => isCurrentAuthSession(session) && owner === getOfflineOwner(), [owner, session]);
  const revision = useRef(entry.revision ?? 0);
  const saved = useRef(0);
  const pending = useRef<Promise<string | undefined>>(Promise.resolve(undefined));

  useEffect(() => {
    const migrated = (event: Event) => {
      const { oldId, newId } = (event as CustomEvent).detail;
      if (entryIdRef.current === oldId) entryIdRef.current = newId;
    };
    const synced = (event: Event) => {
      const detail = (event as CustomEvent).detail;
      if (detail.id !== entryIdRef.current) return;
      revision.current = detail.revision;
      if (!isEntryUnsynced(detail.id)) setSaveStatus(null);
    };
    window.addEventListener('journal:id-migrated', migrated);
    window.addEventListener('journal:synced', synced);
    return () => {
      window.removeEventListener('journal:id-migrated', migrated);
      window.removeEventListener('journal:synced', synced);
    };
  }, []);

  const getCreatedId = useCallback(async () => {
    await pending.current;
    return entryIdRef.current;
  }, []);

  const snapshot = useCallback((): JournalEntry => ({
    id: entryIdRef.current ?? draftId,
    title: sanitizeTitle(title),
    content: content.trim(),
    content_json: editor?.getJSON() ?? contentJson,
    tags: allTags,
    created_at: entryDate ? new Date(entryDate).toISOString() : undefined,
    date: entryDate,
    revision: revision.current,
  }), [title, content, contentJson, editor, allTags, entryDate, draftId]);

  const queue = useCallback((value: JournalEntry) => {
    if (!active()) return;
    if (saveUnsyncedEntry(value)) {
      setSaveStatus('unsynced');
    } else {
      setSaveStatus('error');
      toast.error(i18n.t('Could not store this edit locally. Keep this page open and retry.'));
    }
  }, [active]);

  const save = useCallback(() => {
    if (isBlank || edits <= saved.current) return pending.current;
    const value = snapshot();
    const write = async () => {
      if (!active() || edits <= saved.current) return;
      const id = entryIdRef.current;
      value.revision = revision.current;
      value.id = id ?? draftId;
      const prior = getUnsyncedEntries()[value.id];
      try {
        if (id === null && onCreate) {
          entryIdRef.current = await onCreate(value.title, value.content, value.tags, value.created_at, value.content_json, draftId);
        } else if (id !== null && isRealId(id)) {
          if (onUpdateById) await onUpdateById(id, value);
          else if (onUpdate) await onUpdate(value);
          else return;
          revision.current++;
        } else {
          queue(value);
          return;
        }
        if (!active()) return;
        saved.current = edits;
        const latest = getUnsyncedEntries()[value.id];
        if (latest && JSON.stringify(latest) !== JSON.stringify(prior)) {
          const nextId = entryIdRef.current ?? value.id;
          queue({ ...latest, id: nextId, revision: revision.current });
          if (nextId !== value.id && isEntryUnsynced(nextId)) removeUnsyncedEntry(value.id);
        } else {
          if (latest) removeUnsyncedEntry(value.id);
          setSaveStatus(null);
        }
        return String(entryIdRef.current);
      } catch (err) {
        if (!active()) return;
        const latest = getUnsyncedEntries()[value.id];
        if (!latest || JSON.stringify(latest) === JSON.stringify(prior)) queue(value);
        if (id === null) {
          entryIdRef.current = draftId;
          onDraftCreated?.(draftId);
        }
        if (err instanceof ApiError && [400, 409, 422].includes(err.status)) {
          setSaveStatus('error');
          toast.error(err.message);
        }
      }
    };
    pending.current = pending.current.then(write, write);
    return pending.current;
  }, [edits, isBlank, snapshot, active, draftId, queue, onCreate, onUpdateById, onUpdate, onDraftCreated]);

  const handleRetry = useCallback(async () => {
    if (String(entryIdRef.current).startsWith('draft-')) {
      window.dispatchEvent(new Event('online'));
    } else {
      await save();
    }
  }, [save]);

  const persistLocally = useCallback(() => {
    if (!isBlank && edits > saved.current) queue(snapshot());
  }, [edits, isBlank, queue, snapshot]);

  const saveRef = useRef(save);
  useEffect(() => { saveRef.current = save; }, [save]);
  useEffect(() => {
    if (!edits) return;
    const timer = setTimeout(() => void saveRef.current(), isNew ? 600 : 1200);
    return () => clearTimeout(timer);
  }, [edits, isNew]);

  useEffect(() => {
    const handleBeforeUnload = () => { persistLocally(); };
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') persistLocally();
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('pagehide', handleBeforeUnload);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('pagehide', handleBeforeUnload);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [persistLocally]);

  return {
    saveStatus,
    startedNew,
    isBlank,
    getCreatedId,
    save,
    handleRetry,
    persistLocally,
  };
}
