# makth - Frontend

React + TypeScript journaling app (`makth`, `مکث`) with local-first Tiptap/Yjs editing, passage-anchored AI conversations, and recurring pattern detection.

## Quick Start

```bash
npm install
npm run dev
```

## Structure

```
src/
├── assets/brand/      # Outlined makth SVG marks & lockups
├── components/
│   ├── landing/       # LandingPage, LandingWriter (Staircase self-writing demo)
│   ├── auth/          # AuthShell, LoginPage, RegisterPage, ForgotPasswordPage, EmailVerificationPage
│   ├── journal/       # JournalView, JournalPage (quiet mode), JournalTimeline, EditorBubbleMenu
│   ├── discoveries/   # DiscoveriesView ("Patterns"), JourneySection, EmergingSection
│   ├── chat/          # AnchoredChatPanel, ConversationThread, PastConversationsView, MarkdownRenderer
│   ├── settings/      # SettingsView, ActiveSessionsCard, ImportModal
│   ├── admin/         # AdminView (lazy-loaded)
│   ├── layout/        # AppShell (left rail / bottom bar), AlphaWarningModal
│   └── common/        # Mark, Lockup, WaitMark, ConfirmModal, PrivacyModal, CopyButton
├── config/            # Feature flags (features.ts)
├── contexts/          # AuthContext, ThemeContext, ShellContext
├── hooks/             # useChatStream, useJournalEntries, useJournalAutosave, useRouter, useIsDesktop, etc.
├── services/          # authService, syncService, portabilityService
├── styles/            # Design tokens (tokens.css)
├── types/             # TypeScript interfaces + Zod response schemas
└── utils/             # Helpers (api, zipReader, themeTokens, offlineStorage, fonts, textDirection, errorHandler)
```

## Configuration (Environment Variables)

| Variable | Default | Description |
|---|---|---|
| `VITE_API_URL` | `http://localhost:8000/api/v0` | Backend API base URL |
| `VITE_SENTRY_DSN` | *(empty)* | Sentry DSN for error monitoring (optional) |
| `VITE_ENV` | `development` | Environment label (`development`, `production`) |
| `VITE_APP_VERSION` | `0.1.0` | App version label |

For local dev, create the single `.env` at the monorepo root (see the root
`.env.example`) — there is no `frontend/.env`; Vite reads the root file via
`envDir: '..'`. Only `VITE_*` vars are inlined into the client bundle.

For production, new vars must be added to:
1. `frontend/Dockerfile` — as `ARG` + `ENV`
2. `.github/workflows/deploy-vps.yml` — in the `env:` block and `--build-arg`
3. GitHub repo Secrets if the value is sensitive

To add a new variable in production (e.g. `VITE_SENTRY_DSN`), you must also create a corresponding secret in **GitHub → Settings → Secrets and variables → Actions** with the same name.

## Features

- **Landing Page (`LandingWriter`)** - Staircase self-writing animation with human pauses, pointer/reduced-motion handling, quiet privacy overview, and `"Start writing"` / `"Sign In"` entry points
- **Authentication** - Email/password, Google OAuth, and email verification (via Resend)
- **Quiet Writing & Journal (`JournalPage`, `JournalTimeline`)** - Local-first Tiptap + Yjs editing with chrome that fades in place on focus (`Escape` or outside pointerdown reveals), calm month-grouped one-line rows with faint trailing dates, client/server search across titles/text/dates/`#tags`, and date sorting
- **Anchored Conversations (`AnchoredChatPanel`, `PastConversationsView`)** - Opens beside an entry (380px right pane) or below on mobile (78dvh sheet) with pinned source passage (`You wrote, ...`), SSE streaming via `POST /api/v0/chat/stream` (`open_anchored=True` for opening reflections), gentle `>= 6` message boundary notice, and `"Anything you want to keep?"` takeaway entry creation on close. Past threads are listed under each entry and in **Settings > Past conversations**.
- **Patterns (`DiscoveriesView`)** - Recurring-theme observations paired with verbatim clickable entry excerpts and inline `"Explore in chat"`
- **Settings (`SettingsView`)** - Light / Dark / System mode, S / M / L / XL writing size preview, Past conversations, Import notes, Export your data (Markdown `.zip` & JSON `.json`), Active Devices & Sessions, About, and Feedback
- **First-Run & Portability (`ImportModal`, `portabilityService`, `zipReader`)** - Empty timeline offers **Start writing** and **Bring your notes**; browser-side `DecompressionStream` filtering strips binary media from Notion/Keep/Day One `.zip` files before batched preview and import, and export flushes unsynced local entries before downloading

See [DESIGN.md](file:///home/ali/projects/inner-pages/DESIGN.md) for tokens, logo geometry, `-v2` static icon cache rules, and feature flags.

## Tech Stack

- React + TypeScript
- Vite
- Tailwind CSS
- Lucide Icons

## Testing

### End-to-End Tests (Playwright)

```bash
npm run test:e2e
```

6 E2E tests covering auth flow (register, login, logout) and journal CRUD (create, edit, delete).

**Setup:**
1. Backend must be running on `localhost:8000` (MongoDB too)
2. `npm install` (Playwright browsers are installed via `postinstall`)
3. `npm run test:e2e` starts Vite dev server automatically, then runs tests

**Convention:** All selectors use visible text, aria-labels, or semantic roles — no test IDs.

## Architecture

Single-page app with feature-based organization. Auth state via Context API. Single-page navigation via custom `useRouter` hook synchronized with URL query parameters and HTML5 history events (`popstate`), conditionally rendering active views (`journal` | `discoveries` | `chat` | `settings` | `admin` | `feedback`).

**User Flow:**
1. Unauthenticated users see the landing page with `"Start writing"` (Sign up) and `"Sign In"`
2. After auth → Main app with `AppShell` (desktop left rail / mobile bottom bar) opening on **Journal**
3. Select or write an entry in quiet mode → open **Entry options > Explore in chat** for an inline anchored conversation, or open **Patterns** / **Settings > Past conversations**
