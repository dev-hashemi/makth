# Architecture Overview

## System Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                         Frontend                            │
│  React + TypeScript + Vite + Tailwind CSS + TanStack Query  │
│  - Context API for auth & theme/locale state (`en` / `fa` RTL)│
│  - Custom hooks + useRouter (URL query params + popstate)   │
│  - Single-page app (conditional views, no react-router)     │
│  - Local-first editor: Yjs + y-indexeddb + Tiptap           │
└──────────────────┬──────────────────────────────────────────┘
                   │ HTTP/JSON + SSE
                   │ HttpOnly Cookie JWT Authentication
┌──────────────────▼──────────────────────────────────────────┐
│                     Backend API                             │
│  FastAPI + Python 3.11+                                     │
│  - RESTful API + SSE streaming (`/api/v0/chat/stream`)      │
│  - HttpOnly dual-token JWT auth + RBAC + slowapi limits     │
│  - Dependency injection pattern (`Depends(...)`)            │
└──────────────────┬──────────────────────────────────────────┘
                   │ Motor (async driver)
                   │ Beanie ODM
┌──────────────────▼──────────────────────────────────────────┐
│                      MongoDB & Redis                        │
│  MongoDB:                                                   │
│  - User documents (credentials, role, preferences)          │
│  - RefreshToken documents (session rotation, TTL index)     │
│  - Journal documents (Tiptap JSON AST, tags, rumination)    │
│  - Tag documents (registry: name, usage_count, color)       │
│  - Chat documents (messages, metadata, linked_entry_id, context_type, source_*) │
│  - UserModel documents (baseline, verified patterns)        │
│  - LLMProvider & Feedback documents                         │
│  Redis:                                                     │
│  - Rate limiting backend & JWT/session-family blacklist     │
└─────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────┐
│                   External Services                         │
│  - LiteLLM Router (OpenRouter / Groq / custom providers)    │
│  - Google OAuth 2.0 & Resend (transactional email)          │
│  - Sentry (error monitoring & performance tracing)          │
└─────────────────────────────────────────────────────────────┘
```

## Backend Layers

### 1. API Layer (`api/routes/`)
- Thin route handlers
- Request/response validation
- HTTP status code mapping
- Delegates to facade layer

### 2. Facade Layer (`facade/`)
- Business logic orchestration
- Coordinates multiple repositories
- Enforces domain rules and ownership checks
- Converts lower-level errors to domain exceptions

### 3. Repository Layer (`db/repository.py`)
- Database operations only
- Uses Beanie ODM
- Translates `PyMongoError` to `RepositoryException` via `repository_errors`
- Returns domain documents/models

### 4. Service Layer (`services/`)
- Cross-cutting concerns
- JWT token management
- Password hashing
- LLM API communication

## Frontend Architecture

### Component Structure
```
App (root)
├── LandingPage (when unauthenticated and not in auth flow)
│   └── LandingWriter (Staircase self-writing animation + sample passages)
├── AuthContainer (when not authenticated, inside AuthShell)
│   ├── LoginPage (email/password + Google OAuth)
│   ├── RegisterPage
│   ├── ForgotPasswordPage
│   └── EmailVerificationPage
└── Authenticated App (when logged in)
    ├── ShellProvider (quiet writing chrome state + before-leave save flush)
    └── AppShell (220px start-edge rail >=900px, bottom bar <900px via useIsDesktop)
        ├── JournalView (activeView === 'journal')
        │   ├── JournalTimeline (month-grouped one-line rows, faint dates, icon search + sort, first-run Bring your notes)
        │   └── JournalPage (Tiptap + Yjs quiet editor, Conversations about this entry, AnchoredChatPanel)
        ├── DiscoveriesView (activeView === 'discoveries', labeled "Patterns")
        │   ├── JourneySection
        │   └── EmergingSection (clickable excerpts + inline AnchoredChatPanel)
        ├── PastConversationsView (activeView === 'chat', always mounted, hidden when inactive; Settings > Past conversations archive + thread reader)
        ├── SettingsView (activeView === 'settings': Appearance, Your writing > Past conversations / Import notes / Export your data, ActiveSessionsCard, About, Logout)
        ├── AdminView (activeView === 'admin', lazy-loaded; Overview, Users, LLM Providers, Feedback)
        └── FullSurvey (activeView === 'feedback') + ShortSurvey (contextual modal)
```

### State Management
- **Global State**: `AuthContext` (user, login, logout), `ThemeContext` (mode, writing size — v2 keeps light/dark/system + `S/M/L/XL`, retaining legacy schema fields on API), `ShellContext` (quiet writing chrome + `registerBeforeLeave` flush hook)
- **Feature State**: TanStack React Query (`useJournalEntries`, `useAllTags`) + custom hooks (`useJournalDoc`, `useJournalAutosave`, `useChatStream`, `useRouter`, `useIsDesktop`, `useFeedbackTriggers`, `useBackendHealth`, `useBackgroundSync`, `useLlmProviders`)
  - `useChatStream` manages SSE streaming state (`openAnchoredChat()` + `sendMessage()`), `AbortController` cancellation, `ChatAnchor` metadata, and chat message state
- **Cookies & Local Storage**: Auth tokens (`access_token`, `refresh_token`) are stored in `HttpOnly` cookies (with a non-`HttpOnly` `session_exists` flag cookie); `localStorage` caches theme preferences (`my-inner-pages-theme`) and the user-scoped offline sync queue (`my-inner-pages-unsynced-journals`)
- **Feature flags** in `src/config/features.ts` enable `noteImport` and `dataExport` and gate opt-in `echo` and pending `accountDeletion`.
- **Editor State**: `Y.Doc` per journal entry, persisted to IndexedDB via `y-indexeddb` (local source of truth)

## Data Flow

### Journal Editing Flow
```
Local-first (authoritative):
1. User types → Tiptap Editor → Y.Doc shared types
2. y-indexeddb persists to IndexedDB immediately (local source of truth)
3. Optional: debounced save() → PUT /journals/{id} (best-effort backend sync)

Offline draft:
1. Create fails (offline) → draft-{timestamp} ID generated locally
2. Entry saved to IndexedDB (Y.Doc) + localStorage (sync queue)
3. Background sync (on online/focus/30s polling) → POST /journals → receives real ID
4. URL param swapped → component remounts with real database
```

### Echo [G-20]

Echo is off by default. After opt-in a worker indexes the writer's archive.
Leaving writing mode after a confirmed edit can trigger a search of earlier
entries. The journal polls for a single optional card below the entry or above
the timeline. See the [writer experience and backend flow](../../backend/docs/features/echo.md)
and [evaluation results and next steps](../../backend/docs/features/echo-evaluation.md).

### Import & Export [G-20] [G-21]

1. **Import (`POST /api/v0/journals/import`):** `zipReader.ts` unpacks `.zip` archives in-browser using `DecompressionStream('deflate-raw')`, skips binary media, and sends `<= 4 MB` batches for `dry_run` preview and commit. `app/portability/adapters.py` parses Markdown/TXT, Notion, Google Keep Takeout JSON, Day One JSON, and makth JSON into `StarterKit`-safe Tiptap ASTs, extracts dates deterministically, splits entries exceeding 50,000 characters, deduplicates via `client_id`, reconciles tags once, and avoids queueing `echo_jobs`.
2. **Export (`GET /api/v0/export?format=markdown|json`):** Flushes unsynced local drafts when online, then downloads either a readable Markdown `.zip` (`entries/` + `conversations/`) or a lossless `.json` bundle (`entries`, `chats`, `patterns`, safe account metadata). See [Import & Export](../../backend/docs/features/import-export.md).

### Background Sync Flow
```
App.tsx monitors:
- navigator.onLine event
- window focus event
- 30-second polling interval (setInterval) — retries pending syncs periodically

When triggered:
1. Reads unsynced entries from localStorage
2. For draft- entries: POST /journals (create on backend)
3. For existing entries: PUT /journals/{id} (update on backend)
4. On success: dispatch journal:id-migrated event, remove from localStorage
5. On failure: log error, retry on next cycle
```

### Tag Flow

The editor extracts hashtags and preserves existing explicit tags. The suggestion list combines registry counts with tags from loaded entries and offline drafts. Search sends text as `q`, repeated `tags` values and `tag_mode=and`. Local filtering uses the same query and can also match displayed dates.

### Preferences Flow
```
1. User changes setting → ThemeContext setter
2. localStorage updated immediately (instant response)
3. Debounced (400ms) PUT /auth/me/preferences → Backend
4. Backend → Route validates → Facade merges → Repository $set
5. On page load: GET /auth/me returns preferences
6. ThemeContext merges server preferences with local cache
```

### Anchored Conversations & Past Conversations Flow
```
1. User clicks "Explore in chat" on a journal entry (or a Patterns observation card)
2. AnchoredChatPanel opens as a 380px right pane (>=900px) or 78dvh bottom sheet (<900px) with the source passage pinned ("You wrote, ...")
3. useChatStream.openAnchoredChat() posts POST /api/v0/chat/stream with open_anchored=true and anchor metadata (linked_entry_id, context_type, source_title, source_quote, source_date)
4. Backend omits UserModel baseline trait injection while anchored and streams an opening assistant question without inserting a fake user message
5. The app sends the displayed message count. Ordinary sends persist before acknowledgement. A retry reuses the same message ID to avoid duplicating the writer’s words. Corrections supply the original text and latest writer index and replace the prior turn only after a complete reply. After >=6 messages, a soft notice suggests pausing.
6. Closing after user replies prompts "Anything you want to keep?" -> saving creates a user-only follow-up journal entry linked cleanly in the timeline
7. Threads linked to an entry appear under "Conversations about this entry" on JournalPage (GET /chats?linked_entry_id=...); all threads remain browsable and deletable in Settings > Past conversations (PastConversationsView, ?view=chat)
```

## Key Design Patterns

### Dependency Injection (Backend)
```python
# Routes declare dependencies via Depends()
@router.post("/journals")
async def create_journal(
    request: CreateJournalRequest,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_current_user),
    facade: JournalFacade = Depends(get_journal_facade),
):
    # Dependencies automatically injected
    return await facade.create_journal(...)
```

### Database Client Lifecycle (Backend)
- The ASGI `lifespan` owns the `AsyncIOMotorClient` via `database_connection(settings)`, initializes Beanie models via `init_database()`, and closes the client on shutdown (`Depends(get_client)` provides raw client access)
- Asynchronous Beanie / Motor queries scoped by `user_id` at the repository layer

### Context + Hooks (Frontend)
```typescript
// AuthContext provides global auth state
const { user, login, logout } = useAuth();

// Custom hooks encapsulate feature logic
const { entries, addEntry, updateEntry } = useJournalEntries();
```

## Security Model

### Authentication
- Bcrypt password hashing (salt rounds: 12)
- **Dual-Token Architecture**:
  - **Access Token (`access_token`)**: Short-lived (15 min) JWT stored in `HttpOnly` cookie scoped to `/api/v0`
  - **Refresh Token (`refresh_token`)**: Long-lived (30 days) hashed token stored in MongoDB and `HttpOnly` cookie scoped strictly to `/api/v0/auth/refresh`
- **Refresh Token Rotation (RTR)**: Each refresh generates a new refresh token and revokes the old one within the same session `family_id`
- **Reuse Attack Mitigation**: Reusing a revoked refresh token triggers immediate family revocation across all tokens in that session
- **MongoDB TTL Index**: Automatically purges expired session records from the database

### Authorization
- User ID embedded in JWT token
- All journal operations scoped to user
- Repository layer enforces user ownership
- No cross-user data access

### Data Protection
- No sensitive data in logs
- CORS origins configured via `CORS_ALLOWED_ORIGINS` (defaults to `http://localhost:5173`)
- Environment variables for secrets
- MongoDB connection string not exposed

## Scalability Considerations

### Current Scale (MVP)
- Single MongoDB instance + Redis instance
- Stateless FastAPI backend (horizontal scaling ready)
- Static frontend (CDN-ready)
- Suitable for: 100s-1000s users

### Future Scaling
- **Database**: MongoDB sharding by user_id
- **Backend**: Load balancer + multiple instances
- **Caching**: Redis for session/token cache
- **Storage**: S3 for media attachments
- **AI**: Queue system for async reflections

## Technology Choices Rationale

### Why FastAPI?
- Async/await native support
- Automatic OpenAPI documentation
- Built-in validation with Pydantic
- High performance

### Why MongoDB?
- Flexible schema for evolving journal structure
- Native array support (tags)
- Good for document-based data
- Easy aggregation for AI context

### Why Yjs for Editor State?
- CRDT-based conflict resolution (future multi-tab/collaboration)
- Official Tiptap integration via `@tiptap/extension-collaboration`
- Offline-first: persists to IndexedDB via y-indexeddb
- No custom sync protocol needed — Y.Doc is the single source of truth

### Why React without Router?
- Lightweight single-page conditional rendering without heavy router dependencies
- Custom `useRouter` hook synchronizes navigation state with URL query parameters (`?view=...`) and HTML5 `popstate` history events for browser/mobile back-button support and reload preservation
- Single source of truth for navigation state
- Reduced bundle size and faster initial load

### Why uv for Python?
- 10-100x faster than pip
- Better dependency resolution
- Modern lock file format
- Growing adoption

## Development Workflow

### Local Development
```bash
# Run both backend and frontend from repo root
make run

# Or run separately:
# Backend (from backend/)
uv run fastapi dev app/main.py
# Frontend (from frontend/)
npm run dev

# Full-stack Docker (MongoDB, Redis, backend, frontend)
docker compose up
```

### Testing
```bash
# Backend unit/integration/E2E tests (from backend/)
uv run pytest

# Frontend unit tests (from frontend/)
npm test

# Frontend E2E tests with Playwright (from frontend/)
npm run test:e2e
```

### Deployment
```bash
# Local full stack
docker compose up

# Production (VPS via .github/workflows/deploy-vps.yml)
# - Frontend: static Vite bundle served by host nginx from /srv/frontend/current/
# - Backend: blue/green Docker containers behind nginx backend upstream
# - MongoDB: single container via docker compose up -d mongodb --no-build
```
