import re
from datetime import datetime, timezone
from typing import Optional
from beanie import PydanticObjectId
from beanie.odm.queries.update import UpdateResponse
from pydantic import ValidationError

from app.chat.db.models import Chat, ChatMessage
from app.core.logging import get_logger
from app.core.repository import repository_errors

logger = get_logger(__name__)


class ChatRepository:
    def __init__(self):
        self.model = Chat

    async def create(
        self,
        user_id: str,
        title: str = "",
        linked_entry_id: Optional[str] = None,
        context_type: Optional[str] = None,
        source_title: Optional[str] = None,
        source_quote: Optional[str] = None,
        source_date: Optional[str] = None,
    ) -> Chat:
        with repository_errors(logger, "chat_create_failed", "create chat", user_id=user_id):
            chat = Chat(
                user_id=user_id,
                title=title,
                linked_entry_id=linked_entry_id,
                context_type=context_type,
                source_title=source_title,
                source_quote=source_quote,
                source_date=source_date,
            )
            await chat.insert()
            logger.info(
                "chat_created",
                chat_id=str(chat.id),
                user_id=user_id,
                linked_entry_id=linked_entry_id,
            )
            return chat

    async def find_by_id(
        self,
        chat_id: PydanticObjectId,
        user_id: str,
    ) -> Optional[Chat]:
        with repository_errors(logger, "chat_find_failed", "find chat", chat_id=str(chat_id)):
            return await self.model.find_one(
                {"_id": chat_id, "user_id": user_id}
            )

    @staticmethod
    def _filter(user_id: str, linked_entry_id: Optional[str], q: str) -> dict:
        query: dict = {"user_id": user_id}
        if linked_entry_id is not None:
            query["linked_entry_id"] = linked_entry_id
        if q:
            query["$or"] = [{key: {"$regex": re.escape(q), "$options": "i"}}
                            for key in ("title", "source_title", "source_date")]
        return query

    async def find_all_by_user(
        self,
        user_id: str,
        skip: int = 0,
        limit: int = 50,
        linked_entry_id: Optional[str] = None,
        q: str = "",
    ) -> list[Chat]:
        with repository_errors(logger, "chat_list_failed", "list chats", user_id=user_id):
            query = self._filter(user_id, linked_entry_id, q)
            collection = self.model.get_motor_collection()
            cursor = collection.find(query).sort(
                [("updated_at", -1), ("_id", -1)]
            ).skip(skip).limit(limit)
            raw_docs = await cursor.to_list()

        chats: list[Chat] = []
        for doc in raw_docs:
            try:
                chats.append(self.model.model_validate(doc))
            except ValidationError as e:
                logger.warning(
                    "skipping_invalid_chat",
                    chat_id=str(doc.get("_id")),
                    error=str(e),
                    user_id=user_id,
                )
        return chats

    async def count_by_user(
        self,
        user_id: str,
        linked_entry_id: Optional[str] = None,
        q: str = "",
    ) -> int:
        with repository_errors(logger, "chat_count_failed", "count chats", user_id=user_id):
            query = self._filter(user_id, linked_entry_id, q)
            return await self.model.find(query).count()

    async def append_message(
        self,
        chat_id: PydanticObjectId,
        user_id: str,
        role: str,
        content: str,
    ) -> Optional[Chat]:
        with repository_errors(logger, "chat_append_failed", "append message", chat_id=str(chat_id)):
            message = ChatMessage(role=role, content=content)
            chat = await self.model.find_one(
                {"_id": chat_id, "user_id": user_id}
            ).update(
                {"$push": {"messages": message.model_dump()}, "$set": {"updated_at": datetime.now(timezone.utc)}},
                response_type=UpdateResponse.NEW_DOCUMENT,
            )
            if not chat:
                return None

            logger.info(
                "chat_message_appended",
                chat_id=str(chat_id),
                role=role,
                content_length=len(content),
            )
            return chat

    async def save_turn(
        self, chat: Chat, keep: int, additions: list[ChatMessage], title: str
    ) -> Optional[Chat]:
        """Commit the turn only if the loaded conversation is still current."""
        with repository_errors(logger, "chat_turn_failed", "save chat turn", chat_id=str(chat.id)):
            query = {
                "_id": chat.id,
                "user_id": chat.user_id,
                "updated_at": chat.updated_at,
                "messages": {"$size": len(chat.messages)},
            }
            updates = {"updated_at": datetime.now(timezone.utc), "title": title}
            for index, message in enumerate(additions, start=keep):
                updates[f"messages.{index}"] = message.model_dump()
            if keep < len(chat.messages):
                query[f"messages.{keep}.content"] = chat.messages[keep].content
            return await self.model.find_one(query).update(
                {"$set": updates}, response_type=UpdateResponse.NEW_DOCUMENT
            )

    async def update_title(
        self,
        chat_id: PydanticObjectId,
        user_id: str,
        title: str,
    ) -> Optional[Chat]:
        with repository_errors(
            logger, "chat_title_update_failed", "update chat title", chat_id=str(chat_id)
        ):
            chat = await self.model.find_one(
                {"_id": chat_id, "user_id": user_id}
            ).update(
                {"$set": {"title": title, "updated_at": datetime.now(timezone.utc)}},
                response_type=UpdateResponse.NEW_DOCUMENT,
            )
            if chat:
                logger.info("chat_title_updated", chat_id=str(chat_id))
            return chat

    async def delete(
        self,
        chat_id: PydanticObjectId,
        user_id: str,
    ) -> bool:
        with repository_errors(logger, "chat_delete_failed", "delete chat", chat_id=str(chat_id)):
            res = await self.model.find_one(
                {"_id": chat_id, "user_id": user_id}
            ).delete()
            if res and res.deleted_count > 0:
                logger.info("chat_deleted", chat_id=str(chat_id), user_id=user_id)
                return True
            return False
