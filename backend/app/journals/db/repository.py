import json
import base64
import re
from datetime import datetime, timezone
from typing import Optional, Dict, Any
from bson import ObjectId
from beanie import PydanticObjectId
from beanie.odm.queries.update import UpdateResponse
from pymongo.errors import PyMongoError, DuplicateKeyError

from app.journals.db.models import Journal
from app.journals.utils.search_normalize import build_journal_search_text, normalize_search_text
from app.core.logging import get_logger
from app.core.repository import repository_errors

logger = get_logger(__name__)


class DuplicateCreate(Exception):
    def __init__(self, journal: Journal):
        self.journal = journal


class StaleJournal(Exception):
    pass


class JournalRepository:
    """Repository for journal data access operations."""

    def __init__(self):
        self.model = Journal

    async def create(
        self,
        user_id: str,
        title: Optional[str],
        content_json: Dict[str, Any],
        content_text: str = "",
        word_count: Optional[int] = None,
        tags: Optional[list[str]] = None,
        rumination_index: Optional[float] = None,
        created_at: Optional[datetime] = None,
        updated_at: Optional[datetime] = None,
        client_id: Optional[str] = None,
    ) -> Journal:
        with repository_errors(logger, "journal_create_failed", "create journal", user_id=user_id):
            journal = Journal(
                client_id=client_id,
                user_id=user_id,
                title=title,
                content_json=content_json,
                content_text=content_text,
                search_text=build_journal_search_text(title, content_text),
                word_count=word_count if word_count is not None else len(content_text.split()),
                tags=tags or [],
                rumination_index=rumination_index,
            )
            if created_at is not None:
                journal.created_at = created_at
            if updated_at is not None:
                journal.updated_at = updated_at
            try:
                await journal.insert()
            except DuplicateKeyError:
                if client_id is None:
                    raise
                existing = await self.model.find_one({"user_id": user_id, "client_id": client_id})
                if not existing:
                    raise
                raise DuplicateCreate(existing) from None
            logger.info("journal_created", journal_id=str(journal.id), user_id=user_id)
            return journal

    async def find_existing_client_ids(self, user_id: str, client_ids: list[str]) -> set[str]:
        """Return the subset of client_ids already persisted for this user."""
        if not client_ids:
            return set()
        with repository_errors(logger, "journal_client_id_lookup_failed", "find client ids", user_id=user_id):
            cursor = self.model.get_motor_collection().find(
                {"user_id": user_id, "client_id": {"$in": client_ids}},
                {"client_id": 1},
            )
            return {str(row["client_id"]) async for row in cursor if row.get("client_id")}

    async def excerpt_sources(self, user_id: str, ids: set[str]) -> dict[str, dict]:
        keys = [ObjectId(key) for key in ids if ObjectId.is_valid(key)]
        if not keys:
            return {}
        rows = self.model.get_motor_collection().find(
            {"_id": {"$in": keys}, "user_id": user_id}, {"content_text": 1, "created_at": 1}
        )
        return {str(row["_id"]): row async for row in rows}

    async def find_by_id(
        self,
        journal_id: PydanticObjectId,
        user_id: str,
    ) -> Optional[Journal]:
        with repository_errors(
            logger, "journal_find_failed", "find journal", journal_id=str(journal_id)
        ):
            query = {"_id": journal_id, "user_id": user_id}
            return await self.model.find_one(query)

    def _decode_cursor(self, cursor: str) -> Optional[tuple[datetime, ObjectId]]:
        try:
            raw = base64.b64decode(cursor).decode()
            data = json.loads(raw)
            return datetime.fromisoformat(data["c"]), ObjectId(data["i"])
        except Exception:
            logger.warning("invalid_cursor", cursor=cursor[:50])
            return None

    def _encode_cursor(self, created_at: datetime, doc_id: ObjectId) -> str:
        raw = json.dumps({"c": created_at.isoformat(), "i": str(doc_id)})
        return base64.b64encode(raw.encode()).decode()

    async def find_all_by_user(
        self,
        user_id: str,
        cursor: Optional[str] = None,
        limit: int = 20,
        tags: Optional[list[str]] = None,
        tag_mode: str = "or",
        q: Optional[str] = None,
        sort: str = "date-desc",
    ) -> tuple[list[Journal], Optional[str]]:
        with repository_errors(logger, "journal_list_failed", "list journals", user_id=user_id):
            is_asc = sort == "date-asc"
            sort_dir = 1 if is_asc else -1
            cmp_op = "$gt" if is_asc else "$lt"

            query: dict = {"user_id": user_id}
            if tags:
                operator = "$all" if tag_mode == "and" else "$in"
                query["tags"] = {operator: tags}

            and_conditions: list[dict] = []
            if q and q.strip():
                raw_q = q.strip()
                norm_q = normalize_search_text(raw_q)
                escaped_raw = re.escape(raw_q)
                or_clauses: list[dict] = [
                    {"title": {"$regex": escaped_raw, "$options": "i"}},
                    {"content_text": {"$regex": escaped_raw, "$options": "i"}},
                ]
                if norm_q:
                    or_clauses.append({"search_text": {"$regex": re.escape(norm_q), "$options": "i"}})
                and_conditions.append({"$or": or_clauses})
            if cursor:
                decoded = self._decode_cursor(cursor)
                if decoded is None:
                    return [], None
                cursor_created_at, cursor_id = decoded
                and_conditions.append({
                    "$or": [
                        {"created_at": {cmp_op: cursor_created_at}},
                        {
                            "created_at": cursor_created_at,
                            "_id": {cmp_op: cursor_id},
                        },
                    ]
                })
            if and_conditions:
                query["$and"] = and_conditions

            journals = await (
                self.model.find(query)
                .sort([("created_at", sort_dir), ("_id", sort_dir)])
                .limit(limit + 1)
                .to_list()
            )
            has_more = len(journals) > limit
            if has_more:
                journals = journals[:limit]
            next_cursor = None
            if has_more:
                last = journals[-1]
                next_cursor = self._encode_cursor(last.created_at, last.id)
            return journals, next_cursor

    async def count_by_user(
        self,
        user_id: str,
    ) -> int:
        with repository_errors(logger, "journal_count_failed", "count journals", user_id=user_id):
            query = {"user_id": user_id}
            return await self.model.find(query).count()

    async def sum_words_by_user(self, user_id: str) -> int:
        with repository_errors(
            logger, "journal_sum_words_failed", "sum journal words", user_id=user_id
        ):
            collection = self.model.get_motor_collection()
            pipeline = [
                {"$match": {"user_id": user_id}},
                {"$group": {"_id": None, "total": {"$sum": {"$ifNull": ["$word_count", 0]}}}},
            ]
            agg = await collection.aggregate(pipeline).to_list(length=1)
            total = int(agg[0]["total"]) if agg else 0

            # Fallback for pre-migration documents missing word_count
            legacy_docs = await collection.find(
                {"user_id": user_id, "word_count": {"$exists": False}},
                {"content_text": 1},
            ).to_list(length=None)
            if legacy_docs:
                total += sum(len((d.get("content_text") or "").split()) for d in legacy_docs)
            return total

    async def find_first_by_user(self, user_id: str) -> Optional[Journal]:
        try:
            return await self.model.find({"user_id": user_id}).sort([("created_at", 1), ("_id", 1)]).first_or_none()
        except PyMongoError as e:
            logger.error("journal_find_first_failed", error=str(e), user_id=user_id)
            return None

    async def find_latest_by_user(self, user_id: str) -> Optional[Journal]:
        try:
            return await self.model.find({"user_id": user_id}).sort([("created_at", -1), ("_id", -1)]).first_or_none()
        except PyMongoError as e:
            logger.error("journal_find_latest_failed", error=str(e), user_id=user_id)
            return None

    async def update(
        self,
        journal_id: PydanticObjectId,
        user_id: str,
        title: Optional[str] = None,
        content_json: Optional[Dict[str, Any]] = None,
        content_text: Optional[str] = None,
        word_count: Optional[int] = None,
        tags: Optional[list[str]] = None,
        rumination_index: Optional[float] = None,
        created_at: Optional[datetime] = None,
        revision: Optional[int] = None,
        search_text: Optional[str] = None,
    ) -> Optional[Journal]:
        with repository_errors(
            logger, "journal_update_failed", "update journal", journal_id=str(journal_id)
        ):
            update_data: dict[str, Any] = {"updated_at": datetime.now(timezone.utc)}

            if title is not None:
                update_data["title"] = title
            if content_json is not None:
                update_data["content_json"] = content_json
            if content_text is not None:
                update_data["content_text"] = content_text
            if word_count is not None:
                update_data["word_count"] = word_count
            if tags is not None:
                update_data["tags"] = tags
            if content_text is not None or rumination_index is not None:
                update_data["rumination_index"] = rumination_index
            if created_at is not None:
                update_data["created_at"] = created_at
            if search_text is not None:
                update_data["search_text"] = search_text
            elif title is not None or content_text is not None:
                if title is not None and content_text is not None:
                    update_data["search_text"] = build_journal_search_text(title, content_text)
                else:
                    existing = await self.find_by_id(journal_id, user_id)
                    if existing:
                        effective_title = title if title is not None else existing.title
                        effective_text = content_text if content_text is not None else existing.content_text
                        update_data["search_text"] = build_journal_search_text(effective_title, effective_text)

            query = {"_id": journal_id, "user_id": user_id}
            if revision is not None:
                query["revision"] = revision if revision else {"$in": [0, None]}
            journal = await self.model.find_one(query).update(
                {"$set": update_data, "$inc": {"revision": 1}},
                response_type=UpdateResponse.NEW_DOCUMENT,
            )
            if journal is None and revision is not None and await self.find_by_id(journal_id, user_id):
                raise StaleJournal
            if journal:
                logger.info("journal_updated", journal_id=str(journal_id), user_id=user_id)
            return journal

    async def delete(
        self,
        journal_id: PydanticObjectId,
        user_id: str,
    ) -> bool:
        with repository_errors(
            logger, "journal_delete_failed", "delete journal", journal_id=str(journal_id)
        ):
            res = await self.model.find_one({"_id": journal_id, "user_id": user_id}).delete()
            if res and res.deleted_count > 0:
                logger.info("journal_deleted", journal_id=str(journal_id), user_id=user_id)
                return True
            return False
