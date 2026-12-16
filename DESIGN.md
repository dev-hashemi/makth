---
name: "makth"
version: 2
defaultTheme: "light"
darkModeSelector: '[data-mode="dark"]'
colors:
  light:
    paper: "#F5F0E6"
    panel: "#EDE6D8"
    ink: "#1E1A16"
    muted: "#5E554A"
    accent: "#A9651F"
    accentText: "#8A5118"
    line: "rgba(30, 26, 22, 0.12)"
    control: "#857A6B"
    danger: "#9B2C1F"
    success: "#3F6335"
    scrim: "rgba(30, 26, 22, 0.40)"
  dark:
    paper: "#1E1A16"
    panel: "#29241E"
    ink: "#EFE8DA"
    muted: "#B5AB9C"
    accent: "#E0A25A"
    accentText: "#E0A25A"
    line: "rgba(239, 232, 218, 0.12)"
    control: "#857A6B"
    danger: "#E8907F"
    success: "#9DBF8F"
    scrim: "rgba(0, 0, 0, 0.55)"
typography:
  ui: "'Instrument Sans', system-ui, sans-serif"
  write: "'Instrument Sans', system-ui, sans-serif"
  brand: "'Quicksand', var(--font-ui)"
  writingSizesPx: [16, 18, 20, 22]
  writingLineHeight: 1.7
  maxMeasure: "65ch"
brand:
  wordmarkGapDefault: "0"
  wordmarkGapSpaced: "0.16em"
radii:
  control: "8px"
  menu: "12px"
  sheet: "20px"
motion:
  easeOut: "cubic-bezier(.3, .7, .2, 1)"
  fadeMs: 400
  chromeMs: 350
  hoverMs: 200
  pauseMs: 1100
  waitMs: 1600
breakpoints:
  desktopShellPx: 900
---

# DESIGN.md — makth Design System & Brand Identity (v2)

Canonical engineering design specification for **makth** (`frontend/`).
Source CSS tokens live in [`frontend/src/styles/tokens.css`](file:///home/ali/projects/inner-pages/frontend/src/styles/tokens.css) and `frontend/src/styles/tokens-fa.css` (`:root[data-lang="fa"]`), global styles in [`frontend/src/index.css`](file:///home/ali/projects/inner-pages/frontend/src/index.css), runtime CSS aliases in [`frontend/src/utils/themeTokens.ts`](file:///home/ali/projects/inner-pages/frontend/src/utils/themeTokens.ts), and Tailwind extensions in [`frontend/tailwind.config.js`](file:///home/ali/projects/inner-pages/frontend/tailwind.config.js).

---

## 1. Visual Character & Design Principles

1. **The page belongs to the writer:** During focused writing (`writingActive`), chrome fades out in place while keeping bounding boxes fixed (`opacity` + delayed `visibility`), preventing layout shift.
2. **Position indicates voice ("The Staircase"):** Indentation and vertical rhythm distinguish voices without cards, chat bubbles, or quote bars.
3. **Quiet empty states:** Show nothing when there is nothing meaningful to surface — no streaks, badges, word-count targets, or calendars.
4. **Evidence beside interpretation:** Patterns and anchored conversations cite the writer's verbatim dated words directly above any observation.
5. **Motion marks arriving and waiting only:** Zero motion while typing or reading (except caret blink). All animations resolve statically under `prefers-reduced-motion: reduce`.

---

## 2. Brand, Logo Geometry & Assets

**makth** (`مکث`) is Persian for *pause* or *hesitation*. Write `makth` always in lowercase. Show the meaning line **`makth (مکث): Persian for pause.`** once at first meeting (Landing, Auth, Settings > About) — never inside writing, list, chat, or pattern flows. Never use `"max"` as wordplay.

### Stepped-Pause Mark (`64 × 64` canvas)
- **Bar 1 (leading beat):** `x=12, y=11, width=16, height=34, rx=6.5` (~40% width), `--ink` (`--paper` when inside `.btn-primary`).
- **Bar 2 (second beat):** `x=36, y=19, width=16, height=34, rx=6.5`, `--accent` (`+8` vertical drop). Hovering the **Write** CTA drops Bar 2 `+8` units over `500ms var(--ease-out)`.
- **RTL & micro sizes:** Mirror horizontally (`makth-mark-mirrored-{light,dark}.svg` / `scaleX(-1)`) in RTL lockups and mirror `<WaitMark />` to align on the right; render `<Mark />` alone below `16px`.

### Wordmarks & Components (`frontend/src/components/common/`)
- **Latin wordmark:** Self-hosted `Quicksand 700` with `0.04em` letter-spacing, `--ink` letters only, mark box `1.1em` lifted on baseline (`margin-bottom: -0.19em`), `~0.22em` gap. Controlled via `--wordmark-gap` (`0` tight default in `tokens.css`; `.16em` spaced display variant). Never mix both variants on one screen.
- **Persian lockup:** Outlined SVG using `Baloo Bhaijaan 2` `500` (`115%` of Latin size), stretched joining stroke `مکــث` (`U+0640 × 2`), paired with the mirrored mark on the right (`makth-lockup-fa-{light,dark}.svg`). App icon and favicon stay language-neutral.
- **React primitives:** [`Mark.tsx`](file:///home/ali/projects/inner-pages/frontend/src/components/common/Mark.tsx), [`Lockup.tsx`](file:///home/ali/projects/inner-pages/frontend/src/components/common/Lockup.tsx), and [`WaitMark.tsx`](file:///home/ali/projects/inner-pages/frontend/src/components/common/WaitMark.tsx) (cycling 2-bar `role="status"` indicator replacing spinners in content loading & AI thinking states, mirrored in RTL).

### Static Assets & Cache Rules
- `frontend/public/`: `favicon-v2.svg`, `icon-16-v2.png`, `icon-32-v2.png`, `icon-48-v2.png`, `apple-touch-icon-v2.png` referenced in [`frontend/index.html`](file:///home/ali/projects/inner-pages/frontend/index.html).
- `frontend/src/assets/brand/`: `makth-mark-{light,dark}.svg`, `makth-mark-mirrored-{light,dark}.svg`, `makth-lockup-{spaced,tight}-{light,dark}.svg`, and `makth-lockup-fa-{light,dark}.svg`.
- **Nginx cache rule ([`nginx/innerpages.ir.conf`](file:///home/ali/projects/inner-pages/nginx/innerpages.ir.conf)):** `svg|png|ico` files are cached `1y` `immutable`. Always increment the filename suffix (`-v2` -> `-v3`) when replacing icons in `frontend/public/`.

---

## 3. Colour Tokens, Semantic Usage & Tailwind Mapping

User preferences support **Light**, **Dark**, or **System** only (no accent color pickers; legacy schema fields stay untouched on API models).

| CSS Variable | Tailwind Class | Role & Constraints |
|---|---|---|
| `--paper` | `bg-paper` | Page background (`#F5F0E6` / `#1E1A16`) |
| `--panel` | `bg-panel` | Side panes, bottom sheets, menus, code blocks (`#EDE6D8` / `#29241E`) |
| `--ink` | `text-ink` / `bg-ink` | Primary copy & `.btn-primary` background fill |
| `--muted` | `text-muted-ink` | Secondary text, timestamps, Level 1 & Level 2 Staircase voices |
| `--accent` | `text-brand` / `bg-brand` | Lower mark bar, editor caret, focus ring (**never small light-mode text or button fills**) |
| `--accent-text` | `text-brand-text` | Accessible amber copy: links and `"You wrote, ..."` date attributions (`#8A5118` / `#E0A25A`) |
| `--line` | `border-line` | `12%` opacity dividers and hairlines (prefer hairlines over bordered cards) |
| `--control` | `border-control` | `.input-field` and outline button borders (`#857A6B`) |
| `--danger` / `--success` | `text-danger` / `text-success` | Destructive actions/errors and subtle confirmations |
| `--scrim` | `bg-scrim` | Modal and sheet backdrops |

> **Implementation rules:**
> - [`tailwind.config.js`](file:///home/ali/projects/inner-pages/frontend/tailwind.config.js) configures `darkMode: ['selector', '[data-mode="dark"]']` and non-colliding token keys (`paper`, `panel`, `ink`, `muted-ink`, `brand`, `brand-text`, `line`, `control`) while preserving legacy `--bg-*` / `--text-*` aliases in [`themeTokens.ts`](file:///home/ali/projects/inner-pages/frontend/src/utils/themeTokens.ts).
> - Never hardcode hex colors inside React components; use token classes/CSS variables.

---

## 4. Typography & Self-Hosted Fonts

Fonts are bundled locally via `@fontsource/instrument-sans` (`400`, `500`, `600`), `@fontsource/quicksand` (`700`), and `@fontsource/vazirmatn` (`400`, `500`, `600`) in [`frontend/src/main.tsx`](file:///home/ali/projects/inner-pages/frontend/src/main.tsx) — zero third-party font CDNs.

| Role | Font & Weight | Scale & Line Height | Notes |
|---|---|---|---|
| Writing body & source passages | `--font-write` (`Instrument Sans 400`, + `Vazirmatn` in FA) | `--content-font-size` (`calc((16/18/20/22px) * var(--write-scale, 1))`, `1.08` in FA) / `--lh-write` (`1.7` EN, `1.95` FA) | `<= 65ch` measure |
| Entry title | `--font-write` (`Instrument Sans 600`, + `Vazirmatn` in FA) | `24px` (editor) / `18px` (timeline `<h2>`), `1.08×` & `--lh-title` `1.6` in FA | Auto-detects paragraph direction via `unicode-bidi: plaintext` |
| Screen `<h1>` headings | `--font-ui` (`Instrument Sans 500`) | `28px` / `1.2` | `Journal`, `Patterns`, `Settings`, `Past conversations` |
| UI prose, buttons, inputs | `--font-ui` (`Instrument Sans 400/500`) | `15px` / `1.5` | Inputs stay `>= 16px` on phones to prevent iOS auto-zoom |
| Dates & metadata | `--font-ui` (`Instrument Sans 500`) | `13px` / `1.4` | Faint `opacity-55` on list rows, `opacity-100` on hover/focus |
| Wordmark only | `--font-brand` (`Quicksand 700`) | Per lockup | `letter-spacing: 0.04em` |

---

## 5. Layout, Staircase Grammar & Components

### The Staircase Hierarchy (RTL-safe logical properties `ps-*`, `ms-*`, `text-start`)
- **Level 0 (User now — writing, user chat messages):** `0` indent, `--ink`.
- **Level 1 (User then — dated quote in Patterns & anchored chat):** `20px` phone / `40px` desktop (`ps-5 md:ps-10`), `--muted` text, `"You wrote, ..."` date in `--accent-text`, clickable link back to source entry. Never paraphrased.
- **Level 2 (App / AI — replies & pattern evidence):** `40px` phone / `80px` desktop (`ps-10 md:ps-20`, `ps-10` inside `380px` pane), `15px`, `--muted` plain prose. Never boxed in chat bubbles.

### Responsive Navigation & Screen Constraints
- **Shell ([`AppShell.tsx`](file:///home/ali/projects/inner-pages/frontend/src/components/layout/AppShell.tsx) + [`useIsDesktop.ts`](file:///home/ali/projects/inner-pages/frontend/src/hooks/useIsDesktop.ts)):** `>= 900px` renders a collapsible `220px` start-edge rail (`Cmd/Ctrl + \` toggle, persisted locally, and auto-hidden temporarily when an anchored chat opens on `900px–1119px` windows); `< 900px` renders a sticky bottom bar (hidden while writing/reading entries). Never mount two `<nav aria-label="Main">` bars simultaneously.
- **Anchored conversation ([`AnchoredChatPanel.tsx`](file:///home/ali/projects/inner-pages/frontend/src/components/chat/AnchoredChatPanel.tsx)):** `380px` default end-edge split pane on desktop (drag/keyboard resizable `300px–580px`, viewport-clamped to protect center reading width, double-click divider to reset); `78dvh` bottom sheet (`--radius-sheet: 20px` top corners) below `900px`. Soft turn boundary at `>= 6` messages; closing with user replies triggers `"Anything you want to keep?"` to save user words as a new dated entry.
- **Controls & Accessibility:** Minimum `44px` interactive targets, global `2px solid var(--accent)` focus-visible ring (`outline-offset: 2px`), `.btn-primary` in `--ink` fill + `--paper` text, one primary action per screen.
- **Explicit UI Exclusions (Do Not Reintroduce):** No card wrappers/drop shadows on journal lists or chat messages, no journal `Share` buttons, no mood dots, no streak/goal counters, and no inline button spinners outside auth buttons/admin tables.

---

## 6. Motion & Quiet Writing Rules

- **Quiet chrome (`.makth-chrome`):** Focus inside entry title or ProseMirror DOM fades navigation, header, and date controls (`--dur-chrome: 350ms`) without `display: none`. Revealed via `Escape` or pointerdown outside writing controls. Leaving via shell navigation or `Write` awaits pending autosave via [`ShellContext.tsx`](file:///home/ali/projects/inner-pages/frontend/src/contexts/ShellContext.tsx).
- **Transitions & Ambient Restraint:** Top-level view changes run one `400ms` fade + `6px` rise (`makth-screen-enter`, never staggered). Public landing uses [`LandingWriter.tsx`](file:///home/ali/projects/inner-pages/frontend/src/components/landing/LandingWriter.tsx) with pointer/touch pause (`800ms`/`1500ms`) and `prefers-reduced-motion` static fallback.

- **Hashtags** appear as ordinary text. In prose, `#` offers up to five prior tags. At the start of a line, suggestions wait for a tag character so heading shortcuts stay usable. Search offers the full list with counts and combines all selected tags with the text query.
- **Conversations** allow correcting the latest writer message. Save and resend replaces its reply. Retry appears after an interrupted request. Open saved threads from Settings or the source entry.

---

## 7. Feature Flags ([`frontend/src/config/features.ts`](file:///home/ali/projects/inner-pages/frontend/src/config/features.ts))

| Flag | Controls |
|---|---|
| `echo` | Opt-in Echo, gated by `VITE_ECHO_ENABLED` and server configuration |
| `noteImport` | Markdown/TXT, Notion, Google Keep, Day One & makth JSON backlog import + first-run onboarding |
| `dataExport` | User-facing Markdown `.zip` & lossless JSON `.json` archive export |
| `accountDeletion` | User-facing self-delete account endpoint *(backend pending; admin deletion exists)* |

---

## 8. Language & RTL System (`en` / `fa`)

- **Spoken Persian register:** Persian UI strings (`frontend/src/locales/fa.strings.json` and `fa.templates.json`) use conversational informal «تو» phrasing, short noun button labels, `آ` writing-size pills (`S/M/L/XL`), and spoken Persian verification emails.
- **Persian typography (`frontend/src/styles/tokens-fa.css`, `:root[data-lang="fa"]`):** Places `Instrument Sans` first and `Vazirmatn` second so Latin spans stay in Instrument Sans while Arabic script renders in Vazirmatn; forces `letter-spacing: 0 !important`, `text-transform: none !important`, zero italics (except `.en` / `[lang="en"]`), writing scale `1.08×`, and line heights `--lh-write: 1.95`, `--lh-ui: 1.85`, `--lh-title: 1.6`.
- **Direction & logical layout:** Pre-paint bootstrap (`frontend/index.html`) and `ThemeContext` keep `<html lang dir data-lang data-mode>` and `document.title` (`makth` / `مکث`) synchronized without reload. All layout spacing, borders, text alignment, and directional icons use logical CSS (`ms-`, `me-`, `ps-`, `pe-`, `start-`, `end-`, `text-start`, `rtl:rotate-180`).
- **Writer text stays untouched:** Journal titles, ProseMirror bodies, `#tags`, chat turns, and cited passages keep their original language and apply `unicode-bidi: plaintext; text-align: start`.
- **Calendars & numerals:** English renders Gregorian (`en-GB`); Persian defaults to Jalali (`شمسی`, `fa-IR-u-ca-persian` with Persian digits) and shows a conditional `Calendar` switcher (`شمسی` / `میلادی`) in **Settings → Appearance** only when Persian is active. Stored entry dates remain UTC ISO (`YYYY-MM-DD`).
