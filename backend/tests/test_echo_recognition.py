"""Regression coverage for synthetic recognition runs and product review."""

import json
from collections import Counter
from pathlib import Path

import httpx
import pytest

from app.ai.embeddings import Embeddings
from scripts.echo_quality import score
from scripts.recognition import histories
from scripts.recognition.metrics import compare, consistency, metrics
from scripts.recognition.review import Rating, assess, pack, render_blind
from scripts.recognition.runner import digest
from scripts.recognition.variants import evidence_input, ranked, verify_evidence


def test_frozen_corpora() -> None:
    seen = set()
    for split, checksum in [
        (
            "development",
            "0b2ad4047c2c6388ccb410fe4386ff7b641f165cc400ff3b33b19b7074c1065d",
        ),
        ("heldout", "de1aecccf1c95fcdbce14d9b3cfd5e5e06f4f49dba340cb3fb678480c987f6f4"),
    ]:
        data = histories(split)
        assert digest(data) == checksum
        probes = [q for _, qs in data for q in qs]
        assert len({q.key for q in probes}) == 200
        assert Counter(q.scenario for q in probes) == {
            "buried": 20,
            "subtle": 5,
            "joy": 15,
            "change": 20,
            "transfer": 20,
            "recurrence": 20,
            "routine": 25,
            "superficial": 25,
            "unrelated": 25,
            "ambiguous": 25,
        }
        for entries, qs in data:
            assert len(entries) == len(set(entries)) == 18
            for q in qs:
                assert sum(q.primary in t for t in entries) == 1
                assert q.cue in q.text
                assert q.cue not in seen
                seen.add(q.cue)


def fixture_rows() -> list[dict]:
    _, probes = histories("development")[0]
    result = []
    for q, outcome in zip(
        probes, ["relevant", "error", "silent", "untested"], strict=True
    ):
        r = score(q, [{"current": q.cue, "past": [q.primary]}])
        r.update(
            q.labels(),
            outcome=outcome,
            run="a",
            corpus="v1",
            repeat=1,
            variant="baseline",
        )
        if outcome == "relevant":
            r.update(
                quote=q.primary,
                observation="</script><b>test</b>",
                date="2025-01-01",
                exact=True,
            )
        result.append(r)
    return result


def test_proportions_and_paired_changes() -> None:
    rows = fixture_rows()
    assert rows[0]["ndcg5"] == 1
    values = metrics(rows)
    assert values["errors"] == values["untested"] == 1
    assert values["rates"]["positive_recall"]["n"] == 1
    assert values["rates"]["false_offer_rate"]["ci95"][1] > 0.05
    other = [dict(r, run="b") for r in rows]
    other[0].update(outcome="silent")
    comparison = compare(rows, list(reversed(other)))
    assert comparison["valid_pairs"] == 2
    assert comparison["regressions"] == [rows[0]["case_id"]]
    assert comparison["delta"]["positive_recall"]["change"] == -1
    for wrong in [
        other[:-1],
        other + other,
        [],
        [dict(r, corpus="other") for r in other],
    ]:
        with pytest.raises(ValueError):
            compare(rows, wrong)
    report = consistency(
        rows, [dict(r, repeat=2) for r in other], [dict(r, repeat=3) for r in rows]
    )
    assert report["agreement"]["rate"] == 0.5


def test_reviews_blind_safe_and_independent() -> None:
    rows = fixture_rows()
    bundle = pack(rows, None, 30, 20)
    assert len(bundle["cases"]) == 2
    assert bundle == pack(rows, None, 30, 20)
    assert "</script><b>" not in render_blind(bundle)
    good = {"show": True, "scores": [2, 2, 2, 2, 2], "critical": False, "comment": ""}
    quiet = dict(good, show=False, scores=[])
    ratings = {
        f"{i}-0": good if "quote" in c["variants"][0] else quiet
        for i, c in enumerate(bundle["cases"])
    }
    first = {"pack": bundle["id"], "ratings": ratings}
    second = json.loads(json.dumps(first))
    for value in second["ratings"].values():
        if value["show"]:
            value["critical"] = True
    result = assess(bundle, [first, second])
    assert result["disagreement_rate"]["rate"] == 0.5
    assert result["reviews"][1]["a"]["meaningful_per_offer"]["rate"] == 0
    assert not Rating(**dict(good, scores=[1, 2, 2, 2, 2])).passes(True)
    assert not Rating(**dict(good, scores=[2, 2, 2, 1, 2])).passes(True)
    with pytest.raises(ValueError):
        assess(bundle, [dict(first, pack="wrong")])


def test_evidence_indices_and_ranking() -> None:
    pairs = [{"current": "I ran. I laughed.", "past": ["It made me smile."]}]
    prompt, fmt = evidence_input(pairs)
    assert json.loads(prompt)[0]["current"] == ["I ran.", "I laughed."]
    assert "current_sentence" in str(fmt)
    choice = {
        "candidate": 0,
        "start": 0,
        "end": 0,
        "current_sentence": 1,
        "observation": "Moment of joy.",
    }
    raw, cue = verify_evidence(json.dumps({"choice": choice}), pairs)
    assert cue == "I laughed." and "current_sentence" not in raw
    with pytest.raises(IndexError):
        verify_evidence(json.dumps({"choice": dict(choice, current_sentence=2)}), pairs)
    hits = [[(0.88, "a", "rev", 1), (0.87, "b", "rev", 0)], [(0.86, "b", "rev", 3)]]
    assert ranked(hits) == [(0, "b", "rev", 0), (0, "a", "rev", 1)]


@pytest.mark.asyncio
async def test_synthetic_run_and_resume(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    import argparse

    from scripts.recognition import runner

    real = histories("development")
    monkeypatch.setattr(runner, "histories", lambda _: real[:1])
    monkeypatch.setenv("GROQ_API_KEY", "test")
    monkeypatch.setenv("VOYAGE_API_KEY", "test")
    monkeypatch.setenv("ECHO_BYTE_BUDGET", "50000")

    async def no_sleep(_):
        pass

    monkeypatch.setattr(runner.asyncio, "sleep", no_sleep)
    monkeypatch.setattr(
        runner,
        "Embeddings",
        lambda profile: Embeddings(runner.Profile(provider="mock", model="mock")),
    )
    calls = []

    async def send(self, url, json, headers):
        calls.append(url)
        request = httpx.Request("POST", url)
        if len(calls) == 2:
            return httpx.Response(429, request=request, headers={"retry-after": "120"})
        return httpx.Response(
            200,
            request=request,
            json={
                "usage": {"total_tokens": 15},
                "choices": [{"message": {"content": '{"choice":null}'}}],
            },
        )

    monkeypatch.setattr(httpx.AsyncClient, "post", send)
    path = tmp_path / "results.jsonl"
    args = argparse.Namespace(
        provider="voyage",
        selector_model=runner.MODEL,
        selector_calls=4,
        selector_delay=0,
        selector_start=0,
        sentence_queries=False,
        variant="baseline",
        repeat=1,
        split="development",
        cache=tmp_path,
        report=path,
        compare=None,
        stability=None,
        summarize=None,
        resume=False,
    )
    with pytest.raises(SystemExit, match="429"):
        await runner.evaluate(args)
    assert len(runner.read_rows(path)) == 1
    args.resume = True
    await runner.evaluate(args)
    assert len(runner.read_rows(path)) == 4 and len(calls) == 5
    args.variant = "combined"
    with pytest.raises(SystemExit, match="different"):
        await runner.evaluate(args)

    monkeypatch.setenv("OPENROUTER_API_KEY", "free-test")
    args.variant = "baseline"
    args.selector_model = runner.MUSE
    with pytest.raises(SystemExit, match="different"):
        await runner.evaluate(args)
    args.split = "heldout"
    with pytest.raises(SystemExit, match="held-out"):
        await runner.evaluate(args)

    async def muse(self, url, json, headers):
        assert url == "https://openrouter.ai/api/v1/chat/completions"
        assert headers["Authorization"] == "Bearer free-test"
        assert json["model"] == "meta/muse-ember-1.1:free"
        assert json["provider"] == {
            "zdr": True,
            "data_collection": "deny",
            "allow_fallbacks": False,
            "require_parameters": True,
        }
        assert json["response_format"]["json_schema"]["strict"]
        assert json["reasoning"] == {"effort": "low"}
        assert "extra_body" not in json and "api_key" not in json
        reason = next(reasons)
        return httpx.Response(
            200,
            request=httpx.Request("POST", url),
            json={
                "provider": "Google",
                "usage": {"total_tokens": 15, "cost": 0},
                "choices": [
                    {"finish_reason": reason, "message": {"content": '{"choice":null}'}}
                ],
            },
        )

    reasons = iter(["length", "stop", "stop", "stop"])
    monkeypatch.setattr(httpx.AsyncClient, "post", muse)
    args.split = "development"
    args.report = tmp_path / "muse.jsonl"
    await runner.evaluate(args)
    rows = runner.read_rows(args.report)
    assert rows[0]["error"] == "truncated" and rows[0]["outcome"] == "error"
    assert rows[1]["outcome"] == "silent" and rows[1]["cost"] == 0
    from scripts.recognition.review import comparison_html

    page = comparison_html(runner.read_rows(path), rows)
    assert runner.MODEL in page and runner.MUSE in page


@pytest.mark.asyncio
async def test_conflicting_work_and_expired_consent(
    test_user, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Use real jobs, two worker leases, partial history and stale source cleanup."""
    import asyncio
    from datetime import datetime, timedelta

    from bson import ObjectId

    from app.echo.engine import Engine, purge
    from app.echo.routes import offer

    monkeypatch.setenv("ECHO_ENABLED", "true")
    monkeypatch.setenv("ECHO_PROFILE", '{"provider":"mock","model":"mock"}')
    e = Engine()
    uid = test_user["user_id"]
    await e.db.users.update_one(
        {"_id": ObjectId(uid)}, {"$set": {"preferences.echo": True}}
    )
    quote = "این یک خاطره است 🌱"

    async def journal(owner: str, text: str, day: int) -> dict:
        moment = datetime(2024, 1, 1) + timedelta(days=day)
        j = {
            "user_id": owner,
            "created_at": moment,
            "updated_at": moment,
            "content_text": text,
        }
        await e.db.journals.insert_one(j)
        return j

    await journal(str(ObjectId()), quote, 1)
    await journal(uid, "An older message.", 1)
    source = await journal(uid, quote, 2)
    await e.tick()
    assert await e.db.echo_vectors.count_documents({"status": "pending"}) == 1
    current = await journal(uid, quote, 3)
    calls = []

    async def decide(self, prompt: str, *, explain: bool = True) -> str:
        calls.append(prompt)
        return '{"candidate":0,"start":0,"end":0,"observation":"A little echo."}'

    monkeypatch.setattr(Engine, "choose", decide)
    await asyncio.gather(e.request(uid, current), e.request(uid, current))
    other = Engine()
    other.next_scan = float("inf")
    await asyncio.gather(e.tick(), other.tick())
    assert len(calls) == 1
    card = await offer(e, uid)
    assert card["quote"] == quote and card["source"] == str(source["_id"])
    assert await offer(e, str(ObjectId())) is None
    await purge(uid, str(source["_id"]))
    assert await offer(e, uid) is None
    # Revoking consent during selection must prevent a ready result.
    later = await journal(uid, quote, 4)
    await e.request(uid, later)

    async def disable(self, prompt: str, *, explain: bool = True) -> str:
        await self.db.users.update_one(
            {"_id": ObjectId(uid)}, {"$set": {"preferences.echo": False}}
        )
        await purge(uid)
        return await decide(self, prompt)

    monkeypatch.setattr(Engine, "choose", disable)
    await e.tick()
    assert len(calls) == 2
    assert await e.db.echo_jobs.count_documents({"uid": uid}) == 0
    assert await e.db.echo_vectors.count_documents({"uid": uid}) == 0


@pytest.mark.asyncio
async def test_exhausted_worker_retries_do_not_display_an_offer(
    test_user, monkeypatch: pytest.MonkeyPatch
) -> None:
    from datetime import datetime

    from bson import ObjectId

    from app.echo.engine import Engine
    from app.echo.routes import offer

    monkeypatch.setenv("ECHO_ENABLED", "true")
    monkeypatch.setenv("ECHO_PROFILE", '{"provider":"mock","model":"mock"}')
    e = Engine()
    uid = test_user["user_id"]
    await e.db.users.update_one(
        {"_id": ObjectId(uid)}, {"$set": {"preferences.echo": True}}
    )
    await e.db.journals.insert_one(
        {
            "user_id": uid,
            "content_text": "I miss the shore.",
            "created_at": datetime(2025, 1, 1),
        }
    )
    await e.tick()
    current = {
        "user_id": uid,
        "content_text": "I miss the waves.",
        "created_at": datetime(2025, 1, 2),
    }
    await e.db.journals.insert_one(current)
    await e.request(uid, current)

    async def fail(prompt: str, *, explain: bool = True) -> str:
        raise TimeoutError()

    monkeypatch.setattr(e, "choose", fail)
    for _ in range(4):
        await e.db.echo_jobs.update_many({"uid": uid}, {"$set": {"due": 0}})
        await e.tick()
    job = await e.db.echo_jobs.find_one({"uid": uid})
    assert job["status"] == "failed" and job["attempts"] == 4
    assert await offer(e, uid) is None


def test_thresholds_and_paired_report() -> None:
    from scripts.recognition.metrics import breakdown
    from scripts.recognition.review import comparison_html

    rows = fixture_rows()
    report = breakdown(rows)
    assert report["not_run"] == 196
    pending = report["quality_checks"]["pending"]
    assert "complete held-out run" in pending
    assert "insufficient negative cases to establish <5%" in pending
    assert "unresolved errors or untested cases" in pending
    html = comparison_html(rows, [dict(r, run="b") for r in rows])
    assert "2 paired decisions" in html
    assert "</script><b>" not in html
    rows[2]["outcome"] = "wrong"
    rows[2]["exact"] = False
    assert set(breakdown(rows)["quality_checks"]["below_target"]) == {
        "precision",
        "false_offer_rate",
        "exact_quote",
    }


def test_invalid_review_does_not_produce_a_score() -> None:
    bundle = pack(fixture_rows(), None, 30, 20)
    with pytest.raises(ValueError, match="Finish all cases"):
        assess(bundle, [{"pack": bundle["id"], "ratings": {}}])


def test_frozen_finalist_and_legacy_prompts() -> None:
    from app.echo.selector import PROMPT
    from scripts.recognition.runner import system_prompt

    assert system_prompt("baseline") == PROMPT
    assert system_prompt("finalist") == system_prompt("grounded")
    assert system_prompt("evidence") != system_prompt("finalist")
    assert (
        digest(system_prompt("finalist"))
        == "25582e340621c728b58eddf3ab465c82459519fd5b96e5a42b3b0552f8787631"
    )


def test_performance_statistics_are_json_numbers() -> None:
    from scripts.echo_performance import stats

    values = stats([1, 3, 5])
    assert values["p50"] == 3 and values["p95"] == 4.8
    assert (
        json.loads(json.dumps({"within_target": values["p95"] < 10}))["within_target"]
        is True
    )
