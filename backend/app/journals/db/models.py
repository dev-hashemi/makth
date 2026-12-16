from datetime import datetime, timezone
from typing import Optional, Dict, Any
from pymongo import IndexModel
from beanie import Document
from pydantic import ConfigDict, Field, field_validator, model_validator

from app.journals.utils.tag_names import valid_tag_characters


class Journal(Document):
    """Journal document model for MongoDB."""

    user_id: str = Field(..., description="User ID who owns this journal")
    title: Optional[str] = Field(default=None, max_length=200)
    content_json: Dict[str, Any] = Field(
        default_factory=lambda: {"type": "doc", "content": []},
        description="Tiptap JSON AST document structure"
    )
    content_text: str = Field(
        default="",
        description="Auto-derived plain text content from content_json"
    )
    search_text: str = Field(
        default="",
        description="Normalized searchable text derived from title and content_text",
    )
    word_count: int = Field(
        default=0,
        ge=0,
        description="Derived word count of content_text",
    )
    tags: list[str] = Field(default_factory=list)
    rumination_index: Optional[float] = Field(
        default=None, ge=0.0, le=1.0,
        description="Real-time rumination signal (0-1). >= 0.70 triggers grounding in chat."
    )

    revision: int = 0
    client_id: Optional[str] = None
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    updated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

    @field_validator("title", mode="before")
    @classmethod
    def truncate_title(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        if isinstance(v, str):
            cleaned = " ".join(v.split())
            if len(cleaned) > 200:
                return cleaned[:197].rstrip() + "..."
            return cleaned
        return v

    @field_validator("tags")
    @classmethod
    def validate_tags(cls, v: list[str]) -> list[str]:
        if len(v) > 20:
            raise ValueError("Maximum 20 tags allowed")
        for tag in v:
            if len(tag) > 50:
                raise ValueError(f"Tag exceeds maximum length of 50 characters: '{tag[:30]}...'")
            if not valid_tag_characters(tag):
                raise ValueError(
                    f"Tag '{tag}' contains invalid characters. "
                    "Only letters, numbers, spaces, underscores, and hyphens are allowed."
                )
        return v

    @model_validator(mode="after")
    def populate_word_count(self) -> "Journal":
        if self.word_count == 0 and self.content_text:
            self.word_count = len(self.content_text.split())
        return self

    class Settings:
        name = "journals"
        indexes = [
            IndexModel([("user_id", 1), ("client_id", 1)], unique=True,
                       partialFilterExpression={"client_id": {"$type": "string"}}),
            "user_id",
            "created_at",
            "tags",
            [("user_id", 1), ("created_at", -1)],
            [("user_id", 1), ("tags", 1)],
        ]

    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "user_id": "507f1f77bcf86cd799439011",
                "title": "My First Journal Entry",
                "content": "Today was a great day for reflection...",
                "tags": ["personal", "reflection"]
            }
        }
    )
