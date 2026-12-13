"""Regression checks for the synthetic evaluation protocol."""

from pathlib import Path

import numpy as np
import pytest

from app.ai.embeddings import Embeddings, Profile
from scripts.echo_cache import SyntheticCache
from scripts.echo_cases import histories
from scripts.echo_quality import score, summary


def test_histories() -> None:
    archives = histories()
    assert len(archives) == 4
    for writer, (entries, probes) in enumerate(archives):
        assert len(entries) == len(set(entries)) == 250
        assert len(probes) == 75
        assert sum(q.split == "heldout" for q in probes) == 30
        for q in probes:
            assert q.writer == writer
            assert q.cue in q.text
            assert sum(q.primary in t for t in entries) == 1
            assert sum(q.related in t for t in entries) == 1


def test_evidence_requires_correct_pair_and_distinguishes_silence() -> None:
    positive, _, negative = histories()[2][1][:3]
    best = {"current": positive.cue, "past": [positive.primary]}
    partial = {"current": positive.cue, "past": [positive.related]}
    assert score(positive, [best, partial])["ndcg5"] == 1
    assert score(positive, [partial, best])["ndcg5"] < 1
    assert score(positive, [{**best, "current": "Unrelated."}])["rank"] == 0
    rows = [
        {**score(negative, [best]), "outcome": outcome}
        for outcome in ["silent", "error", "untested", "wrong"]
    ]
    counts = summary(rows)
    assert counts["offer_precision"] == 0
    assert counts["false_offer_rate"] == 0.5
    assert counts["positive_recall"] is None
    rows += [
        {**score(positive, [best]), "outcome": outcome}
        for outcome in ["relevant", "wrong", "silent", "error"]
    ]
    assert summary(rows)["positive_recall"] == round(1 / 3, 4)
    assert summary(rows)["offer_precision"] == round(1 / 3, 4)
    assert (
        counts["abstentions"]
        == counts["errors"]
        == counts["false_offers"]
        == counts["untested"]
        == 1
    )


@pytest.mark.asyncio
async def test_cache_preserves_context_and_query_boundaries(tmp_path: Path) -> None:
    client = Embeddings(Profile(provider="mock", model="mock"))
    cache = SyntheticCache(client, tmp_path)
    docs = [["one", "two"], ["two", "one"], ["one", "two"]]
    result = await cache.embed(docs)
    assert len(list(tmp_path.glob("*.npy"))) == 2
    np.testing.assert_equal(result[0], result[2])
    np.testing.assert_equal(result[0], result[1][::-1])
    await cache.embed(docs, True)
    assert len(list(tmp_path.glob("*.npy"))) == 4
    await cache.embed([["one"]])
    assert len(list(tmp_path.glob("*.npy"))) == 5


def test_review_escapes_model_output() -> None:
    from scripts.echo_review import render

    probe = histories()[0][1][0]
    row = score(probe, [])
    row.update(outcome="error", error="<script>")
    report = render([row])
    assert "primary missed" in report
    assert "&lt;script&gt;" in report
    assert "<script>" not in report


def test_review_distinguishes_false_offers_and_misses() -> None:
    from scripts.echo_review import render

    pos, _, neg = histories()[0][1][:3]
    rows = [
        {**score(pos, []), "outcome": "silent"},
        {**score(neg, []), "outcome": "wrong", "quote": "irrelevant"},
    ]
    report = render(rows)
    assert "False offers (1)" in report
    assert "Missed connections (1)" in report
    assert "100.0%" in report
    assert "0.0%" in report
