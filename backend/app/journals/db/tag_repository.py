import re
from datetime import datetime, timezone
from typing import Optional

from pymongo import DeleteMany, UpdateOne
from pymongo.errors import PyMongoError

from app.core.logging import get_logger
from app.core.repository import repository_errors
from app.journals.db.models import Journal
from app.journals.db.tag_model import Tag
from app.journals.utils.tiptap_parser import (
    extract_text_from_tiptap_json,
    replace_hashtag_in_text,
    replace_hashtag_in_tiptap_json,
)

logger = get_logger(__name__)


class TagRepository:
    def __init__(self):
        self.model = Tag

    async def reconcile(self, user_id: str, names: set[str] | None = None) -> None:
        """Refresh changed counts from journals. Pass None to rebuild a user's registry."""
        if names == set():
            return
        try:
            match: dict = {"user_id": user_id}
            if names is not None:
                match["tags"] = {"$in": list(names)}
            cursor = Journal.get_motor_collection().aggregate([
                {"$match": match}, {"$unwind": "$tags"},
                {"$group": {"_id": "$tags", "count": {"$sum": 1}}},
            ])
            counts = {row["_id"]: row["count"] async for row in cursor}
            collection = self.model.get_motor_collection()
            if names is None:
                names = set(counts) | set(await collection.distinct("name", {"user_id": user_id}))
            ops = []
            for name in names:
                key = {"user_id": user_id, "name": name}
                if name in counts:
                    ops.append(UpdateOne(key, {
                        "$set": {"usage_count": counts[name]},
                        "$setOnInsert": {"created_at": datetime.now(timezone.utc)},
                    }, upsert=True))
                else:
                    ops.append(DeleteMany(key))
            if ops:
                await collection.bulk_write(ops, ordered=False)
        except PyMongoError as exc:
            # A journal write has already succeeded. Never ask the writer to submit it twice.
            logger.warning("tag_reconciliation_failed", user_id=user_id, error_type=type(exc).__name__)

    async def list_tags(
        self,
        user_id: str,
        query: Optional[str] = None,
        limit: int = 50,
    ) -> list[Tag]:
        with repository_errors(logger, "tag_list_failed", "list tags", user_id=user_id):
            filter_dict: dict = {"user_id": user_id}
            if query:
                escaped = re.escape(query)
                filter_dict["name"] = {"$regex": f"^{escaped}", "$options": "i"}
            return await (
                self.model.find(filter_dict)
                .sort("name")
                .limit(limit)
                .to_list()
            )

    async def get_all_tags(self, user_id: str) -> list[Tag]:
        with repository_errors(logger, "tag_get_all_failed", "get all tags", user_id=user_id):
            return await (
                self.model.find({"user_id": user_id})
                .sort("name")
                .to_list()
            )

    async def rename_tag(self, user_id: str, old_name: str, new_name: str) -> None:
        old_norm = old_name.strip().lower()
        new_norm = new_name.strip().lower()
        if not old_norm or not new_norm:
            raise ValueError("Tag names cannot be empty")
        if old_norm == new_norm:
            return

        with repository_errors(logger, "tag_rename_failed", "rename tag", user_id=user_id):
            tag_doc = await self.model.find_one(
                {"user_id": user_id, "name": old_norm}
            )
            if not tag_doc:
                raise ValueError(f"Tag '{old_name}' not found")

            target = await self.model.find_one(
                {"user_id": user_id, "name": new_norm}
            )
            if target:
                target.usage_count += tag_doc.usage_count
                if tag_doc.color and not target.color:
                    target.color = tag_doc.color
                await target.save()
                await tag_doc.delete()
            else:
                tag_doc.name = new_norm
                await tag_doc.save()

            await self._update_journal_tags(user_id, old_norm, new_norm)

    async def update_tag(
        self, user_id: str, name: str, color: Optional[str] = None,
    ) -> Optional[Tag]:
        with repository_errors(logger, "tag_update_failed", "update tag", user_id=user_id):
            normalized = name.strip().lower()
            tag = await self.model.find_one({"user_id": user_id, "name": normalized})
            if not tag:
                return None
            if color is not None:
                tag.color = color
            await tag.save()
            return tag

    async def delete_tag(self, user_id: str, name: str) -> None:
        norm = name.strip().lower()
        if not norm:
            return
        with repository_errors(logger, "tag_delete_failed", "delete tag", user_id=user_id):
            tag_doc = await self.model.find_one(
                {"user_id": user_id, "name": norm}
            )
            if tag_doc:
                await tag_doc.delete()

            await self._update_journal_tags(user_id, norm, None)

    async def _update_journal_tags(
        self, user_id: str, old_name: str, new_name: Optional[str]
    ) -> None:
        """Apply a rename or removal to tag lists, rich text and legacy plain text."""
        hashtag = re.compile(rf"#{re.escape(old_name)}\b", re.IGNORECASE)
        journals = await Journal.find({
            "user_id": user_id,
            "$or": [
                {"tags": old_name},
                {"content_text": {"$regex": hashtag.pattern, "$options": "i"}},
            ],
        }).to_list()

        for journal in journals:
            has_tag = old_name in journal.tags
            if has_tag:
                if new_name is None:
                    journal.tags = [tag for tag in journal.tags if tag != old_name]
                else:
                    renamed = [new_name if tag == old_name else tag for tag in journal.tags]
                    journal.tags = list(dict.fromkeys(renamed))

            content_text = None
            if journal.content_json and hashtag.search(extract_text_from_tiptap_json(journal.content_json)):
                journal.content_json = replace_hashtag_in_tiptap_json(journal.content_json, old_name, new_name)
                content_text = extract_text_from_tiptap_json(journal.content_json)
            elif journal.content_text and hashtag.search(journal.content_text):
                content_text = replace_hashtag_in_text(journal.content_text, old_name, new_name)

            if content_text is not None:
                journal.updated_at = datetime.now(timezone.utc)
                journal.content_text = content_text
                journal.word_count = len(content_text.split())
            if has_tag or content_text is not None:
                journal.revision += 1
                await journal.save()
