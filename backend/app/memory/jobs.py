"""One pending model refresh per writer, shared across server restarts."""

import asyncio
import time
from uuid import uuid4

from pymongo import ReturnDocument
from pymongo.errors import PyMongoError

from app.ai.llm_provider import get_ai_config, get_llm_client, get_llm_provider_repository
from app.core.logging import get_logger
from app.journals.deps import get_journal_repository
from app.memory.db.models import UserModel
from app.memory.deps import get_memory_config, get_user_model_repository, get_user_model_updater
from app.memory.user_model_updater import UserModelUpdater

logger = get_logger(__name__)


def jobs():
    return UserModel.get_motor_collection().database.memory_jobs


async def schedule_update(uid: str) -> bool:
    try:
        await jobs().update_one(
            {"_id": uid},
            {"$inc": {"generation": 1}, "$setOnInsert": {"due": 0}},
            upsert=True,
        )
        return True
    except PyMongoError as exc:
        logger.warning("memory_schedule_failed", category=type(exc).__name__)
        return False


async def process_update(updater: UserModelUpdater, uid: str) -> None:
    lease = uuid4().hex
    now = time.time()
    row = await jobs().find_one_and_update(
        {"_id": uid, "due": {"$lte": now}},
        {"$set": {"lease": lease, "due": now + 180}},
        return_document=ReturnDocument.AFTER,
    )
    if not row:
        return
    lock = {"_id": uid, "lease": lease}
    try:
        async with asyncio.timeout(150):
            if await updater.needs_update(uid):
                await updater.update(uid)
        # A new save during generation needs another threshold check.
        result = await jobs().delete_one({**lock, "generation": row["generation"]})
        if not result.deleted_count:
            await jobs().update_one(lock, {"$set": {"due": 0}})
    except Exception as exc:
        logger.warning("memory_update_deferred", category=type(exc).__name__)
        await jobs().update_one(lock, {"$set": {"due": time.time() + 60}})


async def recover_updates() -> None:
    while True:
        await asyncio.sleep(10)
        try:
            pending = await jobs().find({"due": {"$lte": time.time()}}).sort("due", 1).to_list(10)
            if not pending:
                continue
            client = await get_llm_client(get_ai_config(), get_llm_provider_repository())
            updater = get_user_model_updater(
                get_user_model_repository(), get_journal_repository(), client, get_memory_config()
            )
            for row in pending:
                await process_update(updater, row["_id"])
        except Exception as exc:
            logger.warning("memory_recovery_failed", category=type(exc).__name__)
