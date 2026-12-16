import asyncio
import json
import time
from collections.abc import AsyncGenerator
from typing import Optional

from app.ai.config import AIModuleConfig
from app.ai.prompts.chat import ANCHORED_OPENING_USER_PROMPT
from app.ai.services.chat_service import ChatService
from app.chat.facade import ChatPersistenceFacade
from app.core.exceptions import InvalidIdentifierException
from app.core.logging import get_logger
from app.core.rate_limit import check_rate_limit

logger = get_logger(__name__)


class ChatFacade:
    """Business logic for the SSE chat streaming session lifecycle."""

    def __init__(
        self,
        chat_service: ChatService,
        chat_persistence: ChatPersistenceFacade,
        config: AIModuleConfig,
    ) -> None:
        self._chat_service = chat_service
        self._chat_persistence = chat_persistence
        self._config = config

    async def stream_chat(
        self,
        user_id: str,
        content: Optional[str] = None,
        chat_id: Optional[str] = None,
        message_id: Optional[str] = None,
        edit_message_index: Optional[int] = None,
        expected_message_count: Optional[int] = None,
        original_content: Optional[str] = None,
        open_anchored: bool = False,
        linked_entry_id: Optional[str] = None,
        context_type: Optional[str] = None,
        source_title: Optional[str] = None,
        source_quote: Optional[str] = None,
        source_date: Optional[str] = None,
        interface_language: str = "en",
    ) -> AsyncGenerator[str, None]:
        """Stream AI chat response as SSE events.

        Yields SSE-formatted strings:
        - event: context_loaded
        - event: ack
        - event: token
        - event: done
        - event: error
        """

        def format_sse(event: str, data: dict) -> str:
            return f"event: {event}\ndata: {json.dumps(data)}\n\n"

        # Rate limit check for LLM generation per user
        llm_allowed, llm_retry_after = check_rate_limit(
            f"llm:{user_id}", self._config.llm_rate_limit
        )
        if not llm_allowed:
            yield format_sse(
                "error",
                {
                    "content": "You're sending messages too quickly. Please wait a moment.",
                    "retry_after_seconds": llm_retry_after,
                },
            )
            return

        actual_chat_id = chat_id
        running_history: list[dict] = []
        is_first_response = False

        retrying = False
        if actual_chat_id:
            try:
                chat = await self._chat_persistence.get_chat(actual_chat_id, user_id)
            except InvalidIdentifierException:
                logger.warning("chat_load_invalid_id", chat_id=actual_chat_id, user_id=user_id)
                yield format_sse("error", {"content": "Invalid chat identifier."})
                return
            except Exception as e:
                logger.error(
                    "chat_load_failed",
                    chat_id=actual_chat_id,
                    user_id=user_id,
                    error=str(e),
                    error_type=type(e).__name__,
                )
                yield format_sse("error", {"content": "Failed to load chat."})
                return

            if not chat:
                logger.warning("chat_not_found", chat_id=actual_chat_id, user_id=user_id)
                yield format_sse("error", {"content": "Chat not found."})
                return

            keep = len(chat.messages)
            if expected_message_count is not None and keep != expected_message_count:
                # Only resume our own unanswered message. Exclude it from prompt history.
                if (
                    edit_message_index is None and message_id and keep == expected_message_count + 1
                    and chat.messages[-1].role == "user"
                    and chat.messages[-1].client_id == message_id
                    and chat.messages[-1].content == content
                ):
                    retrying = True
                    keep -= 1
                else:
                    yield format_sse("error", {"content": "Conversation changed. Reopen it to continue.", "stale": True})
                    return
            if edit_message_index is not None:
                tail = chat.messages[edit_message_index:]
                if (
                    [m.role for m in tail] not in (["user"], ["user", "assistant"])
                    or tail[0].content != original_content
                ):
                    yield format_sse("error", {"content": "Only the latest message can be edited. Reopen this conversation.", "stale": True})
                    return
                keep = edit_message_index

            running_history = self._chat_persistence.history_manager.prepare_for_context(
                chat.messages[:keep]
            )
            anchor = {
                "linked_entry_id": chat.linked_entry_id or linked_entry_id,
                "context_type": chat.context_type or context_type,
                "source_title": chat.source_title or source_title,
                "source_quote": chat.source_quote or source_quote,
                "source_date": chat.source_date or source_date,
            }
        else:
            anchor = {
                "linked_entry_id": linked_entry_id,
                "context_type": context_type,
                "source_title": source_title,
                "source_quote": source_quote,
                "source_date": source_date,
            }
            chat = await self._chat_persistence.create_chat(
                user_id,
                linked_entry_id=linked_entry_id,
                context_type=context_type,
                source_title=source_title,
                source_quote=source_quote,
                source_date=source_date,
            )
            actual_chat_id = str(chat.id)
            is_first_response = True
            keep = 0

        yield format_sse("context_loaded", {"chat_id": actual_chat_id})

        user_text = (content or "").strip() if open_anchored and not content else (content or "")

        guarded = expected_message_count is not None or edit_message_index is not None
        # Save ordinary messages before acknowledging them. Edits wait for a complete reply.
        ack = {"message_id": message_id}
        if guarded and user_text and edit_message_index is None:
            if not retrying:
                chat = await self._chat_persistence.begin_turn(chat, user_text, message_id)
                if not chat:
                    yield format_sse("error", {"content": "Conversation changed. Reopen it to continue.", "stale": True})
                    return
            keep = len(chat.messages)
            ack["saved"] = True

        if message_id and user_text:
            yield format_sse("ack", ack)

        if user_text and not guarded:
            await self._chat_persistence.append_message(actual_chat_id, user_id, "user", user_text)

        prompt_message = user_text if user_text else ANCHORED_OPENING_USER_PROMPT

        buffer: list[str] = []
        t0 = time.monotonic()
        aborted = False

        try:
            system_prompt = await self._chat_service.build_system_prompt(
                user_id,
                history=running_history,
                anchor=anchor,
                interface_language=interface_language,
            )
            async for token in self._chat_service.chat_stream(
                system_prompt=system_prompt,
                user_message=prompt_message,
                history=running_history,
            ):
                buffer.append(token)
                yield format_sse("token", {"content": token})
        except asyncio.CancelledError:
            aborted = True
            logger.info("stream_cancelled_by_client", user_id=user_id, chat_id=actual_chat_id)
            raise
        except Exception as e:
            logger.error(
                "stream_generation_failed",
                user_id=user_id,
                chat_id=actual_chat_id,
                error=str(e),
                error_type=type(e).__name__,
            )
            yield format_sse(
                "error", {"content": "An unexpected error occurred during generation."}
            )
            return

        finally:
            full_response = "".join(buffer)
            duration_ms = round((time.monotonic() - t0) * 1000)
            logger.info(
                "sse_generation_complete",
                user_id=user_id,
                chat_id=actual_chat_id,
                duration_ms=duration_ms,
                message_length=len(full_response),
                aborted=aborted,
            )

            if full_response and not guarded:
                await self._chat_persistence.append_message(
                    actual_chat_id, user_id, "assistant", full_response
                )

        if guarded:
            if not full_response.strip():
                yield format_sse("error", {"content": "No reply received. Please retry."})
                return
            try:
                saved = await self._chat_persistence.save_turn(
                    chat, keep, user_text if edit_message_index is not None else "", full_response
                )
            except Exception:
                logger.exception("save_turn_failed", chat_id=actual_chat_id)
                yield format_sse("error", {"content": "Could not save this reply."})
                return
            if not saved:
                yield format_sse("error", {"content": "Conversation changed. Reopen it to continue.", "stale": True})
                return

        done_payload: dict = {"chat_id": actual_chat_id}
        if is_first_response:
            done_payload["is_first"] = True

        yield format_sse("done", done_payload)
