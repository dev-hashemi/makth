import base64
import hashlib
import re

import numpy as np

from .types import Adapter, Capabilities


def ordered(data, n):
    rows = sorted(data, key=lambda x: x["index"])
    if [x["index"] for x in rows] != list(range(n)):
        raise ValueError("Unexpected embedding indices")
    return rows


class IndexedResponse:
    def decode(self, payload, docs, nested):
        data = payload["data"]
        if nested and data and "data" in data[0]:
            rows = [
                r
                for group, d in zip(ordered(data, len(docs)), docs)
                for r in ordered(group["data"], len(d))
            ]
        else:
            rows = ordered(data, sum(map(len, docs)))
        return [self.vector(r["embedding"]) for r in rows]

    def vector(self, value):
        if isinstance(value, str):
            raise TypeError("Unexpected encoded vector")
        return value


class Perplexity(IndexedResponse):
    def vector(self, value):
        if isinstance(value, str):
            return np.frombuffer(base64.b64decode(value, validate=True), dtype=np.int8)
        return value

    url = "https://api.perplexity.ai/v1/embeddings"
    key = "PERPLEXITY_API_KEY"

    def capabilities(self, model):
        if not re.fullmatch(r"pplx-embed-v2-context-(0\.6|9)b", model):
            raise ValueError("Unverified Perplexity model")
        return Capabilities(True, (1024, 2048) if model.endswith("9b") else (1024,))

    def request(self, p, docs, query):
        nested = not query and p.mode == "contextual"
        body = {
            "model": p.model,
            "input": docs if nested else [x for d in docs for x in d],
            "input_type": "query" if query else "document",
            "dimensions": p.dimensions,
        }
        return self.url, body, nested


class OpenRouter(Perplexity):
    url = "https://openrouter.ai/api/v1/embeddings"
    key = "OPENROUTER_API_KEY"

    def capabilities(self, model):
        if model.startswith("perplexity/"):
            return super().capabilities(model.split("/", 1)[1])
        return Capabilities(False, ())

    def request(self, p, docs, query):
        url, body, nested = super().request(p, docs, query)
        body["provider"] = {
            "data_collection": "deny",
            "zdr": True,
            "allow_fallbacks": False,
            "require_parameters": True,
        }
        return url, body, nested


class Voyage(IndexedResponse):
    key = "VOYAGE_API_KEY"

    def capabilities(self, model):
        if model not in (
            "voyage-4-large",
            "voyage-4",
            "voyage-4-lite",
            "voyage-context-4",
        ):
            raise ValueError("Unverified Voyage model")
        return Capabilities(
            model == "voyage-context-4",
            (256, 512, 1024, 2048),
            independent=model != "voyage-context-4",
        )

    def request(self, p, docs, query):
        ctx = p.mode == "contextual"
        body = {
            "model": p.model,
            "input_type": "query" if query else "document",
            "output_dimension": p.dimensions,
        }
        body["inputs" if ctx else "input"] = (
            docs if ctx else [x for d in docs for x in d]
        )
        return (
            "https://api.voyageai.com/v1/"
            + ("contextualizedembeddings" if ctx else "embeddings"),
            body,
            ctx,
        )


class Mock:
    key = ""

    def capabilities(self, model):
        return Capabilities(True, ())

    def vector(self, text, width):
        v = np.zeros(width, dtype=np.float32)
        for word in re.findall(r"\w+", text.lower()) or [text]:
            v[
                int.from_bytes(hashlib.sha256(word.encode()).digest()[:4], "little")
                % width
            ] += 1
        return v


REGISTRY: dict[str, type[Adapter] | type[Mock]] = {
    "voyage": Voyage,
    "openrouter": OpenRouter,
    "perplexity": Perplexity,
    "mock": Mock,
}
