import asyncio
import json
import os

import httpx
import numpy as np

from .providers import REGISTRY, Mock
from .types import Profile


class Embeddings:
    def __init__(self, profile: Profile, api_key=None, transport=None, reserve=None):
        self.profile = profile
        self.adapter = REGISTRY[profile.provider]()
        self.capabilities = c = self.adapter.capabilities(profile.model)
        if (profile.mode == "contextual" and not c.contextual) or (
            profile.mode == "independent" and not c.independent
        ):
            raise ValueError("Unsupported document mode")
        if c.dimensions and profile.dimensions not in c.dimensions:
            raise ValueError("Unsupported dimensions")
        self.api_key = api_key or os.getenv(self.adapter.key)
        self.transport = transport
        self.reserve = reserve
        self.tokens = 0

    async def embed_documents(self, documents: list[list[str]]) -> list[np.ndarray]:
        return await self._embed(documents, False)

    async def embed_queries(self, queries: list[str]) -> np.ndarray:
        if not self.capabilities.query_mode:
            raise ValueError("Unsupported query mode")
        return np.vstack(await self._embed([[q] for q in queries], True))

    async def _embed(self, documents, query):
        batch = []
        size = count = 0
        results = []
        c = self.capabilities
        for doc in documents:
            if not doc:
                raise ValueError("Empty document")
            doc_cost = sum(len(x.encode()) + 32 for x in doc)
            if batch and (
                count + len(doc) > c.batch_size or size + doc_cost > c.byte_limit
            ):
                results.extend(await self._batch(batch, query))
                batch, size, count = [], 0, 0
            section = []
            for part in doc:
                cost = len(part.encode()) + 32
                if not part.strip() or cost > c.byte_limit:
                    raise ValueError("Invalid passage length")
                if count >= c.batch_size or size + cost > c.byte_limit:
                    if section:
                        batch.append(section)
                    results.extend(await self._batch(batch, query))
                    batch, section, size, count = [], [], 0, 0
                section.append(part)
                size += cost
                count += 1
            batch.append(section)
        if batch:
            results.extend(await self._batch(batch, query))
        out = []
        pos = 0
        for doc in documents:
            out.append(np.stack(results[pos : pos + len(doc)]))
            pos += len(doc)
        return out

    async def _batch(self, docs, query):
        p = self.profile
        width = p.dimensions
        if isinstance(self.adapter, Mock):
            raw = [self.adapter.vector(x, width) for d in docs for x in d]
        else:
            if not self.api_key:
                raise ValueError("Missing embedding credentials")
            url, body, nested = self.adapter.request(p, docs, query)
            async with httpx.AsyncClient(
                timeout=20, transport=self.transport
            ) as client:
                for attempt in range(3):
                    if self.reserve:
                        await self.reserve(len(json.dumps(body).encode()))
                    try:
                        response = await client.post(
                            url,
                            json=body,
                            headers={"Authorization": "Bearer " + self.api_key},
                        )
                        response.raise_for_status()
                        break
                    except (httpx.TransportError, httpx.HTTPStatusError) as exc:
                        if attempt == 2 or (
                            isinstance(exc, httpx.HTTPStatusError)
                            and exc.response.status_code < 500
                            and exc.response.status_code != 429
                        ):
                            raise
                        await asyncio.sleep(2**attempt)
            payload = response.json()
            self.tokens += payload.get("usage", {}).get("total_tokens", 0)
            raw = self.adapter.decode(payload, docs, nested)
        a = np.asarray(raw, dtype=np.float32)
        norm = np.linalg.norm(a, axis=1, keepdims=True)
        if (
            a.shape != (sum(map(len, docs)), width)
            or not np.isfinite(norm).all()
            or (norm == 0).any()
        ):
            raise ValueError("Invalid embedding")
        return a / norm
