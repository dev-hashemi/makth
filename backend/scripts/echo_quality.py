"""Run synthetic histories through Engine.evaluate in a disposable local MongoDB."""

import argparse
import asyncio
import json
import math
import os
from pathlib import Path
from statistics import mean
from uuid import uuid4

import numpy as np
from bson import ObjectId
from motor.motor_asyncio import AsyncIOMotorClient

from app.ai.embeddings import Embeddings, Profile
from app.auth.db.models import UserPreferences
from app.echo.engine import Engine, chunks, revision
from app.echo.passages import Passage, split
from app.echo.selector import Choice, select
from scripts.echo_cache import SyntheticCache
from scripts.echo_cases import Probe, histories


class EvaluationEngine(Engine):
    """Capture exactly what the production selector receives."""

    def __init__(self, db, live: bool):
        self.db = db
        self.live = live
        self.pairs = []
        self.raw = None
        self.error = None

    async def preferences(self, uid: str) -> UserPreferences:
        return UserPreferences(echo=True)  # Synthetic records only.

    async def choose(self, prompt: str, *, explain: bool = True) -> str:
        self.pairs = json.loads(prompt)
        if self.live:
            for attempt in range(3):
                try:
                    self.raw = await select(
                        prompt, self.reserve, synthetic=True, explain=explain
                    )
                    break
                except Exception as exc:  # noqa: BLE001 - retain error class only
                    if getattr(exc, "status_code", None) == 429 and attempt < 2:
                        await asyncio.sleep(20)
                        continue
                    self.error = type(exc).__name__
                    break
        return self.raw or "null"


class Queries:
    def __init__(self, vectors: dict):
        self.vectors = vectors

    async def embed_queries(self, texts: list[str]) -> np.ndarray:
        return np.vstack([self.vectors[t] for t in texts])


def grade(probe: Probe, text: str) -> int:
    if probe.kind == "negative":
        return 0
    if probe.primary in text:
        return 2
    return int(bool(probe.related) and probe.related in text)


def score(probe: Probe, pairs: list[dict]) -> dict:
    grades = [
        grade(probe, " ".join(pair["past"])) if probe.cue in pair["current"] else 0
        for pair in pairs
    ]
    row = {
        "writer": probe.writer,
        "topic": probe.topic,
        "kind": probe.kind,
        "split": probe.split,
        "grades": grades,
        "current": probe.text,
        "candidates": pairs,
    }
    if probe.kind != "negative":
        dcg = sum((2**g - 1) / math.log2(i + 2) for i, g in enumerate(grades[:5]))
        row.update(
            rank=grades.index(2) + 1 if 2 in grades else 0,
            ndcg5=dcg / (3 + (1 / math.log2(3) if probe.related else 0)),
            expected=probe.primary,
        )
    return row


def summary(rows: list[dict]) -> dict:
    pos = [r for r in rows if r["kind"] != "negative"]
    neg = [r for r in rows if r["kind"] == "negative"]
    correct = sum(r["outcome"] == "relevant" for r in pos)
    offers = sum(r["outcome"] in {"relevant", "wrong"} for r in rows)
    false = sum(r["outcome"] == "wrong" for r in neg)
    valid_pos = sum(r["outcome"] in {"relevant", "wrong", "silent"} for r in pos)
    valid_neg = sum(r["outcome"] in {"wrong", "silent"} for r in neg)
    return {
        "offer_precision": round(correct / offers, 4) if offers else None,
        "positive_recall": round(correct / valid_pos, 4) if valid_pos else None,
        "false_offer_rate": round(false / valid_neg, 4) if valid_neg else None,
        "cases": len(rows),
        "positives": len(pos),
        "first": sum(r["rank"] == 1 for r in pos),
        "top5": sum(0 < r["rank"] <= 5 for r in pos),
        "available": sum(bool(r["rank"]) for r in pos),
        "any_relevant": sum(any(r["grades"]) for r in pos),
        "ndcg5": round(mean(r["ndcg5"] for r in pos), 4) if pos else None,
        "negatives": len(neg),
        "errors": sum(r["outcome"] == "error" for r in rows),
        "wrong_positive_quotes": sum(r["outcome"] == "wrong" for r in pos),
        "missed_by_selector": sum(r["outcome"] == "silent" for r in pos),
        "correct_quotes": correct,
        "false_offers": false,
        "abstentions": sum(r["outcome"] == "silent" for r in neg),
        "untested": sum(r["outcome"] == "untested" for r in rows),
    }


def journal(uid: str, text: str, date: int) -> dict:
    return {"_id": ObjectId(), "user_id": uid, "created_at": date, "content_text": text}


async def run(args: argparse.Namespace) -> None:
    p = Profile()
    if args.provider == "mock":
        p = Profile(provider="mock", model="mock")
    elif args.provider == "voyage-independent":
        p = Profile(model="voyage-4-large", mode="independent")
    cache = SyntheticCache(Embeddings(p), args.cache)
    data = histories()

    def parts(text: str) -> list[str]:
        return [s.read(text) for s in chunks({"content_text": text}, p)]

    docs = [parts(t) for entries, _ in data for t in entries]

    def current_parts(text: str) -> list[Passage]:
        if args.sentence_queries:
            return split(text, p.target, p.maximum, "sentence")
        return chunks({"content_text": text}, p)

    questions = [
        [s.read(q.text) for s in current_parts(q.text)]
        for _, probes in data
        for q in probes
    ]
    matrices = iter(await cache.embed(docs))
    vectors = await cache.embed(questions, True)
    client = Queries(
        {
            t: v
            for ts, vs in zip(questions, vectors, strict=True)
            for t, v in zip(ts, vs, strict=True)
        }
    )
    mongo = AsyncIOMotorClient(
        "mongodb://localhost:27017", serverSelectionTimeoutMS=3000
    )
    db = mongo["echo_eval_" + uuid4().hex]
    rows = []
    # Round-robin through writers and kinds, sampling held-out topics first.
    sample = [
        data[w][1][3 * i + k]
        for i in [*range(15, 25), *range(15)]
        for offset in range(4)
        for k in range(3)
        for w in [(offset + k + i) % 4]
    ]
    uids = []
    try:
        for entries, _ in data:
            uid = str(ObjectId())
            uids.append(uid)
            past = [journal(uid, t, i) for i, t in enumerate(entries)]
            await db.journals.insert_many(past)
            await db.echo_vectors.insert_many(
                [
                    {
                        "uid": uid,
                        "entry": str(j["_id"]),
                        "profile": p.key,
                        "revision": revision(j),
                        "created": j["created_at"],
                        "status": "ready",
                        "vectors": next(matrices).astype("<f4").tobytes(),
                    }
                    for j in past
                ]
            )
        with args.report.open("x") as out:
            for index, q in enumerate(sample):
                live = (
                    args.selector_start
                    <= index
                    < args.selector_start + args.selector_calls
                )
                if live and index > args.selector_start:
                    await asyncio.sleep(args.selector_delay)
                uid = uids[q.writer]
                current = journal(uid, q.text, 1000)
                await db.journals.insert_one(current)
                row = {
                    "uid": uid,
                    "entry": str(current["_id"]),
                    "revision": revision(current),
                }
                engine = EvaluationEngine(db, live)
                try:
                    offer = await engine.evaluate(
                        row, current, p, client, current_parts(q.text)
                    )
                except (ValueError, IndexError) as exc:
                    if engine.raw is None:
                        raise
                    engine.error = type(exc).__name__
                    offer = {}
                if not engine.pairs:
                    raise RuntimeError("No candidates reached selector")
                result = score(q, engine.pairs)
                result["selector"] = os.getenv("ECHO_SELECTOR_MODEL") if live else None
                result["outcome"] = "untested"
                if engine.live:
                    if offer:
                        old = await engine.journal(uid, offer["source"])
                        quote = old["content_text"][offer["start"] : offer["end"]]
                        chosen = Choice.model_validate_json(engine.raw)
                        matched = q.cue in engine.pairs[chosen.candidate][
                            "current"
                        ] and grade(q, quote)
                        result.update(
                            quote=quote,
                            observation=offer["observation"],
                            outcome="relevant" if matched else "wrong",
                        )
                    elif engine.raw and engine.raw.strip() == "null":
                        result["outcome"] = "silent"
                    else:
                        result.update(
                            outcome="error", error=engine.error or "invalid response"
                        )
                rows.append(result)
                print(json.dumps(result), file=out, flush=True)
    finally:
        await mongo.drop_database(db.name)
        mongo.close()
    print(
        json.dumps(
            dict(
                profile=p.model_dump(),
                sentence_queries=args.sentence_queries,
                selector=os.getenv("ECHO_SELECTOR_MODEL")
                if args.selector_calls
                else None,
                tokens=cache.client.tokens,
                **{
                    name: summary([r for r in rows if r["split"] == name])
                    for name in ("development", "heldout")
                },
            )
        )
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--provider", choices=["mock", "voyage", "voyage-independent"], default="mock"
    )
    parser.add_argument("--sentence-queries", action="store_true")
    parser.add_argument("--cache", type=Path, default=Path(".cache/echo"))
    parser.add_argument("--report", type=Path)
    parser.add_argument("--selector-start", type=int, default=0)
    parser.add_argument("--selector-delay", type=float, default=0.0)
    parser.add_argument("--selector-calls", type=int, default=0)
    from scripts.recognition.runner import add_arguments, evaluate

    add_arguments(parser)
    args = parser.parse_args()
    if args.suite == "recognition" or args.compare or args.stability or args.summarize:
        asyncio.run(evaluate(args))
        raise SystemExit
    if args.selector_model:
        parser.error("--selector-model requires --suite recognition")
    if not args.report:
        parser.error("Choose --report for the legacy suite")
    if (
        args.selector_start < 0
        or not 0 <= args.selector_calls <= 300 - args.selector_start
    ):
        parser.error("Choose a selector range within the 300 probes")
    if args.selector_delay < 0:
        parser.error("Delay cannot be negative")
    if args.report.exists():
        parser.error("Choose a new report path")
    if args.selector_calls and not (
        os.getenv("ECHO_SELECTOR_MODEL") and int(os.getenv("ECHO_BYTE_BUDGET", "0")) > 0
    ):
        parser.error("Set ECHO_SELECTOR_MODEL and ECHO_BYTE_BUDGET for this test")
    asyncio.run(run(args))
