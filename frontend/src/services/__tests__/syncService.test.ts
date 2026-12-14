import { afterEach, expect, it, vi } from 'vitest';
import { getUnsyncedEntries, saveUnsyncedEntry } from '@utils/offlineStorage';
import { api } from '@utils/api';
import { syncUnsyncedEntries } from '../syncService';

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  document.cookie = 'session_exists=; max-age=0';
});

it('keeps the newer offline edit and advances its base revision when the earlier PUT completes', async () => {
  document.cookie = 'session_exists=true';
  const entry = { id: 'abc', revision: 1, title: '', content: 'first', tags: [], date: '2026-12-14' };
  saveUnsyncedEntry(entry);
  vi.spyOn(api, 'put').mockImplementationOnce(async () => {
    saveUnsyncedEntry({ ...entry, content: 'second' });
    return { id: entry.id, revision: 2 };
  });
  await syncUnsyncedEntries();
  expect(getUnsyncedEntries().abc).toMatchObject({ content: 'second', revision: 2 });
});

it('migrates the latest draft when typing continues during creation', async () => {
  document.cookie = 'session_exists=true';
  const entry = { id: 'draft-1', title: '', content: 'first', tags: [], date: '2026-12-14' };
  saveUnsyncedEntry(entry);
  vi.spyOn(api, 'post').mockImplementationOnce(async () => {
    saveUnsyncedEntry({ ...entry, content: 'second' });
    return {
      id: 'created', revision: 0, title: '', tags: [],
      content_json: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'first' }] }] },
    };
  });
  await syncUnsyncedEntries();
  expect(getUnsyncedEntries()['draft-1']).toBeUndefined();
  expect(getUnsyncedEntries().created).toMatchObject({ content: 'second', revision: 0 });
});
