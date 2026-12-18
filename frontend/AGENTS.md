# makth — Frontend

React 18 SPA with TypeScript, Vite, Tailwind CSS, TanStack Query, Playwright.

## Commands (run from `frontend/`)
- `npm install` — install dependencies
- `npm run dev` — Vite dev server (port 5173, HMR)
- `npm run build` — type-check + production build
- `npm test` — Vitest unit & component tests (fast in-memory execution)
- `npm run test:e2e` — Playwright E2E tests (parallel multi-worker browser tests, uses system Chrome)
- `npm run lint` — ESLint (zero warnings policy)

## Non-obvious tooling
- Path aliases: import via `@/`, `@components/`, `@hooks/`, etc.
- No routing library — single-page app with conditional rendering on `activeView`. Implemented a custom `useRouter` hook that synchronizes navigation state with URL query parameters and HTML5 history events (`popstate`) to enable browser/mobile back-button navigation and reload preservation.
- Zod v4 for API response validation (in `utils/api.ts`)
- `PastConversationsView` always mounted (CSS `hidden` class) alongside inline `AnchoredChatPanel` instances on Journal and Patterns. Open history through Settings.
- Styling uses CSS custom properties in `src/styles/tokens.css` + `src/styles/tokens-fa.css` (`:root[data-lang="fa"]`), self-hosted `@fontsource/instrument-sans`, `@fontsource/quicksand` & `@fontsource/vazirmatn`, Tailwind selector `darkMode: ['selector', '[data-mode="dark"]']`, and custom token keys (`paper`, `panel`, `ink`, `muted-ink`, `brand`, `brand-text`, `line`, `control`)

## Architecture
- **Feature-based components:** `auth/`, `journal/`, `discoveries/` ("Patterns"), `chat/`, `settings/`, `admin/`, `landing/`, `layout/`, `common/`
- **No router:** `App.tsx` renders the active view (values: `journal`, `discoveries` ("Patterns"), `chat` ("Past conversations"), `settings`, `admin`, `feedback`) based on query parameters parsed by the `useRouter` hook, making the URL the single source of truth.
- **Navigation & quiet writing shell:** `AppShell.tsx` (`>= 900px` collapsible `220px` start-edge rail with `Cmd/Ctrl + \` toggle and `900–1119px` auto-hide during open chat, `< 900px` bottom bar via `useIsDesktop`) + `ShellContext` / `useDesktopPanelLayout` (`writingActive` fade-in-place chrome, `registerBeforeLeave` save-flush hook before view transitions or creating a new entry, persisted sidebar collapse & chat panel width).
- **State:** AuthContext (global auth), ThemeContext (light/dark/system, S/M/L/XL size, `language` `en`/`fa`, `calendar` `persian`/`gregory`, syncing `<html lang dir data-lang data-mode>`, `document.title`, and `i18next` via `useLayoutEffect` without reload; inline `index.html` pre-paint bootstrap; accent/fontStyle fields retained on API schema but fixed in v2), ShellContext (quiet chrome & navigation save guard), TanStack React Query (server data), local state for ephemeral UI, useRouter (navigation)
- **Internationalization (`en` / `fa`, RTL):** `src/i18n/index.ts` configures `react-i18next` (`keySeparator: false`, `nsSeparator: false`, `{...}` interpolation, typographic apostrophe lookup fallback) with catalogs in `src/locales/`. User-written prose (entries, chat messages, quotes, tags) preserves its own language and uses `unicode-bidi: plaintext; text-align: start`. `src/utils/localeFormat.ts` wraps `Intl.DateTimeFormat` (`en-GB`, `fa-IR-u-ca-{persian,gregory}` with noon-UTC for `YYYY-MM-DD`) and `Intl.NumberFormat`; `src/utils/searchNormalize.ts` & `components/journal/dateUtils.ts` handle bilingual normalized search and highlight ranges.
- **SSE chat streaming & anchored threads:** `useChatStream` hook manages streaming state via `fetch()` + `ReadableStream` (`openAnchoredChat()` sets the anchor quietly without an automatic LLM call; `requestOpening()` triggers an optional `open_anchored=true` reflection on explicit user click; `sendMessage()` initiates on first message), with `AbortController` for cancellation and `ChatAnchor` metadata (`linked_entry_id`, `context_type`, `source_*`). `AnchoredChatPanel` opens as a resizable desktop split pane (`380px` default, `300px–580px` clamped to preserve center measure) or `78dvh` mobile bottom sheet beside `JournalPage` and `DiscoveriesView`, with `"Anything you want to keep?"` takeaway entry creation on close; `PastConversationsView` stays mounted for `Settings > Past conversations`.
- Keep landing and privacy copy consistent about browser storage, server sync and third-party AI processing. Verify provider data policies before promising training or retention limits. Only advertise available features.
- **Crawlability & share metadata (`seo/`):** `seo/plugin.ts` injects Open Graph/Twitter image tags, `SoftwareApplication` JSON-LD, and (only when `VITE_SITE_URL` is set) canonical URLs, `og:url`, `sitemap.xml`, and `robots.txt` `Sitemap:` at build time; it also emits `privacy/index.html` from `seo/privacyPage.ts` (keep aligned with `PrivacyModal.tsx`). `index.html` keeps static fallback markup inside `#root` for non-JS crawlers while preserving the `makth` / `مکث` runtime title sync in `ThemeContext.tsx`. Increment `og-image-v2.png` suffix if replaced (`1y immutable` cache).
- **Feature flags:** Pending capabilities (`accountDeletion`) and active/gated features (`echo`, `noteImport`, `dataExport`) are configured in `src/config/features.ts`. Import strips binary media client-side via `utils/zipReader.ts` (`DecompressionStream`) before batching to `POST /api/v0/journals/import`; export flushes unsynced local entries before downloading from `GET /api/v0/export`.
- [G-20] `VITE_ECHO_ENABLED=true` exposes opt-in Echo. Evaluate after a confirmed save on leaving writing mode. Keep Groq and OpenRouter selector disclosures in sync between Settings and Privacy. Preserve the `echoSource` blockquote attribute on follow-ups. If an overlapping save changes the timestamp, only retry after verifying the identical document. The Echo workflow exercises all four card actions against `tests.echo_server` with synthetic model results.
- **Hashtags** use `tagPrefix` for completion and `journalSearch` for exact AND filters in both local results and the API. Keep Markdown headings, code blocks, Unicode, and saved tags absent from prose intact.
- **Chat edits** use the last writer index in the full conversation. Keep the previous messages until SSE completion so a failed attempt can be retried. A stale response requires reopening the thread. Retain ordinary messages acknowledged with `saved: true` and reuse the message ID when retrying.
- Each account owns a separate React Query client. Pass the expected account on journal creation and a stable draft ID on retry. Send the original revision on edits. Keep newer queued snapshots when an older request finishes.
- Password recovery is unavailable. Keep the login action hidden until a complete reset flow exists.
- **Offline/Sync:** Keystrokes are instantly persisted locally to IndexedDB via Yjs + `y-indexeddb` per journal entry, making the local document the source of truth. Unsynced changes (including offline-created drafts starting with `draft-`) are written to `localStorage` and synced to the backend in the background via `useBackgroundSync` hook (online/focus listeners, 30s interval) which calls `syncService.syncUnsyncedEntries()` to map draft IDs to MongoDB ObjectIds.
- Keep the editor mounted during first save and offline draft sync. `useJournalDoc` gates rendering only on initial hydration of the current Y.Doc. Changing its IndexedDB binding must preserve focus and selection.
- Blank titles and bodies together must never overwrite an entry via autosave or offline sync. On leaving, silently discard only entries created in that editor session. Offer Keep entry or Delete for a cleared existing entry.
- **Tiptap Rich Text Editor:** Journal editing powered by Tiptap v3 (`useEditor`), synchronized with Yjs collaboration document (`ydoc`). Floating contextual bubble menu (`EditorBubbleMenu.tsx`) built with `@tiptap/extension-bubble-menu` and `@tiptap/extension-link`. Transmits `content_json` AST subdocuments to API endpoints. Supports multi-mime HTML/plain text clipboard copying (`ClipboardItem`).
- **Barrel exports:** each component directory has `index.ts`

## Error monitoring (Sentry)
- DSN configured via `VITE_SENTRY_DSN` env var (optional — if empty, Sentry is a no-op)
- Replay and automatic browser instrumentation are disabled. Strip exception values, request metadata, breadcrumbs and extra fields before sending.
- `Sentry.ErrorBoundary` wraps the app root with a fallback UI and automatic error reporting
- `useBackendHealth` hook in `src/hooks/useBackendHealth.ts` — polls `/health` every 60s with exponential backoff, reports healthy→unhealthy/critical transitions to Sentry
- `src/utils/api.ts` enhanced with Sentry event capture on:
  - **Network errors** (`TypeError: Failed to fetch`) — tagged as `error_type: network` with a coarse endpoint category
  - **5xx responses** — tagged with endpoint, status code, method
  - **3+ consecutive failures** — triggers a `backend_unreachable` event
  - **Slow responses** (>5s) — breadcrumb added
- SSE stream errors are surfaced in the chat UI via `chatReducer` (`STREAM_ERROR`), but are **not** Sentry-instrumented — `useChatStream` does not import Sentry
- All events tagged with `endpoint`, `status_code`, `consecutive_failures`, `is_authenticated`

## UX principles
- **Mobile-first:** design for phone screens first, then enhance for desktop
- [G-20] Echo shows the writer's words first. Keep “Why this Echo?” collapsed for each new card and omit it when the API returns no observation. The Echo explanations switch is independent of the main opt-in.

## Key conventions
- **Imports:** path aliases over relative; external first, local second
- **Components:** arrow functions, destructured inline props
- **CSS:** Tailwind utility classes only (no CSS modules or styled-components). Always use logical directional classes/properties (`ms-`, `me-`, `ps-`, `pe-`, `start-`, `end-`, `text-start`, `text-end`, `rtl:rotate-180`) instead of physical `left`/`right` equivalents so LTR and RTL mirror cleanly.
- **Types:** TypeScript interfaces in domain files (`auth.ts`, `admin.ts`, `feedback.ts`, `chat.ts`, `schemas.ts`) centrally re-exported via `types/index.ts`, type aliases for unions, Zod schemas for API validation.

## Testing strategy
- **Unit & Component Testing (Vitest):** Run with `npm test`. Uses `@testing-library/react` + `jsdom`. Includes `src/i18n/__tests__/i18nIntegrity.test.ts` (TypeScript-AST guard against unlocalized JSX text/attributes, missing `fa` keys, and template placeholder parity) and `src/utils/__tests__/localeAndSearch.test.tsx`.
- **E2E Integration Testing (Playwright):** Run with `npm run test:e2e` (against backend with `USE_MOCK_LLM=true EMAIL_VERIFICATION_REQUIRED=false RATE_LIMIT_ENABLED=false` so parallel workers do not hit LLM provider TPM limits). Uses system Chrome (`channel: 'chrome'`) with parallel workers (`fullyParallel: true`), including `e2e/i18n-fa.spec.ts` for Persian/RTL verification.
- **E2E conventions:** No test IDs — select via user-visible text, aria-labels, or semantic roles. Auth helpers available in `e2e/fixtures.ts` (`createUser()`, `loginAsUser()`). Always seed auth cookies in context before `page.goto('/')` to avoid double page reloads.

## Adding a new environment variable

To add a new `VITE_*` env var, update these 3 places:

1. **root `.env.example`** — document the default in the `Frontend (VITE_*)` section (there is no `frontend/.env.example`)
2. **`frontend/Dockerfile`** — add `ARG` + `ENV` line (with a sensible default so local Docker builds still work)
3. **`.github/workflows/deploy-vps.yml`** — add to the `env:` block and as a `--build-arg` in the `docker build` command. If the value is sensitive, reference a GitHub secret.

## Boundaries
- Do NOT add react-router — conditional rendering pattern is intentional
- Do NOT use test IDs in E2E tests — use user-visible selectors
- Do NOT use relative imports like `../../` when `@components/` alias exists

## Reference docs
- `DESIGN.md` — makth v2 design system, CSS tokens, Tailwind mapping, brand geometry, `-v2` static icon cache rules, motion, and feature flags
- `README.md` — setup guide, features overview, user flow, configuration
- `docs/features/` — feature-specific docs (local-first editor and error monitoring)
- `docs/adr/` — architecture decision records
