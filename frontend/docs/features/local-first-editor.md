# Local-First Editor (Yjs + IndexedDB)

## Overview

The journal editor uses a **local-first architecture**: every keystroke is immediately persisted to IndexedDB via [Yjs](https://yjs.dev) shared data types and [y-indexeddb](https://github.com/yjs/y-indexeddb). Backend synchronization is an asynchronous background process independent of the editing lifecycle.

The editor keeps a single live document through the first autosave. Changing the storage key must preserve the DOM selection, including a cursor in the middle of a word.

## Architecture

```
User types
     │
     ▼
  Tiptap Editor (@tiptap/react + @tiptap/extension-collaboration)
     │
     ▼
  Y.Doc (shared document, one per journal entry)
     │
     ├──► y-indexeddb (IndexedDB persistence — instant, offline)
     │
     └──► React state mirror (title/content for tag parsing)
              │
              ▼
         save() — optional API sync (non-blocking fallback)
```

## Key Files

| File | Role |
|------|------|
| `src/hooks/useJournalDoc.ts` | Manages `Y.Doc` lifecycle + `IndexeddbPersistence` per entry |
| `src/components/journal/JournalPage.tsx` | Navigation, save orchestration and linked conversations |
| `src/hooks/useJournalEditor.ts` | Editor hydration, tags and autocomplete |
| `src/hooks/useJournalAutosave.ts` | Schedules creates and updates, tracks pending creation and skips blank writes |
| `src/components/journal/JournalView.tsx` | Keeps the editor session stable during ID changes and removes discarded entries |
| `src/hooks/useJournalEntries.ts` | CRUD API calls + delegates sync to `syncService.ts` |
| `src/hooks/useBackgroundSync.ts` | Background sync (online/focus listeners, 30s interval) |
| `src/services/syncService.ts` | Offline→online entry sync, draft ID migration |
| `src/utils/offlineStorage.ts` | LocalStorage queue for unsynced backend operations |

## Opening and saving an entry

1. **Write** opens a new editor session. `useJournalDoc` creates a Y.Doc and waits for its first IndexedDB sync before showing the editor. On opening a saved entry, `JournalPage` can seed missing content from the saved JSON or plain text.
2. Typing updates Yjs locally. `useJournalAutosave` schedules the initial POST after 600 ms of inactivity and subsequent updates after 1200 ms. Leaving a nonempty title field or using in-app navigation can trigger an earlier save.
3. The first save replaces `?entry=new` with the assigned ID. `JournalView` retains the editor session key. `useJournalDoc` binds the existing Y.Doc to the new IndexedDB database. Resetting `isLoaded` here would replace `EditorContent` with the loading indicator and lose focus.
4. The editor seeds content once per editor instance. Applying the first server response to the live editor could restore text that the writer has already erased.

## Write coordination

Opening a saved entry leaves its timestamp and revision alone. The editor serializes saves and sends the last acknowledged revision. A conflict leaves a local draft and surfaces a warning. Automatic merging across devices is unsupported.

A new entry has a stable client ID before its first request. Retrying a timed-out request reuses that ID. An account mismatch stops creation. Acknowledging an older snapshot must preserve later edits, including during draft ID migration.

## Empty entries

An entry is blank when both the title and body contain only whitespace or are empty. A title alone or a single character in the body is enough to save. Blank edits stay local while the writer is editing. Autosave and page-hide handlers skip blank writes to the API and offline queue.

When leaving through **Back to journal**, shell navigation, or browser history, the editor uses the session origin to decide what to do.

| State when leaving | Behavior |
| --- | --- |
| Blank new entry without an ID | Leave silently. If creation is pending, wait for its result. |
| Cleared entry created in this session | Remove the local draft or delete the newly created server entry silently. A late create response must preserve the browser Back destination. |
| Cleared entry opened from the journal | Ask before deleting. **Keep entry** restores the last saved title and body locally. **Delete** removes the entry. |

Losing focus or pressing Escape alone does not delete anything. Closing or reloading the tab can bypass the navigation prompt. The last saved version remains available if the clear was unconfirmed.

## Offline Draft Lifecycle

When creation fails because the network is unavailable, the editor assigns a `draft-` ID and queues a snapshot in localStorage. Background sync retries on window focus, the online event and a 30-second interval. After creation succeeds, `journal:id-migrated` updates the tracked ID. An open draft switches storage using the same editor session as an online first save.

`getJournalDbName` scopes IndexedDB databases to the offline owner and entry ID when the owner is available. The temporary `new` database is removed when its binding is released.

## Regression tests

With the local backend and MongoDB running, run the following from `frontend/`.

```sh
npm run test:e2e -- local-first.spec.ts journals.spec.ts
```

- [Local-first tests](../../e2e/local-first.spec.ts) continue typing without clicking again after ID assignment. They check focus, insertion position and the text returned by the server.
- [Journal tests](../../e2e/journals.spec.ts) cover whitespace, title-only entries, clearing after autosave, browser Back during a delayed POST, reload and both choices for a cleared existing entry.

## Dual Persistence Considerations

Two persistence layers coexist:

| Layer | Storage | Purpose |
|-------|---------|---------|
| Y.Doc + y-indexeddb | IndexedDB | Editor source of truth — survives tab close, refresh, crash |
| `offlineStorage.ts` | localStorage | Queue of operations pending backend sync — allows retry logic |

The Y.Doc is always the canonical source for the editor. LocalStorage is only a sync queue. If they diverge (e.g., React state mirror lags Y.Doc by one keystroke), the next background sync sends the localStorage snapshot, which is typically identical.

## Future Considerations

- **Multi-tab**: Yjs + y-indexeddb supports shared workers for cross-tab sync.
- **Collaboration**: Yjs has built-in CRDT-based networking (y-websocket, y-webrtc).
- **Offline-first**: The architecture already works fully offline. Future features like attachment storage can follow the same pattern.
- **Migration**: Existing entries created before this feature are plain text in MongoDB. On first edit, Tiptap treats them as text and wraps them in `<p>` tags. Content is preserved on round-trip.
