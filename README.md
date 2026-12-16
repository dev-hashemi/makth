# makth

> **makth** (`مکث`): Persian for *pause* — a private place to write that helps you notice what you keep returning to, in your own words.

---

## What It Is

**makth** is a quiet, local-first journaling web app with passage-anchored AI conversations and recurring-pattern reflection.

- **Quiet writing (`JournalPage`)**: Focused writing hides navigation and entry chrome in place as soon as the cursor enters the title or body (`Escape` or clicking outside reveals chrome). Keystrokes persist locally via Yjs + IndexedDB and sync automatically in the background.
- **Calm chronological journal (`JournalTimeline`)**: Single-line entries grouped by month with faint trailing dates, client/server search across words, dates, and typed `#tags`, plus date sorting.
- **Anchored conversations (`AnchoredChatPanel`)**: Open **"Explore in chat"** from an entry menu or pattern card to reflect in a `380px` side pane (desktop) or bottom sheet (mobile) with the passage pinned above the thread, a gentle turn boundary at 6+ messages, and an **"Anything you want to keep?"** flow that saves only your own words as a follow-up entry. Older threads remain accessible under each entry and in **Settings > Past conversations**.
- **Patterns (`DiscoveriesView`)**: Surfaces recurring themes paired verbatim with your dated excerpts (`You wrote, ...`) and an option to explore a pattern in context.
- **Bilingual English & Persian (RTL)**: Instant switching between English (`en`, LTR) and Persian (`fa`, RTL with `Vazirmatn`, mirrored Staircase marks, informal spoken copy, normalized `ي`/`ك`/ZWNJ/digit search, and optional Jalali `شمسی` or Gregorian `میلادی` calendar display) without altering user-written text (`unicode-bidi: plaintext`).
- **Import & Export**: Bring notes from Markdown/TXT, Notion, Google Keep, Day One, or makth backups (first-run **Bring your notes** or **Settings → Import notes**), and export your complete archive anytime as Markdown (`.zip`) or lossless `.json` (**Settings → Export your data**).

---

## Privacy Posture

Your writing is stored on our server so it follows you across devices. AI reflection features send context to configured third-party inference providers with zero-training policies. Data is **not** end-to-end encrypted. Always verify provider configurations (`OPENROUTER_API_KEY`, admin LLM provider settings) against your deployment requirements.

---

## Documentation Index

- **[DESIGN.md](file:///home/ali/projects/inner-pages/DESIGN.md)** — makth v2 design system, tokens (`tokens.css`), stepped-pause logo geometry, Staircase grammar, `-v2` cache rules, and feature flags.
- **[docs/architecture/overview.md](file:///home/ali/projects/inner-pages/docs/architecture/overview.md)** — Full-stack FastAPI + React + MongoDB/Redis architecture, data flows, and security model.
- **[backend/docs/features/import-export.md](file:///home/ali/projects/inner-pages/backend/docs/features/import-export.md)** — Import adapters, date extraction, Tiptap AST codec, ZIP media pre-filtering, and Markdown/JSON export specs.
- **[docs/changelog.md](file:///home/ali/projects/inner-pages/docs/changelog.md)** — Release history and `[Unreleased]` changelog.
- **[backend/README.md](file:///home/ali/projects/inner-pages/backend/README.md)** & **[frontend/README.md](file:///home/ali/projects/inner-pages/frontend/README.md)** — Setup, environment variables, commands, and testing guides.

---

## Development Quick Start

From the monorepo root:

```bash
make run        # Start backend (uvicorn --reload :8000) and frontend (Vite :5173)
make stop       # Stop both processes
```

See [backend/README.md](file:///home/ali/projects/inner-pages/backend/README.md) (`uv sync`, `USE_MOCK_LLM=true`) and [frontend/README.md](file:///home/ali/projects/inner-pages/frontend/README.md) (`npm test`, `npm run test:e2e`) for full test and environment instructions.
