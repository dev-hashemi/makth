from typing import Optional

from app.chat.config import ChatModuleConfig
from app.chat.db.models import Chat, ChatMessage
from app.chat.db.repository import ChatRepository
from app.chat.history_manager import ChatHistoryManager
from app.core.exceptions import DocumentNotFoundException
from app.core.validators import validate_object_id

class ChatPersistenceFacade:
    def __init__(
        self,
        chat_repository: ChatRepository,
        config: ChatModuleConfig,
        history_manager: ChatHistoryManager,
    ) -> None:
        self.repository = chat_repository
        self.config = config
        self.history_manager = history_manager

    def _generate_title(self, content: str) -> str:
        max_len = self.config.max_title_length
        cleaned = content.strip().replace("\n", " ")
        if len(cleaned) > max_len:
            title = cleaned[:max_len - 3].rstrip() + "..."
        else:
            title = cleaned[:max_len]
        return title if title else "New chat"

    async def create_chat(
        self,
        user_id: str,
        linked_entry_id: Optional[str] = None,
        context_type: Optional[str] = None,
        source_title: Optional[str] = None,
        source_quote: Optional[str] = None,
        source_date: Optional[str] = None,
    ) -> Chat:
        return await self.repository.create(
            user_id=user_id,
            linked_entry_id=linked_entry_id,
            context_type=context_type,
            source_title=source_title,
            source_quote=source_quote,
            source_date=source_date,
        )

    async def append_message(
        self,
        chat_id: str,
        user_id: str,
        role: str,
        content: str,
    ) -> Chat:
        obj_id = validate_object_id(chat_id, "chat_id")
        chat = await self.repository.append_message(obj_id, user_id, role, content)
        if not chat:
            raise DocumentNotFoundException("Chat", chat_id)

        if role == "user" and not chat.title:
            title = self._generate_title(content)
            await self.repository.update_title(obj_id, user_id, title)

        return chat

    async def get_chat(
        self,
        chat_id: str,
        user_id: str,
    ) -> Optional[Chat]:
        obj_id = validate_object_id(chat_id, "chat_id")
        return await self.repository.find_by_id(obj_id, user_id)

    async def list_chats(
        self,
        user_id: str,
        q: str = "",
        page: int = 1,
        page_size: int = 50,
        linked_entry_id: Optional[str] = None,
    ) -> tuple[list[Chat], int]:
        skip = (page - 1) * page_size
        chats = await self.repository.find_all_by_user(
            user_id=user_id,
            skip=skip,
            limit=page_size,
            linked_entry_id=linked_entry_id,
            q=q,
        )
        total = await self.repository.count_by_user(
            user_id,
            linked_entry_id=linked_entry_id,
            q=q,
        )
        return chats, total

    async def begin_turn(self, chat: Chat, content: str, message_id: Optional[str]) -> Optional[Chat]:
        message = ChatMessage(role="user", content=content, client_id=message_id)
        return await self.repository.save_turn(
            chat, len(chat.messages), [message], chat.title or self._generate_title(content)
        )

    async def save_turn(self, chat: Chat, keep: int, content: str, reply: str) -> bool:
        title = chat.title
        additions = []
        if content:
            if not title or (
                keep < len(chat.messages)
                and not any(m.role == "user" for m in chat.messages[:keep])
                and title == self._generate_title(chat.messages[keep].content)
            ):
                title = self._generate_title(content)
            additions.append(ChatMessage(role="user", content=content))
        additions.append(ChatMessage(role="assistant", content=reply))
        return (await self.repository.save_turn(chat, keep, additions, title)) is not None

    async def update_title(
        self,
        chat_id: str,
        user_id: str,
        title: str,
    ) -> Optional[Chat]:
        obj_id = validate_object_id(chat_id, "chat_id")
        truncated = title[:self.config.max_title_length]
        return await self.repository.update_title(obj_id, user_id, truncated)

    async def delete_chat(
        self,
        chat_id: str,
        user_id: str,
    ) -> bool:
        obj_id = validate_object_id(chat_id, "chat_id")
        return await self.repository.delete(obj_id, user_id)
