from dataclasses import dataclass, field
from datetime import datetime
from typing import Any, Literal, Optional

from pydantic import BaseModel, Field

SourceFormat = Literal[
    "markdown",
    "text",
    "notion",
    "google_keep",
    "day_one",
    "makth_json",
]

DateSource = Literal[
    "metadata",
    "frontmatter",
    "filename",
    "heading",
    "file_mtime",
    "fallback_now",
]

ImportItemStatus = Literal[
    "created",
    "skipped_duplicate",
    "skipped_empty",
    "failed",
]


@dataclass
class ImportOptions:
    dry_run: bool = False
    include_notion_csv: bool = False
    skip_archived: bool = False


@dataclass
class NormalizedEntry:
    title: Optional[str]
    content_json: dict[str, Any]
    tags: list[str]
    created_at: datetime
    client_id: str
    source_format: SourceFormat
    date_source: DateSource
    source_name: str
    updated_at: Optional[datetime] = None
    warnings: list[str] = field(default_factory=list)


class ImportItemResult(BaseModel):
    filename: str
    status: ImportItemStatus
    title: str = ""
    created_at: Optional[datetime] = None
    date_source: Optional[DateSource] = None
    warnings: list[str] = Field(default_factory=list)
    error: Optional[str] = None


class ImportResponse(BaseModel):
    dry_run: bool = False
    detected_sources: list[SourceFormat] = Field(default_factory=list)
    total_files: int = 0
    created_count: int = 0
    skipped_duplicate_count: int = 0
    skipped_empty_count: int = 0
    failed_count: int = 0
    items: list[ImportItemResult] = Field(default_factory=list)


class ExportAccount(BaseModel):
    id: str
    email: str
    created_at: datetime
    preferences: dict[str, Any] = Field(default_factory=dict)


class ExportEntry(BaseModel):
    id: str
    title: str = ""
    content_json: dict[str, Any]
    content_text: str = ""
    word_count: int = 0
    tags: list[str] = Field(default_factory=list)
    created_at: datetime
    updated_at: datetime


class ExportChatMessage(BaseModel):
    role: str
    content: str
    created_at: datetime


class ExportChat(BaseModel):
    id: str
    title: str = ""
    context_type: Optional[str] = None
    linked_entry_id: Optional[str] = None
    source_title: Optional[str] = None
    source_quote: Optional[str] = None
    source_date: Optional[str] = None
    messages: list[ExportChatMessage] = Field(default_factory=list)
    created_at: datetime
    updated_at: datetime


class ExportPatternExcerpt(BaseModel):
    entry_id: str
    quote: str
    entry_date: Optional[str] = None


class ExportPattern(BaseModel):
    description: str
    evidence: str
    source_excerpts: list[ExportPatternExcerpt] = Field(default_factory=list)


class ExportJsonBundle(BaseModel):
    schema_version: str = "1.0"
    app: str = "makth"
    exported_at: datetime
    account: ExportAccount
    entries: list[ExportEntry] = Field(default_factory=list)
    chats: list[ExportChat] = Field(default_factory=list)
    patterns: list[ExportPattern] = Field(default_factory=list)
