from typing import Optional
from pydantic import BaseModel, Field, model_validator


class ChatStreamRequest(BaseModel):
    content: Optional[str] = Field(None, max_length=10000, description="User message content")
    chat_id: Optional[str] = Field(None, description="ID of existing chat session if available")
    message_id: Optional[str] = Field(None, description="Optional message ID for client tracking")
    edit_message_index: Optional[int] = Field(None, ge=0, description="Latest writer message index")
    expected_message_count: Optional[int] = Field(None, ge=0)
    original_content: Optional[str] = Field(None, max_length=10000)
    open_anchored: bool = Field(
        False,
        description="Open an anchored conversation with an initial assistant reflection",
    )
    linked_entry_id: Optional[str] = Field(None, description="Linked journal entry ID")
    context_type: Optional[str] = Field(None, description="'journal' | 'discoveries'")
    source_title: Optional[str] = Field(None, max_length=200, description="Anchored entry or pattern title")
    source_quote: Optional[str] = Field(None, max_length=4000, description="Anchored passage quote")
    source_date: Optional[str] = Field(None, max_length=120, description="Anchored passage date label")

    @model_validator(mode="after")
    def validate_content_or_anchor(self) -> "ChatStreamRequest":
        has_content = isinstance(self.content, str) and len(self.content.strip()) > 0
        if not self.open_anchored and not has_content:
            raise ValueError("Message content is required unless open_anchored is true")
        if self.open_anchored and not (self.linked_entry_id or self.source_quote or self.source_title):
            raise ValueError("open_anchored requires linked_entry_id, source_quote, or source_title")
        if self.edit_message_index is not None:
            if not self.chat_id or self.open_anchored or not self.original_content:
                raise ValueError("Editing requires an existing chat and the original message")
            if self.content.strip() == self.original_content.strip():
                raise ValueError("Change the message before sending an edit")
        return self
