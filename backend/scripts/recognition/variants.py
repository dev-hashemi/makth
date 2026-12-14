"""Synthetic-only retrieval and selector experiments."""

import json
from copy import deepcopy

from pydantic import BaseModel, ConfigDict, Field

from app.echo.passages import split
from app.echo.selector import PROMPT, SCHEMA, Choice

GROUND = """
A coincidence is not a connection. Require a specific experience in BOTH excerpts.
Ask whether the connection still holds without supplying any missing feeling or intent.
If either side only describes an event, object or person without that experience, return null.
A person saving a seat does not imply loneliness. Being alone does not imply loneliness.
Small pleasures count too. If the writer now welcomes what they used to fear, name
that contrast lightly without declaring a lasting change. Use only the two moments.
Address the writer as you. Never impersonate them in the first person. Name the specific
connection in plain language without referring to passages or the act of analysis."""


def instruction(variant: str) -> str:
    extra = ""
    if variant == "evidence":
        extra = """
The current field is a sentence list. Also identify the one zero-based current_sentence
that explicitly supports the connection to the selected past span. If none, return null."""
    return PROMPT + GROUND + extra


def ranked(matches: list) -> list:
    """Combine best similarity with support from multiple query perspectives."""
    votes = {}
    for q, group in enumerate(matches):
        seen = set()
        for rank, (similarity, entry, rev, index) in enumerate(group):
            if entry in seen:
                continue
            seen.add(entry)
            best, support = votes.get(entry, (None, 0))
            item = (similarity, q, entry, rev, index)
            votes[entry] = (max(best, item) if best else item, support + 1 / (1 + rank))
    ordered = sorted(votes.values(), key=lambda v: v[0][0] + 0.04 * v[1], reverse=True)
    return [best[1:] for best, _ in ordered[:8]]


class Evidence(Choice):
    current_sentence: int = Field(ge=0)


class EvidenceDecision(BaseModel):
    model_config = ConfigDict(strict=True, extra="forbid")
    choice: Evidence | None


def sentences(text: str) -> list[str]:
    return [s.read(text) for s in split(text, mode="sentence")]


def evidence_input(pairs: list[dict]) -> tuple[str, dict]:
    schema = deepcopy(SCHEMA)
    choice = schema["properties"]["choice"]["anyOf"][1]
    choice["properties"]["current_sentence"] = {"type": "integer"}
    choice["required"].append("current_sentence")
    return json.dumps(
        [dict(p, current=sentences(p["current"])) for p in pairs], ensure_ascii=False
    ), {
        "type": "json_schema",
        "json_schema": {"name": "echo_evidence", "strict": True, "schema": schema},
    }


def verify_evidence(raw: str, pairs: list[dict]) -> tuple[str, str | None]:
    choice = EvidenceDecision.model_validate_json(raw).choice
    if choice is None:
        return raw, None
    cue = sentences(pairs[choice.candidate]["current"])[choice.current_sentence]
    return json.dumps({"choice": choice.model_dump(exclude={"current_sentence"})}), cue
