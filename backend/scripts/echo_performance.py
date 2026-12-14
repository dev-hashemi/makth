"""Local synthetic load test. Measure the real save, queue, scan and polling paths.

Run as a separate process. The fixture always uses a disposable local database,
a deterministic selector and mock embeddings. It never reads credentials.
"""

import argparse
import asyncio
import json
import os
import resource
import time
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import datetime, timedelta
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

import numpy as np
from motor.motor_asyncio import AsyncIOMotorClient, AsyncIOMotorDatabase

from app.ai.embeddings import Embeddings, Profile
from app.auth.db.models import User, UserPreferences
from app.core.deps.database import init_database
from app.echo import engine
from app.echo.passages import Passage
from app.echo.routes import Evaluation, current, evaluate
from app.echo.search import Repository
from app.journals.deps import (
    get_journal_config,
    get_journal_facade,
    get_journal_repository,
    get_tag_repository,
)
from scripts.recognition.runner import now

clock = time.perf_counter


def stats(values: list[float]) -> dict:
    if not values:
        return {"n": 0}
    p50, p95, peak = np.percentile(values, [50, 95, 100])
    return {
        "n": len(values),
        "p50": round(float(p50), 2),
        "p95": round(float(p95), 2),
        "max": round(float(peak), 2),
    }


def doc(text: str) -> dict:
    return {
        "type": "doc",
        "content": [{"type": "paragraph", "content": [{"type": "text", "text": text}]}],
    }


class TimedEngine(engine.Engine):
    def __init__(self, args: argparse.Namespace) -> None:
        super().__init__()
        self.args = args
        self.samples = {}
        self.queued = {}

    def record(self, name: str, elapsed: float) -> None:
        self.samples.setdefault(name, []).append(elapsed * 1000)

    @contextmanager
    def timer(self, name: str) -> Iterator[None]:
        start = clock()
        try:
            yield
        finally:
            self.record(name, clock() - start)

    async def choose(self, prompt: str, *, explain: bool = True) -> str:
        with self.timer("selector"):
            await asyncio.sleep(self.args.selector_ms / 1000)
            return '{"candidate":0,"start":0,"end":0,"observation":"Both entries mention practice."}'

    async def evaluate(
        self, row: dict, j: dict, p: Profile, client: Embeddings, parts: list[Passage]
    ) -> dict:
        self.record("queue_to_evaluation", clock() - self.queued[row["uid"]])
        return await super().evaluate(row, j, p, client, parts)


async def scenario(
    db: AsyncIOMotorDatabase,
    args: argparse.Namespace,
    size: int,
    writers: int,
    partial: bool,
) -> dict:
    await init_database(db)
    e = TimedEngine(args)
    facade = get_journal_facade(
        get_journal_repository(), get_tag_repository(), get_journal_config()
    )
    users = [
        await User(
            email=f"writer{i}@example.org", preferences=UserPreferences(echo=True)
        ).insert()
        for i in range(writers)
    ]
    for collection in (db.echo_vectors, db.echo_jobs):
        await collection.create_index([("status", 1), ("due", 1)])
        await collection.create_index([("uid", 1), ("entry", 1)])
    await db.echo_vectors.create_index([("uid", 1), ("profile", 1), ("created", -1)])
    entries = []
    for n in range(0, size, 50):
        text = "\n\n".join(
            f"Practice session {k} made me feel calm."
            for k in range(n, min(n + 50, size))
        )
        date = datetime(2020, 1, 1) + timedelta(minutes=n)
        entries.append(
            {
                "content_text": text,
                "content_json": doc(text),
                "created_at": date,
                "updated_at": date,
            }
        )
    # Index one full history through actual worker ticks. Replicate the resulting
    # vectors for other users with new owner, revision, epoch and entry identities.
    uid = str(users[0].id)
    await db.journals.insert_many([dict(j, user_id=uid) for j in entries])
    start = clock()
    e.next_scan = float("inf")
    await e.reconcile(uid)
    for _ in entries:
        await e.tick()
    index_seconds = clock() - start
    template = (
        await db.echo_vectors.find({"uid": uid, "status": "ready"})
        .sort("created", 1)
        .to_list(None)
    )
    if sum(len(v["offsets"]) for v in template) != size:
        raise RuntimeError("Unexpected passage count")
    old = await db.journals.find_one({"user_id": uid})
    await db.journals.update_one(
        {"_id": old["_id"]},
        {
            "$set": {
                "updated_at": datetime.now(),
                "content_text": "I enjoyed practice.",
                "content_json": doc("I enjoyed practice."),
            }
        },
    )
    with e.timer("incremental_reindex"):
        await e.reconcile(uid, incremental=True)
        await e.tick()
    await db.journals.replace_one({"_id": old["_id"]}, old)
    await e.reconcile(uid)
    await e.tick()
    for user in users[1:]:
        owner = str(user.id)
        state = await e.init_state(owner)
        ids = (
            await db.journals.insert_many([dict(j, user_id=owner) for j in entries])
        ).inserted_ids
        for first in range(0, len(ids), 30):
            await db.echo_vectors.insert_many(
                [
                    dict(
                        v,
                        _id=f"{owner}:{e.profile.key}:{entry}",
                        entry=str(entry),
                        uid=owner,
                        epoch=state["epoch"],
                    )
                    for entry, v in zip(
                        ids[first : first + 30],
                        template[first : first + 30],
                        strict=True,
                    )
                ]
            )
        await db.echo_state.update_one({"_id": owner}, {"$set": {"scanned": True}})
    if partial:
        await db.echo_vectors.update_many(
            {"created": {"$lt": entries[len(entries) // 2]["created_at"]}},
            {
                "$set": {"status": "pending", "due": time.time()},
                "$unset": {"vectors": "", "offsets": ""},
            },
        )
    initial_ready = await db.echo_vectors.count_documents({"status": "ready"})
    query = doc("I feel calm after practice again.")

    async def write(user: User, active: bool) -> str | None:
        with e.timer("save_on" if active else "save_off"):
            saved = await facade.create_journal(str(user.id), None, query)
        if not active:
            await db.journals.delete_one({"_id": saved.id})
            return
        saved_at = clock()
        confirmed = await e.journal(str(user.id), str(saved.id))
        e.queued[str(user.id)] = clock()
        status = await evaluate(
            Evaluation(entry_id=str(saved.id), updated_at=confirmed["updated_at"]),
            user,
            e,
        )
        for _ in range(args.polls):
            if status["status"] != "pending":
                break
            await asyncio.sleep(args.poll_ms / 1000)
            status = await current(user, e)
        if status["status"] == "ready":
            e.record("save_to_visible", clock() - saved_at)
        return status["status"]

    async def worker() -> None:
        while True:
            await asyncio.sleep(0.2 if await e.tick() else 2)

    original_nearest = engine.nearest
    original_chunks = engine.chunks

    class Delayed(engine.Embeddings):
        async def _batch(self, docs: list[list[str]], query: bool) -> np.ndarray:
            with e.timer("query_embedding" if query else "background_embedding"):
                await asyncio.sleep(args.embedding_ms / 1000)
                return await super()._batch(docs, query)

    async def nearest(repo: Repository, queries: np.ndarray) -> list:
        with e.timer("mongo_search"):
            return await original_nearest(repo, queries)

    def chunks(j: dict, p: Profile) -> list[Passage]:
        with e.timer("extraction"):
            return original_chunks(j, p)

    os.environ["ECHO_ENABLED"] = "false"
    await asyncio.gather(*(write(u, False) for u in users))
    os.environ["ECHO_ENABLED"] = "true"
    with (
        patch.object(engine, "Embeddings", Delayed),
        patch.object(engine, "nearest", nearest),
        patch.object(engine, "chunks", chunks),
    ):
        cpu = time.process_time()
        start = clock()
        tasks = [asyncio.create_task(worker()) for _ in range(args.workers)]
        try:
            outcomes = await asyncio.gather(*(write(u, True) for u in users))
        finally:
            for task in tasks:
                task.cancel()
            for result in await asyncio.gather(*tasks, return_exceptions=True):
                if isinstance(result, Exception):
                    raise result
        duration = clock() - start
        cpu = time.process_time() - cpu
    finished = outcomes.count("ready")
    latencies = {name: stats(v) for name, v in e.samples.items()}
    save_cost = latencies["save_on"]["p95"] - latencies["save_off"]["p95"]
    return {
        "passages": size,
        "writers": writers,
        "partial": partial,
        "initial_ready_entries": initial_ready,
        "index_seconds": round(index_seconds, 3),
        "raw_vector_bytes_per_writer": size * e.profile.dimensions * 4,
        "mongo_bytes": (await db.command("collStats", "echo_vectors"))["size"],
        "cpu_seconds": round(cpu, 3),
        "process_peak_kib": resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,
        "offers_per_second": round(finished / duration, 3),
        "completion": finished / writers,
        "outcomes": outcomes,
        "latency_ms": latencies,
        "checks": {
            "save_overhead_ms": round(save_cost, 2),
            "under_50_ms": save_cost <= 50,
            "within_10_seconds": latencies.get("save_to_visible", {}).get(
                "p95", float("inf")
            )
            < 10000,
            "completion_99pct": finished / writers >= 0.99,
        },
    }


async def run(args: argparse.Namespace) -> None:
    os.environ.update(
        ECHO_ENABLED="true", ECHO_PROFILE='{"provider":"mock","model":"mock"}'
    )
    mongo = AsyncIOMotorClient(
        "mongodb://localhost:27017", serverSelectionTimeoutMS=3000
    )
    args.report.parent.mkdir(exist_ok=True, parents=True)
    try:
        with args.report.open("x") as out:
            for size in args.sizes:
                for count in args.writers:
                    for partial in (False, True):
                        db = mongo["echo_perf_" + uuid4().hex]
                        try:
                            row = await scenario(db, args, size, count, partial)
                            row.update(
                                at=now(),
                                mock=True,
                                config=dict(vars(args), report=str(args.report)),
                            )
                            print(json.dumps(row), file=out, flush=True)
                            print(
                                size,
                                count,
                                partial,
                                row["completion"],
                                row["latency_ms"].get("save_to_visible"),
                                flush=True,
                            )
                        finally:
                            await mongo.drop_database(db.name)
    finally:
        mongo.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--sizes", nargs="+", type=int, default=[100, 1000, 10000])
    parser.add_argument("--writers", nargs="+", type=int, default=[1, 5, 20])
    parser.add_argument("--workers", type=int, default=1)
    parser.add_argument("--embedding-ms", type=int, default=100)
    parser.add_argument("--selector-ms", type=int, default=350)
    parser.add_argument("--poll-ms", type=int, default=2000)
    parser.add_argument("--polls", type=int, default=30)
    parser.add_argument(
        "--report", type=Path, default=Path(".cache/echo/performance.jsonl")
    )
    args = parser.parse_args()
    if (
        min(args.sizes) < 100
        or min(args.writers) < 1
        or args.workers < 1
        or min(args.poll_ms, args.polls) < 1
        or min(args.embedding_ms, args.selector_ms) < 0
    ):
        parser.error(
            "Use positive writer and polling counts, non-negative delays and at least 100 passages"
        )
    asyncio.run(run(args))
