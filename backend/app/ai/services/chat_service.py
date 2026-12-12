from collections.abc import AsyncGenerator

from typing import Optional

from app.ai.config import AIModuleConfig
from app.ai.integrations.base import LLMClient
from app.ai.prompts.chat import (
    build_anchored_block,
    build_system_prompt as format_system_prompt,
    format_conversation_prompt,
)
from app.ai.rumination import RUMINATION_THRESHOLD
from app.core.exceptions import InvalidIdentifierException
from app.core.logging import get_logger
from app.core.validators import validate_object_id
from app.journals.db.repository import JournalRepository
from app.memory.facade import MemoryFacade

logger = get_logger(__name__)


class ChatService:
    def __init__(
        self,
        llm_client: LLMClient,
        memory_service: MemoryFacade,
        journal_repository: JournalRepository,
        config: AIModuleConfig,
    ) -> None:
        self.llm_client = llm_client
        self.memory_service = memory_service
        self.journal_repository = journal_repository
        self.config = config

    async def _is_ruminating(self, user_id: str) -> bool:
        journals, _ = await self.journal_repository.find_all_by_user(
            user_id=user_id, limit=1
        )
        if not journals:
            return False
        latest = journals[0]
        if latest.rumination_index is None:
            return False
        return latest.rumination_index >= RUMINATION_THRESHOLD

    async def build_system_prompt(
        self,
        user_id: str,
        history: list[dict] | None = None,
        anchor: Optional[dict[str, Optional[str]]] = None,
    ) -> str:
        is_ruminating = await self._is_ruminating(user_id)
        if is_ruminating:
            logger.info("rumination_gate_active", user_id=user_id)
            return format_system_prompt("", is_ruminating=True)

        anchor_block: Optional[str] = None
        has_anchor = bool(
            anchor and (
                anchor.get("linked_entry_id")
                or anchor.get("source_quote")
                or anchor.get("source_title")
            )
        )
        if anchor and has_anchor:
            entry_content: Optional[str] = None
            source_title = anchor.get("source_title")
            source_date = anchor.get("source_date")
            entry_id = anchor.get("linked_entry_id")
            if entry_id:
                try:
                    entry_obj_id = validate_object_id(entry_id, "linked_entry_id")
                    entry = await self.journal_repository.find_by_id(entry_obj_id, user_id)
                    if entry:
                        entry_content = entry.content_text
                        source_title = source_title or entry.title
                        if not source_date and entry.created_at:
                            source_date = entry.created_at.strftime("%B %d, %Y")
                except InvalidIdentifierException:
                    pass
            anchor_block = build_anchored_block(
                source_title=source_title,
                source_date=source_date,
                source_quote=anchor.get("source_quote"),
                entry_content=entry_content,
            )

        context = await self.memory_service.build_injected_context(
            user_id=user_id,
            chat_history=history,
            include_user_model=not has_anchor,
        )
        return format_system_prompt(context, is_ruminating=False, anchor_block=anchor_block)

    async def chat_stream(
        self,
        system_prompt: str,
        user_message: str,
        history: list[dict],
    ) -> AsyncGenerator[str, None]:
        prompt = format_conversation_prompt(user_message, history)

        async for token in self.llm_client.generate_stream(
            prompt=prompt,
            system_prompt=system_prompt,
            max_tokens=self.config.chat_max_tokens,
            temperature=self.config.chat_temperature,
        ):
            yield token
