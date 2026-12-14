# Echo [G-20]

Echo brings back a few of the writer's own words when they help the writer
recognize something in today's entry. A shared experience, a change of feeling
or a small repeated joy can warrant a card. A coincidence should leave the
page quiet.

**Disabled by default.** The backend reads `ECHO_ENABLED` at startup and the
frontend reads `VITE_ECHO_ENABLED` at build time. Both gates and the writer's
consent are required. See [Echo evaluation](echo-evaluation.md) for the current
decision, browser review, measured quality and performance, and next experiments.

## What the writer sees

1. **Settings → Echo.** Opting in starts indexing existing entries in the
   background. This alone never produces a card. Once Echo is on, the writer
   can turn off **Echo explanations** independently. That hides **Why this Echo?**
   and stops generation of new explanations. Passage matching still uses AI.
2. **Journal.** The writer changes an entry and leaves writing mode, for
   example with Escape or by returning to the timeline. The app finishes
   saving and checks that the server has the same content. Keystrokes,
   ordinary autosaves and offline-only drafts do not trigger a suggestion.
3. **Optional pause.** The app may ask “Want to pause for a moment?” The
   writer can pause, continue to evaluation or choose **Not now** to skip it.
4. **One possible card.** It appears below the matching entry once writing
   mode and the side panel are closed, or just below the timeline header.
   The card shows the earlier date and a verbatim quote. When an explanation
   is available, **Why this Echo?** reveals it inline. Each card starts closed.
   There is only one current suggestion. If none is ready, the page stays quiet.
5. **Writer controls.** **Write about this** starts a draft with the original
   quote only. **Explore in chat** opens a conversation anchored to the quote.
   **Not now** dismisses this suggestion. **Not related** also blocks this
   earlier entry for this particular journal entry. Switching Echo off removes
   its index, jobs and blocked pairs. Journal entries and saved chats remain.

## How an entry becomes an Echo

### Prepare the archive after consent

The worker checks for new and changed writing about every 30 seconds. It splits
each entry into passages, retaining their positions in the original text.
It skips marked Echo quotes in follow-up drafts so they do not become fresh
evidence. The configured embedding provider receives eligible text from existing
and future entries. With the default Voyage Context 4 profile it processes
passages together per entry and returns 1,024 numbers per passage representing
its meaning. MongoDB stores these vectors with the owner, entry, revision,
profile and text offsets. An unfinished index can already supply some matches.

### Decide after a confirmed edit

1. `POST /echoes/evaluate` checks consent, ownership and the saved timestamp.
   A rumination score of at least 0.70 on the entry or on average across scored
   entries among the latest 50 triggers the optional pause. Continuing resumes
   this request. The server queues work for this writer, entry and revision.
2. The worker embeds the current passages and searches only this writer's
   indexed entries created strictly earlier. It excludes blocked pairs.
   For each passage it finds the five closest passages by cosine similarity,
   then takes up to eight distinct earlier entries. There is no minimum
   similarity cutoff. Even a routine entry can have close neighbors.
3. The selector model receives paired excerpts, each with a current passage
   and an earlier match plus neighboring context. In one call it can decline
   or choose one pair and mark one to three adjacent earlier sentences.
   The worker reads `preferences.echo_explanations` just before selection.
   By default the same call also writes a short observation. With the setting
   off, both the instruction and the strict response schema omit that field.
   The app validates the selection and extracts the quote from the original
   text. It checks any observation's format and length. Whether
   both entries actually support the interpretation remains a model judgment.
4. The journal checks `GET /echoes/current` on mount and polls pending work
   every two seconds up to 30 times. The server rechecks consent, ownership,
   both revisions, dates and exclusions before returning a card. A deliberate
   decline, an empty index, a timeout and an error can all look quiet to the
   writer. Keep them separate when diagnosing missing cards.

The API omits `observation` while explanations are off, even for an existing
card. A request already sent may finish, but the worker rechecks preferences
before saving. Switching back on can reveal an existing explanation. It never
backfills explanations for cards generated without one.

Follow the code in [JournalPage](../../../frontend/src/components/journal/JournalPage.tsx),
[Echo](../../../frontend/src/components/journal/Echo.tsx), [routes](../../app/echo/routes.py),
[worker](../../app/echo/engine.py), [search](../../app/echo/search.py) and
[selector](../../app/echo/selector.py).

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

Embedding keys are VOYAGE_API_KEY, PERPLEXITY_API_KEY and OPENROUTER_API_KEY.
Models, dimensions, modes, operator revision and chunking settings are part of the
embedding fingerprint. Bump revision if a provider replaces embedding model weights.

### Selector configuration

The selector uses one explicit LiteLLM deployment with no cross-provider fallback.
Changing it leaves the search index intact. Set ECHO_SELECTOR_MODEL to one of these
routes and supply the corresponding key in the backend environment.

| Route | Key | Requirements |
| --- | --- | --- |
| `groq/openai/gpt-oss-120b` or `groq/openai/gpt-oss-20b` | GROQ_API_KEY | Verify the organization's inference retention controls before live use |
| Vetted `openrouter/…:free` model | OPENROUTER_API_KEY | Endpoint must accept strict structured outputs, zero retention, no data collection and no fallback |

For Groq, check [Data Controls](https://console.groq.com/settings/data-controls)
for the organization owning the key. Verify Zero Data Retention for chat
completions and confirm the applicable training terms before enabling real entries.
Only then set `ECHO_GROQ_ZDR_VERIFIED=true`. This is an operator attestation.
It does not change or inspect the Groq account. Clear it whenever the account or
policy changes. See [Groq data handling](https://console.groq.com/docs/your-data).
Embedding provider verification remains separate. Leave Echo disabled until both
providers and the user disclosure have been reviewed.

Each selector request uses [strict structured output](https://console.groq.com/docs/structured-outputs)
with a nullable choice. Only an explicit `{"choice":null}` indicates abstention.
The application also validates indices, quote boundaries and the observation.
Malformed responses are errors. The quote always comes from the stored entry.
Check provider limits and billing independently of the local byte allowance.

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

## Evaluate candidate pairs and final offers

Run from backend with MongoDB on localhost. The runner creates and drops a random
local database. It supplies synthetic consent, preloads vectors and runs
`Engine.evaluate`, including the MongoDB search, candidate ordering, neighboring
sentences and optional selector. It skips the worker queue, UI and production budget.
The default mock run needs no credentials.

```sh
uv run python -m scripts.echo_quality --report /tmp/echo-mock.jsonl
uv run python -m scripts.echo_review /tmp/echo-mock.jsonl > /tmp/echo-review.html
uv run --env-file ../.env python -m scripts.echo_quality --provider voyage --report /tmp/context.jsonl
uv run --env-file ../.env python -m scripts.echo_quality --provider voyage-independent --report /tmp/independent.jsonl
uv run --env-file ../.env python -m scripts.echo_quality --provider voyage --sentence-queries --report /tmp/sentence.jsonl
```

Choose a new filename per run. The ignored cache under `.cache/echo` reuses
identical inputs across runs, keeps contextual documents intact and separates
query vectors. A 429 backs off for a minute after the client's short retries.
Run one experiment at a time. Token totals count fresh requests only.

For synthetic selector tests, supply the model and matching key plus a positive
temporary ECHO_BYTE_BUDGET. The synthetic runner bypasses the Groq operator
attestation only for its built-in fixtures. It never loads real journal entries.
The following command makes external requests and can incur costs.

```sh
ECHO_SELECTOR_MODEL=groq/openai/gpt-oss-120b ECHO_BYTE_BUDGET=4000000 \
  uv run --env-file ../.env python -m scripts.echo_quality --provider voyage \
  --selector-calls 300 --selector-delay 4.5 --report /tmp/groq.jsonl
uv run python -m scripts.echo_review /tmp/groq.jsonl > /tmp/groq.html
```

Adjust the delay in seconds for the account limits. Use `--selector-start N`
to skip the first N calls after an interruption. Select only the remaining
count and a fresh output file. Rows outside this range are marked untested.
Never combine different selector models into a single model score.
The first six probes cover one held-out topic. Use 120 for all held-out cases,
300 for both splits. Only an explicit null counts as silence. Keep errors and
untested cases out of rates and report their counts. Review the HTML for exact
quotes, specificity, tentative language and unsupported claims. Have two people
grade the same sample independently and resolve disagreements before using those
ratings as release criteria.

### Synthetic results, 2026-12-13

Voyage at 1,024 dimensions, query mode, target 80 tokens. The original 200-entry
benchmark measured passage recall across 30 development and 20 held-out positives.

| Configuration | Development top 5 | Held-out top 5 | Held-out MRR@10 |
| --- | ---: | ---: | ---: |
| A Whole | 25/30 | 17/20 | .825 |
| B Fixed | 27/30 | 17/20 | .800 |
| C Paragraph | 26/30 | 19/20 | .900 |
| D Sentence groups | 29/30 | 20/20 | .950 |
| E Semantic | 30/30 | 20/20 | 1.000 |
| F Independent structured | 30/30 | 19/20 | .882 |
| G Contextual structured (default) | 30/30 | 18/20 | .913 |
| H Contextual sentence | 30/30 | 19/20 | .932 |

The expanded benchmark reuses 25 themes across four synthetic histories of 250
entries each. Each theme has a paraphrase, a change and a negative. Ten topics
are held out, giving 80 positive and 40 negative probes. Writers share templates
and filler. These are correlated stress tests with hand-assigned relevance labels.
Each candidate must pair the current cue with either the primary passage (grade 2)
or a weaker related memory (grade 1). Availability covers the full shortlist of
up to eight pairs. nDCG@5 rewards higher grades earlier in the list.

| Held-out run | Primary first | Primary top 5 | Primary available | Either available | nDCG@5 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Default | 17/80 | 58/80 | 61/80 | 69/80 | .539 |
| Independent structured | 15/80 | 63/80 | 64/80 | 69/80 | .569 |
| Default with sentence queries | 17/80 | 57/80 | 72/80 | 79/80 | .539 |

All 11 complete misses in the default run came from the mixed-paragraph template.
Repeated filler can dominate the match. Sentence queries raised primary availability
on this template from 3/20 to 16/20, while the longer template fell from 18/20 to
16/20. This experiment followed inspection of the misses. Validate on fresh topics
and less repetitive histories before changing production. The semantic splitter's
perfect small benchmark has yet to be tested through the larger pipeline.

Before the Groq integration, no local selector was configured. Six synthetic calls with
`openrouter/meta/muse-ember-1.1:free` under the production constraints failed with
a TypeError on missing content. Separate probes exhausted the output limit.
That initial run produced no valid offers or deliberate abstentions.
See the [Muse Ember follow-up](echo-evaluation.md#muse-ember-11-on-openrouter)
for direct HTTP tests of the free route.

## Known issue with Echo selection quality and benchmark runtime

**Open · [G-20] · 2026-12-13.** Echo sometimes draws a personal conclusion
from a routine detail. In one synthetic case, an expired meeting link led to
an observation about feeling excluded. Echo also misses meaningful changes
when unrelated thoughts share a paragraph.

Reproduce with the 300-call command above using the default Voyage Context 4
profile and Groq GPT-OSS 120B. The 120 held-out cases yielded valid decisions.
One held-out theme was also used for prompt checks, so use fresh topics for
the next independent evaluation.

| Held-out measure | Result |
| --- | ---: |
| Offers containing a labeled relevant passage | 51/64 (79.7%) |
| Positive cases with a relevant offer | 51/80 (63.8%) |
| Negative cases with an unwanted offer | 6/40 (15%) |
| Negative cases with correct silence | 34/40 (85%) |

Across all 300 synthetic cases, 134 of 171 offers were relevant (78.4%).
Echo found a relevant passage for 134 of 200 positives (67%) and offered
a passage on 20 of 100 negatives (20%). All 300 decisions were valid.

Of 51 relevant offers, 24 used the intended passage and 27 used a weaker
related passage. Of 29 missed positives, 11 had no labeled evidence in the
shortlist. In the other 18 the selector stayed silent or chose a different
passage despite having relevant evidence. These labels measure passage
selection. Human reviewers still need to assess the observation itself.

The serial benchmark took over 37 minutes with cached embeddings, including
a 4.5-second delay between requests to respect provider quotas. This measures
the full evaluation run. Single-entry production latency remains unmeasured.

The [follow-up evaluation](echo-evaluation.md#results-from-2026-12-14)
compares retrieval strategies, selector instructions and local delivery time.
The two suites use different archive sizes and case mixes. Keep their scores
separate.
