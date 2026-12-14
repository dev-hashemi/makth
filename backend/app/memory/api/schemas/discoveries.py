from typing import Optional
from pydantic import BaseModel, Field


class PatternExcerptResponse(BaseModel):
    entryId: str
    quote: str
    entryDate: Optional[str] = None


class PatternCardResponse(BaseModel):
    id: str
    description: str
    evidence: str
    excerpts: list[PatternExcerptResponse] = Field(default_factory=list)


class JourneyStateResponse(BaseModel):
    status: str = Field(..., description="'empty' (before model output) or 'active' (after model output)")
    firstEntryDate: Optional[str] = None
    lastEntryDate: Optional[str] = None


class DiscoveriesResponse(BaseModel):
    status: str = "ok"
    journey: JourneyStateResponse
    patterns: list[PatternCardResponse] = Field(default_factory=list)
