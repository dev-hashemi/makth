"""Resumable synthetic evaluation cache. Only batch identical provider inputs."""

import asyncio
import hashlib
import json
import time
from pathlib import Path

import httpx
import numpy as np

from app.ai.embeddings import Embeddings


class SyntheticCache:
    def __init__(self, client: Embeddings, directory: Path):
        self.client = client
        self.directory = directory
        self.hits = self.misses = 0
        self.batch_ms: list[float] = []
        directory.mkdir(exist_ok=True, parents=True)

    async def embed(
        self, docs: list[list[str]], query: bool = False
    ) -> list[np.ndarray]:
        p = self.client.profile
        flat = query or p.mode == "independent"
        units = [(s,) for d in docs for s in d] if flat else list(map(tuple, docs))
        profile = p.model_dump(exclude={"chunker", "target", "maximum"})
        paths = {
            u: self.directory
            / (
                hashlib.sha256(json.dumps([profile, query, u]).encode()).hexdigest()
                + ".npy"
            )
            for u in units
        }
        missing = [u for u, path in paths.items() if not path.exists()]
        self.hits += len(paths) - len(missing)
        self.misses += len(missing)
        while missing:
            n = size = count = 0
            for u in missing:
                size += sum(len(s.encode()) + 32 for s in u)
                count += len(u)
                if n and (
                    count > self.client.capabilities.batch_size
                    or size > self.client.capabilities.byte_limit
                ):
                    break
                n += 1
            batch = missing[:n]
            for attempt in range(4):
                try:
                    start = time.perf_counter()
                    if query:
                        matrix = await self.client.embed_queries([u[0] for u in batch])
                        result = np.split(matrix, n)
                    else:
                        result = await self.client.embed_documents(
                            [list(u) for u in batch]
                        )
                    self.batch_ms.append(round(1000 * (time.perf_counter() - start), 2))
                    break
                except httpx.HTTPStatusError as exc:
                    if exc.response.status_code != 429 or attempt == 3:
                        raise
                    await asyncio.sleep(61)
            for u, a in zip(batch, result, strict=True):
                path = paths[u]
                tmp = path.with_suffix(".tmp.npy")
                np.save(tmp, a)
                tmp.replace(path)
            del missing[:n]
        arrays = {u: np.load(path, allow_pickle=False) for u, path in paths.items()}
        if flat:
            return [np.vstack([arrays[(s,)] for s in d]) for d in docs]
        return [arrays[u] for u in units]
