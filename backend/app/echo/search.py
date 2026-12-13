"""Exact cosine search over normalized float32 rows. Each record is one entry."""

from typing import Protocol

import numpy as np


class Repository(Protocol):
    async def records(self): ...


class MemoryRepository:
    def __init__(self, rows):
        self.rows = rows

    async def records(self):
        for row in self.rows:
            yield row


class MongoRepository:
    def __init__(self, db, uid, profile, before, excluded):
        self.cursor = db.echo_vectors.find(
            {
                "uid": uid,
                "profile": profile,
                "created": {"$lt": before},
                "entry": {"$nin": excluded},
                "status": "ready",
            },
            {"entry": 1, "revision": 1, "vectors": 1, "offsets": 1},
        )

    async def records(self):
        async for row in self.cursor:
            yield row


async def nearest(repo: Repository, queries, k=5):
    # Bound peak memory for long archives. Keep only k candidates per query.
    best = [[] for _ in queries]
    rows = []
    matrix = []

    def flush():
        if not matrix:
            return
        block = np.vstack(matrix)
        for first in range(0, len(queries), 32):
            scores = np.einsum("ij,kj->ik", queries[first : first + 32], block)
            for i, s in enumerate(scores, first):
                top = np.argpartition(-s, min(k, len(s)) - 1)[:k]
                best[i] = sorted(
                    best[i] + [(float(s[j]), *rows[j]) for j in top], reverse=True
                )[:k]
        rows.clear()
        matrix.clear()

    async for row in repo.records():
        values = np.frombuffer(row["vectors"], dtype="<f4").reshape(
            -1, queries.shape[1]
        )
        rows.extend((row["entry"], row["revision"], i) for i in range(len(values)))
        matrix.append(values)
        if len(rows) >= 512:
            flush()
    flush()
    return best


def diverse(matches):
    seen = set()
    for level in range(5):
        for _, q, entry, rev, i in sorted(
            [
                (m[level][0], q, *m[level][1:])
                for q, m in enumerate(matches)
                if len(m) > level
            ],
            reverse=True,
        ):
            if entry in seen:
                continue
            yield q, entry, rev, i
            seen.add(entry)
            if len(seen) >= 8:
                break
        if len(seen) >= 8:
            break
