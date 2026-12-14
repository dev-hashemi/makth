# Echo evaluation [G-20]

Echo earns its place when the writer can see the connection in both entries. The
dated quote must come from their own earlier writing. The observation should
leave room to disagree. A routine update or a thin coincidence calls for silence.

This guide covers evaluation only. Keep the rollout flags off. See
[Echo configuration](echo.md) for account consent, production privacy controls
and the older 300-case regression suite.

## Open the pilot in a browser

The 2026-12-14 pilot has two standalone HTML files under
`backend/.cache/echo/`. The directory is hidden and ignored by Git. On Linux,
run this from the repository root to open the **blind review** in your browser.

```sh
xdg-open "$PWD/backend/.cache/echo/review.html"
```

Rate the 30 sampled pairs before reading the results below. Use **Export ratings**
before closing the tab. Keep the downloaded `echo-ratings.json` and use
**Import ratings** to resume. Only after exporting, open the **comparison**
to see the variant names, labels and all 40 pairs.

```sh
xdg-open "$PWD/backend/.cache/echo/comparison.html"
```

## Decision and next steps

**2026-12-14 · Keep Echo disabled.** The [held-out pilot](#held-out-selection-pilot-and-decision)
is incomplete. Neither configuration meets the proposed precision and false
offer targets. No experimental prompt has replaced the app's selector.

| Priority | Evidence | Next check |
| --- | --- | --- |
| 1. Decide when to stay quiet | In 15 cases calling for silence, the app's prompt offered four cards and the finalist offered two. | On development topics, pair a routine action with the same action plus an explicit personal meaning. Require support in both entries. Track lost useful cards alongside false offers. |
| 2. Choose and describe the connection | All 25 positives had evidence available. The current prompt stayed silent seven times and chose a different passage once. Both prompts could add unsupported details even with an exact quote. | Complete the independent review. Separate wrong passage, misleading quote boundaries and unsupported observations. Test rejecting unsupported people, motives or emotions. |
| 3. Find evidence in longer journals | Current retrieval reached 99/100 positives in short histories. In the [older benchmark](echo.md#known-issue-with-echo-selection-quality-and-benchmark-runtime) it missed 11/80 in 250-entry histories. | Retest mixed paragraphs with longer histories before choosing a different search strategy. |
| 4. Deliver promptly under load | In the [local simulation](#local-latency), p95 time to a card reached 18.49 s at 20 writers. The wait to start work reached 17.09 s. | Repeat bursts on representative hardware with realistic provider limits before changing worker concurrency. |

Finish the frozen comparison using [the pilot checkpoints](#continue-the-pilot).
Both pilot variants used GPT-OSS 120B on Groq. This isolates the prompt change
but leaves the effect of model choice unknown. For model comparisons, use
`--selector-model` on development cases. Replay identical synthetic
development pairs in the same order with the same prompt and response schema.
Change only the selector model and record its route and inference settings.
Blindly rate the results and compare false offers, missed connections, unsupported
claims, invalid outputs, latency and cost. Keep Voyage and the shortlist fixed.

Keep new experiments on development cases and reserve fresh topics for independent
validation. For each run, append a dated result with the corpus and variants,
counts and missing cases, uncertainty, failure IDs, review status, decision and
next test. Keep credentials and journal content out of the record.

## Calibrate the judgment

These examples illustrate judgment and are separate from the frozen cases.

| Earlier writing | New writing | Appropriate response |
| --- | --- | --- |
| I stayed another hour because I couldn't bear disappointing my supervisor. | I agreed to host the whole family because I didn't want to let them down. | Quote the earlier sentence. “In both moments, the thought of disappointing someone seems to have weighed on your answer.” |
| I spent all night polishing the email for fear of sounding stupid. | I sent the proposal with rough edges and felt okay about it. | Quote the earlier sentence. “You sound more at ease sending something imperfect this time.” A permanent change would be a stronger claim than the evidence allows. |
| The afternoon vanished while Dad and I fixed his old radio. | Dad and I built a shelf and lost track of the time. I loved every minute. | Quote the earlier sentence. “Time seems to have slipped by both times you made something together.” |
| Everyone talked over me at the meeting. I felt invisible. | The meeting link expired. | Silence. A technical problem says nothing about exclusion. |
| I really miss my friends. | I ate alone tonight. | Silence. The writer has given no indication of loneliness today. |

A tentative sentence can still invent a feeling. Ask what the writer actually
said in each entry. Check the selected boundaries too. A verbatim quote can
include an unrelated sentence or omit the word that reverses the meaning.

## Offline checks

Run from `backend/` with MongoDB on localhost. Each benchmark creates and drops
a randomly named local database. Reports, local reviews and vectors belong
under the ignored `.cache/echo/` directory. No real accounts or journal exports
are inputs to this suite.

```sh
uv sync --frozen
uv run pytest -n 2 tests/test_echo*.py
uv run python -m scripts.echo_quality --suite recognition --report .cache/echo/mock.jsonl
uv run python -m scripts.echo_quality --summarize .cache/echo/mock.jsonl
uv run python -m scripts.echo_performance --sizes 100 --writers 1 --report .cache/echo/small.jsonl
```

The default uses hashed words and skips selection. This checks the pipeline.
A mock run cannot provide a semantic quality score. CI also exercises the real
editor against the isolated browser fixture, including delayed polling, a
timestamp conflict on resume, dismissals, follow-up writing and anchored chat.

## Corpus and protocol

Recognition v1 has 50 independently authored situations per split. Each supplies
two positives and two negatives. Each synthetic writer has 18 dated earlier
entries, including competing personal passages and everyday details. Each probe
runs independently against its own fixed history. Current probes never become
historical candidates. The primary label and current cue must both occur in
the selected pair. V1 has a single primary passage per positive. The legacy
suite also includes partial matches with a lower ranking gain.

Each split contains 20 each of recurrence, cross-situation connection, change
and buried evidence, plus 15 joys and 5 subtle connections. Negatives have 25
each of superficial similarities, routine details, ambiguous situations and
unrelated thoughts. Shared background text and repeated themes make cases
correlated. The balanced mix does not estimate prevalence in real journals.
Use the longer legacy archives alongside these short histories.

Keep the files in `scripts/recognition/` frozen. The tests pin both generated
corpus hashes. Tune on development only. Freeze one finalist before running
held-out selection. After changing a model or prompt based on held-out
observations, use fresh topics for the next independent evaluation.

## Live synthetic experiments

Use only accounts with paid overage disabled. Set VOYAGE_API_KEY and either
GROQ_API_KEY or OPENROUTER_API_KEY in the ignored root environment file.
Keep keys out of command arguments and reports. The recognition runner uses the standard
Voyage endpoint and defaults to Groq GPT-OSS 120B. It applies the
production schema and prompt for the baseline through a direct HTTP request
to expose response usage and retry timing. The evidence experiment adds a
current sentence index to the synthetic response schema. No chat fallback
or live journal route is used.

```sh
# Retrieval only. Repeat with sentence, combined and diverse.
uv run --env-file ../.env python -m scripts.echo_quality --suite recognition \
  --provider voyage --variant baseline --report .cache/echo/retrieval.jsonl

# Smoke test with three decisions, then continue up to 32 in the same report.
export ECHO_BYTE_BUDGET=4000000
uv run --env-file ../.env python -m scripts.echo_quality --suite recognition \
  --provider voyage --selector-calls 3 --report .cache/echo/demo-base.jsonl
uv run --env-file ../.env python -m scripts.echo_quality --suite recognition \
  --provider voyage --selector-calls 32 --resume --report .cache/echo/demo-base.jsonl
uv run --env-file ../.env python -m scripts.echo_quality --suite recognition \
  --provider voyage --variant grounded --selector-calls 32 --report .cache/echo/demo-grounded.jsonl
uv run python -m scripts.echo_quality --compare .cache/echo/demo-base.jsonl .cache/echo/demo-grounded.jsonl

# Development only. Keep the grounded instruction and change the selector.
uv run --env-file ../.env python -m scripts.echo_quality --suite recognition \
  --provider voyage --variant grounded --selector-calls 32 \
  --selector-model openrouter/meta/muse-ember-1.1:free --report .cache/echo/demo-muse.jsonl
uv run python -m scripts.echo_quality --compare .cache/echo/demo-grounded.jsonl .cache/echo/demo-muse.jsonl
```

The [Muse Ember route](https://openrouter.ai/meta/muse-ember-1.1:free) uses
the same strict response schema, temperature zero and 1,024 output tokens.
The benchmark requests low reasoning effort. OpenRouter must honor the
zero-retention, no-collection, required-parameters and no-fallback settings.
Check the actual provider, finish reason and reported cost in each row.
Truncation counts as an error even if the partial text parses as JSON.
If a run stops early, compare only equal prefixes and verify candidate order.
Both held-out variants stay on the frozen Groq route.

Use one live run at a time. Cache warming embeds the entire selected split
even for a three-decision smoke test. The byte budget bounds selector payloads
for this report. It cannot establish remaining free tokens or cap an account's
spending. On a quota stop, wait for the free allowance to reset before resuming.
No automatic paid fallback is available. Use separate report paths for retrieval
and live selection. The default report name includes the split, model profile,
variant and repeat number. Set an explicit path when varying the run mode.

| Variant | Difference from baseline |
| --- | --- |
| baseline | Current structured queries, diversified shortlist and production prompt |
| sentence | Search each current sentence |
| combined | Search both current passages and individual sentences |
| diverse | Rank combined results by best similarity plus support from other queries |
| grounded | Keep baseline retrieval and require direct evidence in both moments |
| evidence | Also require and validate an explicit current sentence index |
| finalist | Frozen winner for comparison, baseline retrieval and the grounded instruction |

Use `--selector-calls 200` for a full split. It specifies the total desired
number, including completed rows. The runner checkpoints after each decision.
Use the same options, same report and `--resume` after interruption. A different
model, split, corpus, prompt, variant or repeat requires a new file. The
manifest records configuration and usage. The metrics file reports counts,
95% Wilson intervals, missing cases, scenario breakdowns and failure IDs.
The JSONL contains synthetic evidence for individual inspection.

Use `--repeat 2` and `--repeat 3` with separate files and the same small number
of development cases. Use `--stability FIRST SECOND THIRD` to compare the fixed
prefix across all runs. Agreement requires the same decision and exact quote.
The comparison excludes cases with an error in any repeat and lists them
separately in the individual reports.

For independent validation run `--split heldout` with `--variant baseline` and
`--variant finalist` using identical counts. Compare only matching cases.
The paired comparison resamples whole topics 2,000 times and lists case IDs
for wins and regressions. Absolute Wilson intervals treat cases independently
and can be too narrow because the four probes for a story share a history.

To inspect the paired results after submitting ratings, generate a separate
comparison page. It reveals both configurations. The quote check verifies
that the delivered span is in the source and matches the selected sentences.
The stricter boundary check counts relevant offers that contain only the
labeled passage. Additional context can be helpful or distracting, so review
those cases individually.

```sh
uv run python -m scripts.echo_review .cache/echo/demo-base.jsonl --against .cache/echo/demo-grounded.jsonl > .cache/echo/demo-comparison.html
```

## Independent review

```sh
uv run python -m scripts.echo_review .cache/echo/demo-base.jsonl --blind \
  --against .cache/echo/demo-grounded.jsonl > .cache/echo/demo-review.html
```

Open the standalone file locally. Read the current entry and inspect the earlier
history when needed. Rate each randomized option before revealing its label,
prompt variant and candidate order. Export ratings before closing the tab.
Import restores a partial review of the same pack. Give reviewers separate,
unrated copies and keep the reports and seed unchanged. This masks identities
in the interface. The embedded synthetic data is readable in the file source.

Score grounding, specificity, recognition value, restraint and expression
from 0 to 2. A pass requires 8/10, full grounding and restraint, a judgment to
show the offer, and no critical failure. Flag invented facts, unsupported motives,
diagnoses or misleading interpretations. Grade silence separately. Resolve
disputed labels and important disagreements before considering a rollout.

```sh
uv run python -m scripts.echo_review .cache/echo/demo-base.jsonl --blind \
  --against .cache/echo/demo-grounded.jsonl --ratings .cache/echo/first.json .cache/echo/second.json
```

The result reports the fraction of offers and positive cases with a relevant,
passing observation within the reviewed sample. Disagreement covers whether to
speak, critical failures and overall pass judgments. Sampling balances scenarios
and skips pairs with unresolved errors. Treat these as sample-specific measures.

## Continue the pilot

Run from `backend/`. The pilot's local files are separate from the `demo-*`
examples. The dated results below remain readable without the local cache.
Reproducing the exact review requires the original reports and sample settings.

| Files under `.cache/echo/` | Contents |
| --- | --- |
| `held-retrieval.jsonl` | All 200 held-out retrieval probes |
| `held-baseline.jsonl`, `held-finalist.jsonl` | First 40 decisions per variant, with matching `.manifest.json` and `.metrics.json` files |
| `held-delta.json` | Paired changes, confidence intervals and case IDs |
| `held-ai-ratings.json`, `held-ai-assessment.json` | Provisional unblinded AI ratings and scores, separate from human review |
| `performance.jsonl`, `concurrency.jsonl` | Simulated local load with one and three workers |

After exporting the independent review, run the following offline comparison.
Adjust the download path if necessary. Keep the baseline first, sample size 30
and seed 20. The same command without `--ratings` can recreate the blind HTML
on standard output.

```sh
uv run python -m scripts.echo_review .cache/echo/held-baseline.jsonl --blind \
  --against .cache/echo/held-finalist.jsonl --sample 30 --seed 20 \
  --ratings .cache/echo/held-ai-ratings.json "$HOME/Downloads/echo-ratings.json"
```

For the remaining 160 decisions per variant, preserve the original review by
copying both checkpoints once. Then use the live account precautions above.
Start with a total of 60 per variant and increase it in matched batches to 200.
Stop at the free quota and resume the same total after reset. Compare only
after both reports reach that total.

```sh
# Once, before the first extension
for variant in baseline finalist; do
  for suffix in jsonl manifest.json; do
    cp -n ".cache/echo/held-$variant.$suffix" ".cache/echo/continued-$variant.$suffix"
  done
done

# Live, one variant at a time
export ECHO_BYTE_BUDGET=4000000
total=60
for variant in baseline finalist; do
  uv run --env-file ../.env python -m scripts.echo_quality --suite recognition \
    --split heldout --provider voyage --variant "$variant" --selector-calls "$total" \
    --report ".cache/echo/continued-$variant.jsonl" --resume || break
done

uv run python -m scripts.echo_quality --compare \
  .cache/echo/continued-baseline.jsonl .cache/echo/continued-finalist.jsonl
```

## Engineering and product thresholds

- Aim for 95% evidence availability, 90% passage precision, 70% positive recall
  and fewer than 5% false offers on negatives. A result below 5% remains
  provisional if its upper 95% bound reaches 5%.
- Require exact quotations in all cases, zero foreign or invalid sources, and
  no serious unsupported claims. Review extra sentences separately.
- Only explicit null counts as selector silence. Report invalid spans, errors,
  missing cases and skipped decisions separately. No score changes production
  flags. Require independent product review and provider verification.
- Measure p95 save overhead of at most 50 ms, p95 save-to-visible latency under
  10 seconds and completion of at least 99% on indexed archives. Treat these
  as provisional local goals until measured on representative hardware.

## Local performance protocol

```sh
uv run python -m scripts.echo_performance --report .cache/echo/demo-performance.jsonl
uv run python -m scripts.echo_performance --writers 20 --workers 3 --report .cache/echo/demo-concurrency.jsonl
```

Default sizes are 100, 1,000 and 10,000 passages per writer. Each entry has 50
passages. Run 1, 5 and 20 simultaneous writers with fully indexed and half-ready
archives. An isolated process times real journal facade saves, MongoDB operations,
worker ticks, the evaluation route and current-offer polling. It simulates query
embedding and selection delays of 100 and 350 ms. Set `--embedding-ms`,
`--selector-ms`, `--poll-ms` or `--polls` to vary them. The app polls 30 times,
two seconds apart. An idle worker waits two seconds between checks. Busy workers
wait 200 ms. A partially indexed worker may respond sooner because it is busy.

The load test indexes one history with mock vectors and copies it to independent
owners for the burst. Initial and incremental timings exclude provider waits
and worker sleeps. The experiment disables periodic whole-population scans.
CPU is process time during the burst. Linux peak RSS is cumulative and includes
fixture setup. MongoDB bytes measure logical collection size. Save-to-visible
ends when polling sees a ready card. HTTP transport, browser painting, live
provider quotas and network delays are outside this measurement. Each scenario
is a single burst. Repeat before treating small differences as stable.

## Results from 2026-12-14

### Retrieval

Voyage Context 4 with 1,024 dimensions. Each row covers 100 positive cases.
The shortlist includes at most eight sources, and can have fewer because there
are only five results per current passage.

| Split and configuration | Primary first | Top five | Available | MRR | nDCG@5 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Development, current | 87 | 99 | 99 | .918 | .936 |
| Development, sentence queries | 81 | 92 | 92 | .855 | .872 |
| Development, combined queries | 88 | 97 | 97 | .920 | .932 |
| Development, combined with ranked voting | 88 | 97 | 97 | .921 | .934 |
| Held out, current | 88 | 99 | 99 | .925 | .942 |

Keep the existing retrieval for this comparison. The earlier 250-entry
archives showed more scope for sentence queries. These 18-entry histories are
easier to search, so this result cannot settle the best strategy at scale.

### Development selection

The first 32 cases of the fixed shuffle include 19 positives and 13 negatives.
All 19 positives had evidence in the shortlist. Each route used the same Groq
model. Token counts cover completed requests including reasoning.

| Instruction | Relevant / offers | Found / valid positives | False / valid negatives | Errors | Selector tokens |
| --- | ---: | ---: | ---: | ---: | ---: |
| Baseline | 10/17 | 10/19 | 6/13 | 0 | 26,850 |
| Grounded | 16/20 | 16/19 | 3/13 | 0 | 30,887 |
| Evidence index | 17/22 | 17/18 | 4/13 | 1 | 33,685 |

Grounded corrected 13 baseline decisions while losing four. Its estimated
drop in false offers was 23 percentage points, with a story bootstrap interval
from a 58 point drop to a 17 point increase. The evidence-index variant made
an invalid selection for one positive and more false offers. Freeze grounded
as the finalist for the next comparison.

Repeating the first six grounded decisions three times yielded four stable
decisions among five valid triples. One case had an invalid index in a repeat.
Treat this small result as a prompt to check stability in future runs.

An initial unblinded AI assessment of 30 sampled development pairs rated
2/16 baseline offers and 10/18 grounded offers as fully meaningful. The
baseline often wrote in the writer's voice. Grounded could still invent a
change of setting or assign an emotional meaning to a greeting. These are
provisional ratings by one model. Independent human review is outstanding.

### Muse Ember 1.1 on OpenRouter

**2026-12-14 · Keep the existing selector.** We tested
`meta/muse-ember-1.1:free` on the first shuffled development cases. We verified
that the candidate excerpts and order matched the earlier Groq run. Both used
the grounded instruction, strict schema, temperature zero, low reasoning effort
and a 1,024-token output cap. The endpoints behaved differently.

* **With Echo's provider constraints**, OpenRouter routed to Google. Of the
  first five cases, four hit the output limit and one correctly returned
  silence. HTTP 429 stopped the planned 32-case run. A separate retry of
  `development-29-change` with a 4,096-token cap and a requested reasoning
  budget of 256 still ended at the length limit after 24.3 seconds.
* **Synthetic diagnostic only.** OpenRouter rejected the Meta endpoint when
  zero retention was required. A separate replay of 12 synthetic inputs pinned
  Meta with data collection denied and fallback off, omitting the zero-retention
  requirement for that diagnostic. No real writing was used. This endpoint is
  ineligible for journal processing. OpenRouter reported zero cost for the runs.

| First 12 development cases | Groq GPT-OSS 120B | Muse Ember via Meta |
| --- | ---: | ---: |
| Valid decisions | 12/12 | 11/12 |
| Intended passage on positives | 6/7 | 7/7 |
| Unwanted cards on valid negatives | 1/5 | 0/4 |
| Median selector time on valid decisions | 1.83 s | 6.72 s |

The one truncated Meta response was the same negative where Groq offered
an unwanted card (`development-00-superficial`). Both stayed quiet on the
four other negatives. We cannot infer better restraint. On the 11 valid
pairs, Muse corrected one choice (`development-16-change`). It connected
starting a draft without approval to previously waiting for permission.
Groq matched an incidental mention of relief. Three of Muse's seven observations
ended in questions. Review whether those questions put pressure on the writer.

Local files under `.cache/echo/` include `muse-grounded.jsonl` for the constrained
run and `muse-zdr-comparison.html` for its results. Open `muse-review.html` for
the separate 11-pair blind diagnostic, then `muse-comparison.html` for all 12
outcomes. The diagnostic used a separate local replay outside the regular
runner. Recheck reliable structured responses under the required privacy
settings before investing in a larger comparison. The held-out set is untouched.

### Local latency

One burst per cell on the local machine. All 156 trials with the single worker
returned a card from the deterministic fixture. Maximum observed additional
p95 save latency was 6.7 ms. A returned card here demonstrates delivery only.

| Passages per writer | 1 writer | 5 writers | 20 writers | 20 writers, half indexed |
| --- | ---: | ---: | ---: | ---: |
| 100 | 4.02 s | 6.09 s | 16.42 s | 14.49 s |
| 1,000 | 4.03 s | 6.06 s | 18.31 s | 16.32 s |
| 10,000 | 4.03 s | 7.68 s | 18.49 s | 16.31 s |

Values are p95 save-to-visible latencies. At 10,000 passages and 20 simultaneous
writers, the p95 time to start evaluation was 17.09 s and MongoDB search took
128 ms at p95. The fixture used 40,960,000 raw vector bytes per writer.
The process peaked at roughly 1.35 GiB across the run, including database
seeding. A three-worker experiment reduced the fully indexed 20-writer p95 to
8.29, 10.26 and 10.27 seconds respectively. The 120 additional simulated saves
all produced cards. This experiment excludes provider contention. Production
worker concurrency remains unchanged.

### Held-out selection pilot and decision

Keep Echo disabled. The first 40 held-out probes included 25 positives and
15 negatives. Both runs had 40 valid decisions and used the same candidate
retrieval. Every positive had labeled evidence in the shortlist.

| Measure | Baseline | Grounded finalist | Proposed threshold |
| --- | ---: | ---: | ---: |
| Relevant among displayed offers | 17/22 (77.3%) | 22/27 (81.5%) | ≥90% |
| Positive cases with a relevant offer | 17/25 (68%) | 22/25 (88%) | ≥70% |
| Unwanted offers on negatives | 4/15 (26.7%) | 2/15 (13.3%) | <5% |
| Wrong passage on positives | 1/25 | 3/25 | Monitor separately |
| Exact quotations | 22/22 | 27/27 | 100% |
| Selector p50 / p95 | 1.67 / 3.48 s | 1.89 / 4.22 s | Measure separately from polling |

The finalist fixed nine decisions and regressed on two. The 95% paired
bootstrap intervals include zero for precision, recall and false-offer rate.
The false-offer Wilson interval is 3.7% to 37.9%. These observations are
insufficient for promotion.

In the sample of 30 pairs, an unblinded AI review rated 11/19 finalist
offers and 2/17 baseline offers as fully meaningful. Three finalist observations
had critical failures. One attributed a feeling to an ordinary action. Another
introduced a personal explanation unsupported by the text. Both selectors
could incorrectly resolve a pronoun using an unrelated name elsewhere in the
entry. Exact quotations alone cannot establish observation quality.

### Cases to revisit after blind review

| Case ID | Observed behavior | Judgment to check |
| --- | --- | --- |
| `heldout-49-ambiguous` | An old password recalled shared laughter. Today the writer simply typed a password. Both models brought back the laughter. | Stay silent. The new entry says nothing about the memory or even whether this was the same password. |
| `heldout-39-buried` | Both models found the relevant regret about snapping at someone. Both named Mo from a nearby sentence as the person meant by “him.” | The connection can stand without guessing a name. Passage scoring counted both as successes. |
| `heldout-12-transfer` | The writer checked the result before watching a match because uncertainty felt bad. The baseline found reading a book's ending first. The finalist picked driving-test nerves. | Prefer the specific shared response to suspense over a general similarity in mood. |

### Run accounting

The suite recorded 174,963 selector tokens across 188 development, repeat
and held-out calls, excluding the separate provider smoke test. Larger
comparisons need multiple free-quota windows. [Continue the pilot](#continue-the-pilot)
from copies so the original review IDs remain usable.
