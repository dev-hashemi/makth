"""Replay fixed English writing histories through the Echo engine."""

import argparse
import asyncio
import hashlib
import json
import os
import subprocess
import time
from collections.abc import Iterable
from datetime import UTC, datetime, timedelta
from pathlib import Path
from random import Random
from uuid import uuid4

import httpx
from bson import ObjectId
from motor.motor_asyncio import AsyncIOMotorClient, AsyncIOMotorDatabase

from app.ai.embeddings import Embeddings, Profile
from app.echo.engine import chunks, revision
from app.echo.passages import split
from app.echo.selector import PROMPT, Choice, Decision, route
from scripts.echo_cache import SyntheticCache
from scripts.echo_quality import (
    EvaluationEngine,
    Queries,
    grade,
    journal,
    score,
    summary,
)
from scripts.recognition import VERSION, Case, histories
from scripts.recognition.metrics import breakdown, compare, consistency

MODEL = "groq/openai/gpt-oss-120b"
MUSE = "openrouter/meta/muse-ember-1.1:free"
VARIANTS = (
    "baseline",
    "sentence",
    "combined",
    "diverse",
    "grounded",
    "evidence",
    "finalist",
)


def add_arguments(parser: argparse.ArgumentParser) -> None:
    parser.add_argument("--suite", choices=("legacy", "recognition"), default="legacy")
    parser.add_argument("--selector-model", choices=(MODEL, MUSE))
    parser.add_argument(
        "--split", choices=("development", "heldout"), default="development"
    )
    parser.add_argument("--variant", choices=VARIANTS, default="baseline")
    parser.add_argument("--compare", nargs=2, type=Path)
    parser.add_argument("--stability", nargs=3, type=Path)
    parser.add_argument("--summarize", type=Path)
    parser.add_argument("--resume", action="store_true")
    parser.add_argument("--repeat", type=int, default=1, choices=(1, 2, 3))


def digest(value: object) -> str:
    return hashlib.sha256(
        json.dumps(value, sort_keys=True, default=str).encode()
    ).hexdigest()


def read_rows(path: Path) -> list[dict]:
    return [json.loads(line) for line in path.read_text().splitlines()]


def save(path: Path, content: str) -> None:
    temp = path.with_suffix(path.suffix + ".tmp")
    temp.write_text(content)
    temp.replace(path)


def now() -> str:
    return datetime.now(UTC).isoformat()


def system_prompt(variant: str) -> str:
    """The frozen finalist keeps structured retrieval and the grounded prompt."""
    if variant in ("grounded", "evidence", "finalist"):
        from scripts.recognition.variants import instruction

        return instruction(variant)
    return PROMPT


class Experiment(EvaluationEngine):
    def __init__(
        self,
        db: AsyncIOMotorDatabase,
        args: argparse.Namespace,
        http: httpx.AsyncClient,
    ) -> None:
        super().__init__(db, bool(args.selector_calls))
        self.args = args
        self.http = http
        self.stats = {"selector_tokens": 0, "requests": 0, "selector_ms": 0}
        self.system = system_prompt(args.variant)

    def shortlist(self, matches: list) -> Iterable[tuple[int, str, str, int]]:
        if self.args.variant == "diverse":
            from scripts.recognition.variants import ranked

            return ranked(matches)
        return super().shortlist(matches)

    async def choose(self, prompt: str, *, explain: bool = True) -> str:
        self.pairs = json.loads(prompt)
        if not self.live:
            return "null"
        # Use production routing constraints and schema with explicit benchmark
        # settings. Direct transport exposes usage, finish reasons and 429s.
        model = self.args.selector_model
        params = route(model, synthetic=True)
        key = params.pop("api_key")
        params["model"] = model.split("/", 1)[1]
        endpoint = "https://api.groq.com/openai/v1/chat/completions"
        if model == MUSE:
            endpoint = "https://openrouter.ai/api/v1/chat/completions"
            params.update(params.pop("extra_body"))
            params["reasoning"] = {"effort": "low"}
        if self.args.variant == "evidence":
            from scripts.recognition.variants import evidence_input

            prompt, params["response_format"] = evidence_input(self.pairs)
        body = dict(
            **params,
            temperature=0,
            max_tokens=1024,
            messages=[
                {"role": "system", "content": self.system},
                {"role": "user", "content": prompt},
            ],
        )
        for attempt in range(3):
            await self.reserve(len(json.dumps(body).encode()))
            start = time.perf_counter()
            self.stats["requests"] += 1
            response = await self.http.post(
                endpoint,
                json=body,
                headers={"Authorization": "Bearer " + key},
            )
            self.stats["selector_ms"] += round(1000 * (time.perf_counter() - start), 2)
            if response.status_code != 429 or attempt == 2:
                break
            wait = float(response.headers.get("retry-after", "12"))
            if wait > 60:
                break
            await asyncio.sleep(max(3, wait + 1))
        response.raise_for_status()
        data = response.json()
        self.stats["selector_tokens"] = data["usage"]["total_tokens"]
        choice = data["choices"][0]
        if model == MUSE:
            self.stats.update(
                provider=data.get("provider"),
                finish_reason=choice.get("finish_reason"),
                cost=data["usage"].get("cost"),
            )
            if choice.get("finish_reason") != "stop":
                raise ValueError("Incomplete selector response")
        raw = choice["message"]["content"]
        if self.args.variant == "evidence":
            from scripts.recognition.variants import verify_evidence

            raw, self.stats["current_sentence"] = verify_evidence(raw, self.pairs)
        decision = Decision.model_validate_json(raw)
        self.raw = decision.choice.model_dump_json() if decision.choice else "null"
        return self.raw


def parts(text: str, profile: Profile, variant: str) -> list:
    regular = chunks({"content_text": text}, profile)
    if variant in {"sentence", "combined", "diverse"}:
        sentences = split(text, profile.target, profile.maximum, "sentence")
        if variant == "sentence":
            return sentences
        return list(dict.fromkeys(regular + sentences))
    return regular


async def evaluate_case(
    engine: Experiment, uid: str, probe: Case, profile: Profile, client: Queries
) -> dict:
    current = journal(uid, probe.text, datetime(2026, 1, 1))
    await engine.db.journals.insert_one(current)
    row = {"uid": uid, "entry": str(current["_id"]), "revision": revision(current)}
    started = time.perf_counter()
    try:
        offer = await engine.evaluate(
            row,
            current,
            profile,
            client,
            parts(probe.text, profile, engine.args.variant),
        )
    except (ValueError, IndexError, KeyError, TypeError, httpx.TransportError) as exc:
        engine.error = (
            "truncated"
            if engine.stats.get("finish_reason") == "length"
            else type(exc).__name__
        )
        offer = {}
    result = score(probe, engine.pairs)
    result.update(
        probe.labels(),
        **engine.stats,
        elapsed_ms=round(1000 * (time.perf_counter() - started), 2),
        outcome="untested",
        repeat=engine.args.repeat,
    )
    if not engine.pairs:
        raise RuntimeError("No candidates reached the selector")
    if offer:
        old = await engine.journal(uid, offer["source"])
        if (
            not old
            or revision(old) != offer["source_revision"]
            or old["created_at"] >= current["created_at"]
        ):
            raise RuntimeError("Invalid source")
        quote = old["content_text"][offer["start"] : offer["end"]]
        chosen = Choice.model_validate_json(engine.raw)
        paired = probe.cue in (
            engine.stats.get("current_sentence")
            or engine.pairs[chosen.candidate]["current"]
        )
        valid = grade(probe, quote) if paired else 0
        result.update(
            outcome="relevant" if valid else "wrong",
            quote=quote,
            observation=offer["observation"],
            date=old["created_at"].date().isoformat(),
            chosen=chosen.candidate,
            exact=bool(
                quote
                and quote in old["content_text"]
                and " ".join(quote.split())
                == " ".join(
                    " ".join(
                        engine.pairs[chosen.candidate]["past"][
                            chosen.start : chosen.end + 1
                        ]
                    ).split()
                )
            ),
        )
    elif engine.live:
        if engine.raw == "null":
            result.update(outcome="silent")
        else:
            result.update(outcome="error", error=engine.error or "invalid_span")
    return result


async def evaluate(args: argparse.Namespace) -> None:
    if args.stability:
        print(json.dumps(consistency(*map(read_rows, args.stability)), indent=2))
        return
    if args.summarize:
        print(json.dumps(breakdown(read_rows(args.summarize)), indent=2))
        return
    if args.compare:
        print(json.dumps(compare(*map(read_rows, args.compare)), indent=2))
        return
    args.selector_model = args.selector_model or MODEL
    if args.split == "heldout" and (
        args.variant not in {"baseline", "finalist"}
        or args.repeat != 1
        or args.selector_model != MODEL
    ):
        raise SystemExit("Reserve held-out cases for the frozen Groq comparison")
    if (
        args.selector_start
        or args.sentence_queries
        or not 0 <= args.selector_calls <= 200
        or args.selector_delay < 0
    ):
        raise SystemExit("Use --variant, --resume and --selector-calls 0..200")
    if args.selector_calls and (
        args.provider == "mock" or int(os.getenv("ECHO_BYTE_BUDGET", "0")) <= 0
    ):
        raise SystemExit(
            "Live selection needs real embeddings and a positive test ECHO_BYTE_BUDGET"
        )
    if args.provider != "mock" and not os.getenv("VOYAGE_API_KEY"):
        raise SystemExit("Set VOYAGE_API_KEY")
    if args.selector_calls:
        route(args.selector_model, synthetic=True)
    profile = {
        "mock": Profile(provider="mock", model="mock"),
        "voyage": Profile(),
        "voyage-independent": Profile(model="voyage-4-large", mode="independent"),
    }[args.provider]
    data = histories(args.split)
    probes = [q for _, qs in data for q in qs]
    Random(821).shuffle(probes)
    suffix = "-muse" if args.selector_model == MUSE else ""
    path = (
        args.report
        or args.cache
        / f"{VERSION}-{args.split}-{args.provider}-{args.variant}-{args.repeat}{suffix}.jsonl"
    )
    path.parent.mkdir(parents=True, exist_ok=True)
    meta = path.with_suffix(".manifest.json")
    spec = {
        "version": VERSION,
        "corpus": digest(data),
        "profile": profile.model_dump(),
        "split": args.split,
        "variant": args.variant,
        "repeat": args.repeat,
        "selector": args.selector_model if args.selector_calls else None,
        "prompt": digest(system_prompt(args.variant)),
    }
    if args.selector_calls and args.selector_model == MUSE:
        spec.update(reasoning_effort="low", max_tokens=1024)
    revision_id = await asyncio.to_thread(
        subprocess.check_output, ["git", "rev-parse", "HEAD"], text=True
    )
    manifest = dict(
        **spec,
        started=now(),
        revision=revision_id.strip(),
        embedding_tokens=0,
        status="running",
    )
    rows = []
    if path.exists() or meta.exists():
        if not args.resume:
            raise SystemExit(f"{path} exists. Use --resume or a new report.")
        manifest = json.loads(meta.read_text())
        if any(manifest[k] != v for k, v in spec.items()):
            raise SystemExit("Cannot resume a different experiment")
        rows = read_rows(path) if path.exists() else []
        if [r["case_id"] for r in rows] != [q.key for q in probes[: len(rows)]]:
            raise SystemExit("Mismatched case order")
    limit = args.selector_calls or len(probes)
    if len(rows) > limit:
        raise SystemExit("The existing report already exceeds the requested limit")
    if any(r["run"] != digest(spec) for r in rows):
        raise SystemExit("The rows do not match the run manifest")
    if len(rows) == limit:
        print(json.dumps(dict(summary(rows), not_run=200 - len(rows))))
        return
    manifest.pop("http_status", None)
    manifest.update(status="running", requested=limit)
    save(meta, json.dumps(manifest, indent=2))
    cache = SyntheticCache(Embeddings(profile), args.cache)

    def texts(text: str, variant: str) -> list[str]:
        return [p.read(text) for p in parts(text, profile, variant)]

    docs = [texts(text, "baseline") for entries, _ in data for text in entries]
    queries = [texts(q.text, args.variant) for q in probes]
    mongo = AsyncIOMotorClient(
        "mongodb://localhost:27017", serverSelectionTimeoutMS=3000
    )
    db = mongo["echo_eval_" + uuid4().hex]
    try:
        if manifest.get("reserved_bytes"):
            await db.echo_budget.insert_one(
                {"_id": "requests", "used": manifest["reserved_bytes"]}
            )
        vectors = iter(await cache.embed(docs))
        answers = await cache.embed(queries, True)
        client = Queries(
            {
                t: v
                for ts, vs in zip(queries, answers, strict=True)
                for t, v in zip(ts, vs, strict=True)
            }
        )
        uids = []
        for entries, _ in data:
            uid = str(ObjectId())
            uids.append(uid)
            past = [
                journal(uid, t, datetime(2025, 1, 1) + timedelta(days=17 * i))
                for i, t in enumerate(entries)
            ]
            await db.journals.insert_many(past)
            await db.echo_vectors.insert_many(
                [
                    {
                        "uid": uid,
                        "entry": str(j["_id"]),
                        "profile": profile.key,
                        "revision": revision(j),
                        "created": j["created_at"],
                        "status": "ready",
                        "vectors": next(vectors).astype("<f4").tobytes(),
                    }
                    for j in past
                ]
            )
        async with httpx.AsyncClient(timeout=30) as http:
            for q in probes[len(rows) : limit]:
                engine = Experiment(db, args, http)
                result = await evaluate_case(engine, uids[q.writer], q, profile, client)
                result.update(
                    run=digest(spec),
                    corpus=spec["corpus"],
                    variant=args.variant,
                    archive_size=len(data[q.writer][0]),
                    selector=spec["selector"],
                )
                rows.append(result)
                save(
                    path,
                    "".join(json.dumps(r, ensure_ascii=False) + "\n" for r in rows),
                )
                if args.selector_calls and len(rows) < limit:
                    await asyncio.sleep(
                        max(
                            2.1,
                            args.selector_delay,
                            3.2
                            if args.selector_model == MUSE
                            else result["selector_tokens"] * 60 / 7600,
                        )
                        - min(2, result["selector_ms"] / 1000)
                    )
    except httpx.HTTPStatusError as exc:
        manifest["http_status"] = exc.response.status_code
        raise SystemExit(
            f"Provider stopped on HTTP {exc.response.status_code}. Resume after checking quota."
        ) from None
    finally:
        manifest.update(
            updated=now(),
            completed=len(rows),
            status="complete" if len(rows) == 200 else "partial",
            embedding_tokens=manifest["embedding_tokens"] + cache.client.tokens,
            selector_tokens=sum(r["selector_tokens"] for r in rows),
            requests=sum(r["requests"] for r in rows),
        )
        try:
            bucket = await db.echo_budget.find_one({"_id": "requests"})
            manifest.update(
                reserved_bytes=bucket["used"] if bucket else 0,
                cache_hits=manifest.get("cache_hits", 0) + cache.hits,
                cache_misses=manifest.get("cache_misses", 0) + cache.misses,
                embedding_batch_ms=manifest.get("embedding_batch_ms", [])
                + cache.batch_ms,
            )
            save(meta, json.dumps(manifest, indent=2))
            save(
                path.with_suffix(".metrics.json"), json.dumps(breakdown(rows), indent=2)
            )
        finally:
            await mongo.drop_database(db.name)
            mongo.close()
    print(json.dumps(dict(summary(rows), not_run=200 - len(rows))))
