# Echo [G-20]

Echo is disabled by default. The server reads environment variables at startup. The
SPA reads VITE_ECHO_ENABLED at build time. Writers opt in separately through Settings.
There is no automatic migration of nonconsenting users.

## Verify offline

From backend, run the following commands with a local MongoDB instance.

```sh
uv sync --frozen
uv run pytest -n 4
uv run python -m scripts.echo_benchmark
uv run python -m scripts.echo_benchmark --split heldout
uv run python -m tests.echo_server
```

The last command starts an isolated localhost server with synthetic selection and
mock embeddings. Stop it with Ctrl-C to remove its temporary database. In frontend,
run the following command with Chrome installed and the usual Vite port free.

```sh
VITE_ECHO_ENABLED=true VITE_API_URL=/api/v0 ECHO_SMOKE=1 npx playwright test echo.spec.ts
```

## Retrieval experiments

The benchmark emits JSON lines and uses a local synthetic-only cache. Mock vectors
are hashed words. They cannot measure semantic matching or the false offer rate.
The corpus contains 200 entries and 75 probes, split by topic into 45 development
and 30 held-out probes. Compare retrieval separately from human evaluation of
final offers. Record provider errors, failures by case, usage and cache state.
Time measurements for exact search exclude MongoDB and provider round trips.

For live synthetic experiments set the appropriate API key. Verify account billing
limits first. Live runs can incur charges and bypass the production worker budget.
Use a fresh cache directory for provider contract checks.

```sh
uv run python -m scripts.echo_benchmark --provider voyage --configs ABCDEFGH
uv run python -m scripts.echo_benchmark --provider openrouter --configs GH
uv run python -m scripts.echo_benchmark --provider perplexity --configs GH --model pplx-embed-v2-context-0.6b
```

A–F use independent embeddings for whole entries, fixed windows, paragraphs,
sentence groups, semantic splits and structured passages respectively. G and H use
contextual structured passages and sentences. Use --query document to test symmetric
matching. Other switches include --target, --dimensions, --split and --cache.

## Configuration and migration

Before processing any actual writing, verify provider training and retention controls
(including Voyage account opt-out), the exact selector route, quota and consent
disclosure. Keep external billing disabled for a free-only deployment. The local byte
counter does not enforce a provider's dollar or token quota.

Set ECHO_PROFILE to one JSON object. Examples follow.

```json
{"provider":"voyage","model":"voyage-context-4","dimensions":1024,"mode":"contextual"}
```

```json
{"provider":"openrouter","model":"perplexity/pplx-embed-v2-context-9b","dimensions":1024,"mode":"contextual"}
```

```json
{"provider":"perplexity","model":"pplx-embed-v2-context-0.6b","dimensions":1024,"mode":"contextual"}
```

Keys are VOYAGE_API_KEY, PERPLEXITY_API_KEY and OPENROUTER_API_KEY. Set
ECHO_SELECTOR_MODEL to a vetted openrouter/ model ending in :free. The selector
requests zero retention and disables fallback. If no suitable route exists leave
Echo disabled. Models, dimensions, modes, operator revision and chunking settings
are part of the fingerprint. Bump revision if a provider replaces model weights.

Compute the configured profile ID in the same exported environment.

```sh
uv run python -c 'import os; from app.ai.embeddings import Profile; print(Profile.model_validate_json(os.environ["ECHO_PROFILE"]).key)'
```

- ECHO_APPROVED_PROFILES holds comma-separated approved profile IDs.
- ECHO_BYTE_BUDGET is a non-renewing application-wide allowance for serialized
  request bytes, default zero. See echo_budget for cumulative reservations.
- ECHO_ENABLED=true starts the worker. Build the client with VITE_ECHO_ENABLED=true
  only after tests, live quality checks and privacy review.
- Changing profile builds a replacement alongside the active generation. Keep both
  profiles approved and their credentials available. After quality checks set
  ECHO_PROMOTE to the new fingerprint. The worker switches each account after its
  replacement is complete. To roll back, restore the previous profile and set
  ECHO_PROMOTE to its ID. Changed entries must be rebuilt before rollback.
- The worker reconciles metadata every 30 seconds, rechecks revisions at use time
  and leases pending records for 180 seconds. Monitor status and attempts in
  echo_vectors and echo_jobs. Inspect echo_job_failed by error category. Once a
  failure is resolved, retry failed records by resetting status to pending, due and
  attempts to zero. Never log prompts, passages or vectors.

## HTTP

Use the authenticated /api/v0 prefix. PUT /auth/me/preferences with echo set to
true or false changes consent. POST /echoes/evaluate takes entry_id, updated_at
and optional resume. GET /echoes/current returns disabled, none, pending or ready.
A pause response from evaluate offers a choice before resubmission. GET /echoes/pause
supplies the optional chat prompt. POST /echoes/{id}/actions accepts action values
shown, not_now, not_related, write or chat. Actions count choices, including starting
a draft. Opt-out purges derived data while keeping saved writing and chats.
