# makth — Backend

Python 3.11+ FastAPI server with MongoDB/Beanie, LangChain AI, JWT auth.

## Commands (run from `backend/`)
- `uv sync` — install dependencies
- `uv run fastapi dev app/main.py` — dev server with hot reload
- `uv run pytest` — run all tests (async, isolated test DB)
- `uv run pytest -n auto` — run all tests in parallel across CPU cores
- `uv run pytest tests/E2E/auth/ -v` — run specific test module
- `uv add <package>` — add dependency

## Non-obvious tooling
- `uv` instead of pip — Rust-based package manager, uses `uv.lock`
- `hatchling` as build backend
- `structlog` for structured logging (key-value pairs)

## Architecture
- Use the shared journal tag character check on writes and reads to preserve combining marks and Persian half-spaces. `app/journals/utils/search_normalize.py` builds the internal `search_text` field (`ي`→`ی`, `ك`→`ک`, Persian/Arabic-Indic digits→ASCII, ZWNJ→space, diacritic stripping, lowercase) queried by server search. Patterns returns journey status, dates and evidence-backed patterns, with `app/memory/` generating pattern observations in `preferences.language` (`ensure_ascii=False`) while keeping quoted passages verbatim.
- [G-20] Echo uses `app/echo` and the provider registry in `app/ai/embeddings`. Preserve ordered document boundaries and configuration fingerprints. Selector routes live in `app/echo/selector.py` (`build_selector_prompt(..., language)` injects the interface language rule; `passages.py` uses `pysbd(language="fa")` for Arabic-script line segmentation). Groq requires verified zero retention for real entries. Use `scripts.echo_quality` for synthetic retrieval and selector evaluation. See `docs/features/echo.md` for evaluation and worker settings.
- [G-20] Run `uv run python -m scripts.echo_quality --suite recognition` offline on development scenarios. Keep the held-out topics frozen until the finalist is fixed. Use only synthetic histories, separate provider failures from abstentions and never log secrets. See `docs/features/echo-evaluation.md` for paired comparisons, blind review and `scripts.echo_performance`.
- [G-20] Use `--selector-model` for development comparisons. The free Muse Ember route requires `OPENROUTER_API_KEY` and preserves Echo's provider constraints. Keep the held-out comparison on Groq.
- [G-20] When `preferences.echo_explanations` is false, select passages with the quote-only prompt and schema. Omit observations from current cards while preserving passage matching and all card actions.
- Journal creates accept expected_owner and a stable client_id. The unique index is per writer. Updates use the revision returned by the server. A stale revision produces HTTP 409. Reconcile tag counts from journals after changes.
- Memory jobs use one MongoDB lease per writer. Validate excerpts verbatim at generation and again when serving Patterns. Never return an unsupported pattern.
- **Domain modules:** `auth/` (`UserPreferences` includes `language: "en" | "fa"` and `calendar: "persian" | "gregory"`), `journals/`, `chat/`, `ai/` (streaming chat replying in the writer's language with `preferences.language` fallback + LLM provider management), `memory/`, `portability/` (note import adapters for Markdown/TXT/Notion/Google Keep/Day One/makth JSON and Markdown/JSON archive export)
- **Shared infra:** `core/` (config, logging, middleware, rate-limit, cache, deps)
- **Layer pattern per module:** `api/routes/` → `facade/` → `services/` → `db/repository.py`
- **Auth module sub-services:** `TokenService` (JWT + hashing), `SessionService` (session lifecycle + RTR + Redis blacklisting), `SessionRepository` (RefreshToken persistence), `UserAgentService` (UA parsing), `CookieService`, `TokenBlacklistService`
- **DI:** Routes use `Depends(get_*)` — never instantiate services directly
- **MongoDB lifecycle:** The ASGI lifespan owns the Motor client. Use `Depends(get_client)` for raw client access. Register Beanie documents in `core/deps/database.py::init_database`, which also initializes isolated test databases.
- **Route prefix:** `/api/v0` set in `main.py`
- **Tiptap JSON Content Model:** Journal content is stored losslessly as native Tiptap AST subdocuments (`content_json: Dict[str, Any]`) in the `Journal` Beanie document. `app/journals/utils/tiptap_parser.py` (`extract_text_from_tiptap_json`) performs pure in-memory plain text extraction on-the-fly to populate `content_text` for LLM context injection and rumination index calculations.

## Error monitoring (Sentry)
- DSN configured via `SENTRY_DSN` env var (optional — if empty, Sentry is a no-op)
- Initialized in `app/main.py` via `app/core/error_monitoring.py`
- `init_sentry()` with FastAPI/Starlette integrations, configurable `traces_sample_rate` and `profiles_sample_rate`
- Tags every event with `container_id` (for blue/green debugging) and `hostname`
- Redact monitoring payloads before transmission. Omit URL parameters, request bodies, stack locals, raw model output and quoted writing from diagnostics.
- MongoDB connection retry exhaustion sends a Sentry event before raising
- Slow requests (>5s) are reported as Sentry warnings from `RequestLoggingMiddleware`
- `capture_exception()` utility in `error_monitoring.py` for manual reporting of handled-but-worthy errors
- Development: Sentry is disabled locally unless `SENTRY_DSN` is set; use `sentry-sdk`'s no-op behavior

## Email verification
- Implemented via Resend SDK (`resend` PyPI package)
- `EmailService` (`build_verification_email` / `send_verification_email`) in `app/core/services/email_service.py` wraps `resend.Emails.send()` and renders bilingual (`en` LTR / `fa` RTL spoken «تو» register) v2 light-paper templates with inline SVG lockups (`makth` / `مکث`)
- Verification tokens are 32-byte URL-safe random strings, stored on the `User` document
- Token expiry configurable via `AuthModuleConfig.verification_token_expire_hours` (default: 24h)
- Set `EMAIL_VERIFICATION_REQUIRED=false` in `.env` to skip verification in dev/test (auto-verifies on register)
- `FROM_EMAIL` defaults to `support@makth.example.com` (placeholder domain) — change via `.env`
- `VERIFICATION_URL_BASE` controls the link in the email (default: `http://localhost:5173?verify=`)

## Key conventions
- Settings that read the repository-root `.env` inherit `EnvironmentSettings`. Module prefixes belong on the subclass.
- Repositories use `app.core.repository.repository_errors` for operations that translate MongoDB driver errors to `RepositoryException`. Keep operation-specific log events and identifiers at the call site.
- **Type hints:** mandatory on all function signatures
- **Docstrings:** Google-style with Args/Returns/Raises
- **Logging:** `structlog.get_logger(__name__)`, key-value pairs
- **Responses:** Pydantic schemas with `from_document()` classmethod
- **Errors:** auth facades raise typed domain exceptions (`InvalidCredentialsError`, `TokenRevokedError`, etc. from `app/auth/exceptions.py`); all inherit from `ValueError` for backward compatibility. Other facades still raise `ValueError`. Routes catch both → `HTTPException`.
- **Imports:** stdlib → third-party → local (absolute from `app.`)
- **Email service:** `EmailService` is injected via DI (like `JWTService`) — configured in `core/deps/services.py`, used through `AuthFacade`
- **Testing:** async tests (`@pytest.mark.asyncio`), fresh test DB per test, mock LLM enforced
- **Routes are glue:** authenticate, validate, call a facade/service, translate errors — no business logic, no orchestration
- **Facade vs Service:** a *facade* owns business logic (orchestration + domain rules); a *service* holds reusable functionality that is not specific to a single business flow (helpers, cross-cutting concerns). If it orchestrates multiple steps or enforces domain rules, it belongs in a facade.

## AI-specific notes
- `USE_MOCK_LLM=true` in `.env` for offline dev — avoids API costs
- Test suite auto-enables mock LLM via conftest fixture overrides
- Chat and memory both inject `get_llm_client` from `ai/llm_provider.py`. Admin reloads use the same provider cache. It queries active model configs from MongoDB asynchronously and caches the client singleton via `@lru_cache` based on the serialized configuration hashes.
- If no providers are configured in the database, the client automatically falls back to `MockLLMClient` to prevent system crashes.
- Configurations are stored in MongoDB via the `LLMProvider` Beanie Document and retrieved using the `LLMProviderRepository` in `ai/db/repository.py`.
- API keys in the database configuration support environment variable placeholders using the shell-style format `"${ENV_VAR_NAME}"` (e.g. `"api_key": "${OPENROUTER_API_KEY}"`), which are dynamically resolved at runtime. Obfuscation logic in routes prevents exposure of actual keys.

## Boundaries
- Do NOT commit `.env` files or real API keys
- Do NOT use synchronous PyMongo — use async Motor
- Do NOT bypass `get_current_user()` — always validate auth
- Do NOT hardcode secrets — use `Settings` from pydantic-settings

## SSE chat streaming

For requests with `expected_message_count`, conditionally save ordinary writer messages before acknowledging delivery. Retry an unanswered message only with the same ID and content. Commit corrections and replies together. Only the latest writer message can be edited. Check `original_content` before generating, and preserve the original turn on failure. Older sends without a count retain partial replies.

The AI chat uses SSE streaming over `POST /api/v0/chat/stream` instead of WebSockets. This eliminates the need for ConnectionManager, GenerationManager, and MessageDedupStore — the connection lifecycle is managed entirely by FastAPI's `StreamingResponse` and HTTP semantics. Authentication is via HttpOnly `access_token` cookie (same as all other endpoints). Rate limiting uses the programmatic `check_rate_limit()` function. Client cancellation is handled via `asyncio.CancelledError` when the HTTP connection drops.

`Chat` documents also persist anchor metadata (`linked_entry_id`, `context_type`, `source_title`, `source_quote`, `source_date`) filterable via `GET /api/v0/chats?linked_entry_id=...`. Anchored chats default to user-initiated first turns (sending `content` + anchor metadata), and `POST /api/v0/chat/stream` still supports `open_anchored=True` when the writer explicitly requests an opening passage-grounded reflection without inserting a fake user message (omitting baseline `UserModel` injection while anchored). Chat prompts explicitly require plain conversational tone (and informal spoken «تو» Persian rather than formal «شما» or bookish prose).

## Reference docs
- `README.md` — setup guide, API endpoint reference, SSE chat protocol, .env config
- `docs/architecture/` — architecture deep-dives, DI wiring, database design
- `docs/features/` — feature-specific docs (authentication, tag system, caching, rate limiting, chat, user model, LLM providers)
