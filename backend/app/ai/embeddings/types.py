import hashlib
import json
from dataclasses import dataclass
from typing import Literal, Protocol

from pydantic import BaseModel, ConfigDict, Field


class Profile(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")
    provider: str = "voyage"
    model: str = "voyage-context-4"
    revision: str = "1"
    dimensions: int = Field(1024, ge=1, le=8192)
    mode: Literal["contextual", "independent"] = "contextual"
    similarity: Literal["cosine"] = "cosine"
    normalization: Literal["l2"] = "l2"
    chunker: str = "structure"
    version: int = 1
    extraction_version: int = 1
    target: int = Field(80, ge=8, le=160)
    maximum: int = Field(160, ge=16, le=512)
    query_mode: Literal["query", "document"] = "query"

    @property
    def key(self):
        return hashlib.sha256(
            json.dumps(self.model_dump(), sort_keys=True).encode()
        ).hexdigest()


@dataclass(frozen=True)
class Capabilities:
    contextual: bool
    dimensions: tuple[int, ...]
    independent: bool = True
    query_mode: bool = True
    batch_size: int = 64
    # Conservative UTF-8 byte limits for each request, including a per-string margin.
    byte_limit: int = 30000


class Adapter(Protocol):
    key: str

    def capabilities(self, model: str) -> Capabilities: ...
    def request(
        self, p: Profile, docs: list[list[str]], query: bool
    ) -> tuple[str, dict, bool]: ...
    def decode(self, payload: dict, docs: list[list[str]], nested: bool) -> list: ...
