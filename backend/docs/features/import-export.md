# Import & Export `[G-20]` `[G-21]`

Note import lets writers bring existing journals and notes into **makth** with their original dates, tags, and formatting intact while keeping Echo quiet. Data export gives writers complete, portable copies of their entries, tags, conversations, and patterns in both human-readable Markdown and lossless JSON.

Both capabilities are enabled in [`frontend/src/config/features.ts`](../../../frontend/src/config/features.ts) (`noteImport: true`, `dataExport: true`).

---

## What the writer sees

### First-run & Settings import
1. **Empty timeline (`JournalTimeline`):** When a writer has zero entries and no active search filter, the timeline offers **Start writing** alongside **Bring your notes**.
2. **Settings → Your writing → Import notes:** Available anytime after onboarding to bring additional archives or notes.
3. **Preview before committing (`ImportModal`):**
   - Writers can drag and drop files, pick individual files / `.zip` archives, or choose a folder (`webkitdirectory`).
   - Large `.zip` archives are unpacked in-browser to drop binary media before upload, then analyzed via a server `dry_run=true` preview.
   - The preview displays detected source format(s), entry count ready to import, undated count (entries that fell back to today), duplicate count already in the archive, skipped non-text attachments, and optional toggles when relevant (**Include Notion CSV database tables**, **Skip archived Google Keep notes**).
4. **Batched progress & completion:** Commits upload in bounded batches with `<WaitMark />` status, invalidate `['journals']` and `['tags']` caches, and populate the chronological timeline immediately.

### Settings export
1. **Settings → Your writing → Export your data:** Provides two direct downloads:
   - **Markdown archive (.zip)**
   - **JSON backup (.json)**
2. **Pre-export offline sync:** Before requesting the server archive, `exportArchive()` checks [`offlineStorage.ts`](../../../frontend/src/utils/offlineStorage.ts) and runs `syncUnsyncedEntries()` if online. If offline drafts or conflicts remain unsynced on the device, the UI warns the writer transparently while still delivering the server archive.

---

## Import architecture & source formats

```
Browser (zipReader.ts + portabilityService.ts)
  ├── Unpacks .zip via native DecompressionStream('deflate-raw')
  ├── Skips binary media & system clutter (.DS_Store, __MACOSX/, .obsidian/)
  └── Sends <= 4 MB / <= 80-file multipart batches + file_mtimes
           │
           ▼  POST /api/v0/journals/import
Backend (app/portability/)
  ├── zip_guard.py        → safe path sanitization, 30 MB / 2,000-file ZIP bounds
  ├── adapters.py         → detects format & produces NormalizedEntry items
  ├── date_extractor.py   → 6-level UTC timestamp resolution
  ├── tiptap_codec.py     → Markdown → StarterKit Tiptap AST (+ split > 50k chars)
  └── facade.py           → client_id dedup, DB create, single Tag/Memory update
```

### Supported formats (`adapters.py`)

| Source | Accepted Input | Adapter Behavior |
|---|---|---|
| **Markdown & Plain Text** | `.md`, `.markdown`, `.txt` (standalone, folder, or `.zip`) | Parses YAML frontmatter (`title`, `tags`, dates), extracts inline `#hashtags` outside code blocks/headings, converts Markdown via `markdown-it-py`, unwraps Obsidian `[[wikilinks]]`, and preserves `![[embeds]]` / images as `[Attachment: ...]`. |
| **Notion** | `.zip` (Markdown & CSV) or `.md` | Strips Notion's trailing 32-character hex page IDs (`Page Name <32hex>.md`) from filenames/titles, skips binary asset folders, and ignores `.csv` database tables by default unless `include_notion_csv=True`. |
| **Google Keep (Takeout)** | `.json` or Takeout `.zip` (`Takeout/Keep/*.json`) | Reads `title`, `textContent`, `listContent` checklists (`- [x]` / `- [ ]`), `labels` → sanitized tags, `createdTimestampUsec`, and `attachments`. Ignores companion `.html` files and trashed notes (`isTrashed: true`); optionally skips archived notes when `skip_archived=True`. |
| **Day One** | `Journal.json` or `.zip` | Reads `entries[]`, preserves `creationDate` / `modifiedDate` and `tags`, uses `uuid` as `import:dayone:<uuid>`, unescapes Day One punctuation (`\.`, `\-`, `\!`), and replaces `dayone-moment://` media references with `[Attachment: photo]`. |
| **makth Backup** | Exported `.json` (`app: "makth"`) | Restores `content_json` losslessly alongside `title`, `tags`, `created_at`, `updated_at`, and `import:makth:<id>` deduplication. |

### Date extraction priority (`date_extractor.py`)

Timestamps normalize to UTC (`1990 <= year <= 2100`) in this order:
1. **Structured metadata** (`createdTimestampUsec`, `creationDate`, `created_at`)
2. **YAML frontmatter** (`created_at`, `created`, `creation_date`, `date`, `timestamp`, `updated_at`)
3. **Filename date pattern** (`YYYY-MM-DD`, `YYYY_MM_DD`, `YYYYMMDD`, or month-name dates like `March 5, 2024`, after stripping Notion 32-hex suffixes; leading date prefixes are also trimmed from fallback titles)
4. **First-line / heading date** (`# 2024-03-15`, when unambiguous)
5. **File modified timestamp** (browser `File.lastModified` passed via `file_mtimes` or ZIP entry `date_time`)
6. **Fallback now** (current UTC time, flagged as `date_source="fallback_now"` in preview)

### Tiptap AST normalization, splitting & tags

- **Strict editor schema (`tiptap_codec.py`):** `markdown_to_tiptap()` emits only nodes and marks supported by [`useJournalEditor.ts`](../../../frontend/src/hooks/useJournalEditor.ts): `doc`, `paragraph`, `heading` (levels 1–3; H4–H6 clamped to 3), `blockquote`, `bulletList`, `orderedList`, `listItem`, `codeBlock`, `horizontalRule`, `hardBreak`, `text`, and marks `bold`, `italic`, `strike`, `code`, `link` (allowing only `http://`, `https://`, and `mailto:`). Unsupported structures degrade cleanly (GFM tables → `col1 | col2` paragraphs; task items → `[x] ` / `[ ] ` list items; images → `[Attachment: ...]`).
- **Echo & Patterns alignment:** `content_text` is always derived via [`extract_text_from_tiptap_json`](../../app/journals/utils/tiptap_parser.py), ensuring [`eligible()`](../../app/echo/passages.py) and Patterns excerpt verification match block text sequentially.
- **No silent skips for long notes:** Notes exceeding [`JournalModuleConfig.max_content_length`](../../app/journals/config.py) (`50,000` characters) are automatically split at block boundaries (or word boundaries for monolithic paragraphs) into `(Part 1)`, `(Part 2)`, ... sharing the same `created_at` and `tags` with distinct deterministic `client_id`s (`:p1`, `:p2`).
- **Tag normalization:** Nested `/` separators and whitespace become `-`, unsupported characters are stripped against [`valid_tag_characters`](../../app/journals/utils/tag_names.py) while preserving Persian half-spaces (`\u200c`) and combining marks, tags are capped at 20 per entry × 50 chars, and `TagRepository.reconcile()` runs **once** per import batch.
- **Idempotency & quiet background behavior:** Deterministic `client_id` values (`import:<source>:<digest>`, `import:dayone:<uuid>`, `import:makth:<id>`) prevent duplicate entries across retries or re-imports. Bulk import **never** calls `Echo.request()`, avoiding Echo card floods; opted-in accounts receive quiet vector backfill from [`Engine.reconcile`](../../app/echo/engine.py). Memory updates coalesce via a single `schedule_update()` call when `created_count > 0`.

### Upload & ZIP security

- **Browser ZIP pre-filter ([`zipReader.ts`](../../../frontend/src/utils/zipReader.ts)):** Uses native `DecompressionStream('deflate-raw')` (with stored method `0` support) to read ZIP Central Directories, skip media files (`.png`, `.jpg`, `.mp4`, `.pdf`, etc.) before decompression, and chunk uploads into `<= 4 MB` / `<= 80`-file batches so large Takeout or Notion archives stay well within Nginx's `client_max_body_size 10m` and `proxy_read_timeout 60s`.
- **Server guards (`zip_guard.py` & `routes.py`):** Enforces a `10 MB` / `500`-file cap per HTTP batch, rejects absolute paths and `..` traversal, ignores system clutter (`__MACOSX/`, `.obsidian/`, `.git/`, `.DS_Store`), and bounds ZIP extraction to `2,000` text files and `30 MB` actual uncompressed bytes read.

---

## Export formats & privacy scope

### 1. Markdown archive (`GET /api/v0/export?format=markdown`)
Returns `makth-export-YYYY-MM-DD.zip` containing:
- `README.md` — archive summary, export timestamp, and counts.
- `entries/YYYY-MM-DD - <slug> (<short_id>).md` — YAML frontmatter (`id`, `title`, `created_at`, `updated_at`, `tags`) + GFM Markdown serialized from `content_json` via `tiptap_to_markdown()` (falling back to `content_text`).
- `conversations/YYYY-MM-DD - <slug> (<short_id>).md` — YAML frontmatter (`id`, `title`, `context_type`, `linked_entry_id`, `source_title`, `source_date`, `created_at`, `updated_at`), optional anchored `> source_quote`, and `**You:**` / `**makth:**` message blocks.

### 2. Lossless JSON backup (`GET /api/v0/export?format=json`)
Returns `makth-export-YYYY-MM-DD.json` matching `ExportJsonBundle` (`schema_version: "1.0"`, `app: "makth"`, `exported_at`):
- `account`: `id`, `email`, `created_at`, `preferences`
- `entries`: `id`, `title`, `content_json`, `content_text`, `word_count`, `tags`, `created_at`, `updated_at`
- `chats`: `id`, `title`, `context_type`, `linked_entry_id`, `source_title`, `source_quote`, `source_date`, `messages`, `created_at`, `updated_at`
- `patterns`: `description`, `evidence`, `source_excerpts` (from `UserModel`)

**Excluded for security and hygiene:** `hashed_password`, `verification_token`, `google_id`, `RefreshToken` session records, `echo_vectors`, and internal `rumination_index` heuristics are never exported.

---

## HTTP API

All routes require an authenticated `HttpOnly` `access_token` cookie (`get_current_user`) and are mounted under `/api/v0` (with `portability_router` registered before `journals_router` so `/journals/import` resolves ahead of `/journals/{journal_id}`).

### `POST /api/v0/journals/import`
- **Rate limit:** `20/minute` per user
- **Content-Type:** `multipart/form-data`
  - `files`: one or more `.md`, `.markdown`, `.txt`, `.json`, `.csv`, or `.zip` files
  - `dry_run`: `bool` (`false`)
  - `include_notion_csv`: `bool` (`false`)
  - `skip_archived`: `bool` (`false`)
  - `file_mtimes`: optional JSON object mapping filename → epoch milliseconds
- **Response (`ImportResponse`):** `dry_run`, `detected_sources`, `total_files`, `created_count`, `skipped_duplicate_count`, `skipped_empty_count`, `failed_count`, `items[]`.

### `GET /api/v0/export?format=markdown|json`
- **Rate limit:** `5/minute` per user
- **Response:** `application/zip` or `application/json; charset=utf-8` with `Content-Disposition: attachment; filename="makth-export-YYYY-MM-DD.<ext>"` (exposed via `CORSMiddleware`) and `Cache-Control: no-store`.

---

## Key files & verification

- **Backend:** [`app/portability/schemas.py`](../../app/portability/schemas.py), [`tiptap_codec.py`](../../app/portability/tiptap_codec.py), [`date_extractor.py`](../../app/portability/date_extractor.py), [`adapters.py`](../../app/portability/adapters.py), [`zip_guard.py`](../../app/portability/zip_guard.py), [`facade.py`](../../app/portability/facade.py), [`deps.py`](../../app/portability/deps.py), [`routes.py`](../../app/portability/routes.py), [`app/journals/db/repository.py`](../../app/journals/db/repository.py), [`app/main.py`](../../app/main.py).
- **Frontend:** [`src/utils/zipReader.ts`](../../../frontend/src/utils/zipReader.ts), [`src/utils/api.ts`](../../../frontend/src/utils/api.ts), [`src/services/portabilityService.ts`](../../../frontend/src/services/portabilityService.ts), [`src/components/settings/ImportModal.tsx`](../../../frontend/src/components/settings/ImportModal.tsx), [`SettingsView.tsx`](../../../frontend/src/components/settings/SettingsView.tsx), [`JournalTimeline.tsx`](../../../frontend/src/components/journal/JournalTimeline.tsx), [`JournalView.tsx`](../../../frontend/src/components/journal/JournalView.tsx), [`src/config/features.ts`](../../../frontend/src/config/features.ts).

```bash
# Backend portability unit & E2E tests (requires local MongoDB)
cd backend && uv run pytest tests/portability/ -v

# Frontend unit & component tests
cd frontend && npm test -- src/utils/__tests__/zipReader.test.ts src/services/__tests__/portabilityService.test.ts src/components/settings/__tests__/SettingsPortability.test.tsx

# Playwright E2E (with backend + MongoDB running)
cd frontend && npx playwright test e2e/portability.spec.ts
```
