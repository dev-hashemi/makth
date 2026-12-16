import { toast } from 'sonner';
import i18n from '@/i18n';
import { api, ApiError } from '@utils/api';
import { journalResponseSchema } from '@/types/schemas';
import { JOURNAL_TITLE_MAX_LENGTH, type JournalEntry } from '@/types';
import { deleteJournalIndexedDb, getJournalDbName, getOfflineOwner, getUnsyncedEntries, removeUnsyncedEntry, saveUnsyncedEntry } from '@utils/offlineStorage';
import { getAuthSession, isCurrentAuthSession } from '@utils/authSession';

export function journalPayload(entry: Partial<JournalEntry>) {
  return {
    title: entry.title?.trim().replace(/[\r\n]+/g, ' ').slice(0, JOURNAL_TITLE_MAX_LENGTH),
    content_json: entry.content_json ?? (entry.content === undefined ? undefined : {
      type: 'doc',
      content: entry.content ? [{ type: 'paragraph', content: [{ type: 'text', text: entry.content }] }] : [],
    }),
    tags: entry.tags,
    created_at: entry.created_at,
  };
}

const globalInFlight = new Set<string>();

export async function syncUnsyncedEntries(
  onIdMigrate?: (oldId: string | number, newId: string | number) => void,
  onSyncComplete?: () => void,
  owner = getOfflineOwner(),
): Promise<void> {
  const session = getAuthSession();
  if (session.generation === 0 && !document.cookie.includes('session_exists=true')) return;

  const unsynced = getUnsyncedEntries();
  const ids = Object.keys(unsynced);
  if (ids.length === 0) return;

  for (const id of ids) {
    if (!isCurrentAuthSession(session) || owner !== getOfflineOwner()) return;
    if (globalInFlight.has(id.toString())) continue;
    const entry = getUnsyncedEntries()[id];
    if (!entry) continue;
    globalInFlight.add(id.toString());
    try {
      const draft = id.startsWith('draft-');
      const payload = journalPayload(entry);
      let result = draft
        ? await api.post('/journals', { ...payload, client_id: id, expected_owner: owner }, journalResponseSchema)
        : await api.put('/journals/' + id, { ...payload, revision: entry.revision ?? 0 }, journalResponseSchema);
      if (!isCurrentAuthSession(session) || owner !== getOfflineOwner()) return;
      // The first POST may have succeeded before an offline writer revised the draft.
      if (draft && result.revision !== undefined && (
        result.title !== payload.title?.replace(/\s+/g, ' ') ||
        JSON.stringify(result.content_json) !== JSON.stringify(payload.content_json) ||
        JSON.stringify(result.tags) !== JSON.stringify(payload.tags)
      )) {
        result = await api.put('/journals/' + result.id, { ...payload, revision: 0 }, journalResponseSchema);
        if (!isCurrentAuthSession(session) || owner !== getOfflineOwner()) return;
      }
      const latest = getUnsyncedEntries()[id];
      if (!latest) continue;
      const changed = JSON.stringify(latest) !== JSON.stringify(entry);
      if (changed && !saveUnsyncedEntry({ ...latest, id: result.id, revision: result.revision })) continue;
      if (draft || !changed) removeUnsyncedEntry(id);
      if (draft) {
        deleteJournalIndexedDb(getJournalDbName(id));
        onIdMigrate?.(id, result.id);
      }
      window.dispatchEvent(new CustomEvent('journal:synced', { detail: result }));
    } catch (error) {
      if (error instanceof ApiError && error.status === 409 && isCurrentAuthSession(session)) {
        toast.error(i18n.t('Entry changed elsewhere. Your local draft is still on this device.'), { id: 'journal-conflict-' + id });
      }
      console.warn('Journal sync deferred');
    } finally {
      globalInFlight.delete(id.toString());
    }
  }
  onSyncComplete?.();
}
