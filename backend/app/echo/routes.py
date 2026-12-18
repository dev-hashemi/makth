from datetime import UTC, datetime
from typing import Annotated, Literal

from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from app.ai.rumination import RUMINATION_THRESHOLD
from app.auth.db.models import User
from app.auth.deps import get_current_user

from .engine import Engine, database, enabled, revision

router = APIRouter(prefix="/echoes", tags=["Echo"])


class Evaluation(BaseModel):
    entry_id: str
    updated_at: datetime
    resume: bool = False


class Action(BaseModel):
    action: Literal["shown", "not_now", "not_related", "write", "chat"]


async def pause(uid, j=None):
    rows = (
        await database()
        .journals.find({"user_id": uid}, {"rumination_index": 1})
        .sort("created_at", -1)
        .limit(50)
        .to_list(50)
    )
    scores = [
        x["rumination_index"] for x in rows if x.get("rumination_index") is not None
    ]
    latest = j or (rows[0] if rows else {})
    return (latest.get("rumination_index") or 0) >= RUMINATION_THRESHOLD or bool(
        scores and sum(scores) / len(scores) >= RUMINATION_THRESHOLD
    )


@router.get("/pause")
async def chat_pause(user: Annotated[User, Depends(get_current_user)]):
    return {"pause": await pause(str(user.id))}


@router.post("/evaluate")
async def evaluate(
    body: Evaluation,
    user: Annotated[User, Depends(get_current_user)],
    engine: Annotated[Engine, Depends(Engine)],
):
    uid = str(user.id)
    if not enabled() or not user.preferences.echo:
        return {"status": "disabled"}
    if not ObjectId.is_valid(body.entry_id):
        raise HTTPException(404)
    j = await engine.journal(uid, body.entry_id)
    if not j:
        raise HTTPException(404)
    stamp = body.updated_at
    if stamp.tzinfo:
        stamp = stamp.astimezone(UTC).replace(tzinfo=None)
    if stamp.replace(microsecond=stamp.microsecond // 1000 * 1000) != j["updated_at"]:
        raise HTTPException(409)
    if not body.resume and await pause(uid, j):
        return {"status": "pause"}
    await engine.request(uid, j)
    return {"status": "pending"}


async def offer(engine: Engine, uid: str, *, explain: bool = False) -> dict | None:
    state = await engine.db.echo_state.find_one({"_id": uid})
    if not state or not state.get("current"):
        return None
    row = await engine.db.echo_jobs.find_one(
        {
            "_id": state["current"],
            "uid": uid,
            "epoch": state["epoch"],
            "action": {"$exists": False},
        }
    )
    if not row:
        return None
    j = await engine.journal(uid, row["entry"])
    if not j or revision(j) != row["revision"]:
        return None
    if row["status"] == "pending":
        return {"status": "pending", "entry_id": row["entry"]}
    if not row.get("source"):
        return None
    source = await engine.journal(uid, row["source"])
    if (
        not source
        or revision(source) != row["source_revision"]
        or source["created_at"] >= j["created_at"]
    ):
        return None
    if await engine.db.echo_blocked.find_one(
        {"uid": uid, "entry": row["entry"], "source": row["source"]}
    ):
        return None
    card = {
        "status": "ready",
        "id": row["_id"].split(":")[-1],
        "entry_id": row["entry"],
        "source": row["source"],
        "date": source["created_at"].isoformat() + "Z",
        "quote": source["content_text"][row["start"] : row["end"]],
    }
    if explain and row.get("observation"):
        card["observation"] = row["observation"]
    return card


@router.get("/status")
async def status(
    user: Annotated[User, Depends(get_current_user)],
    engine: Annotated[Engine, Depends(Engine)],
):
    if not enabled() or not user.preferences.echo:
        return {"status": "disabled", "indexed": 0, "total": 0}
    uid = str(user.id)
    total = await engine.db.journals.count_documents({"user_id": uid})
    state = await engine.db.echo_state.find_one({"_id": uid})
    if not state or not state.get("scanned"):
        return {"status": "indexing", "indexed": 0, "total": total}
    profile = state["active"]
    indexed = await engine.db.echo_vectors.count_documents(
        {"uid": uid, "profile": profile, "status": "ready"}
    )
    pending = await engine.db.echo_vectors.count_documents(
        {"uid": uid, "profile": profile, "status": "pending"}
    )
    return {
        "status": "indexing" if pending > 0 else "ready",
        "indexed": min(indexed, total),
        "total": total,
    }


@router.get("/current")
async def current(
    user: Annotated[User, Depends(get_current_user)],
    engine: Annotated[Engine, Depends(Engine)],
):
    if not enabled() or not user.preferences.echo:
        return {"status": "disabled"}
    card = await offer(engine, str(user.id), explain=user.preferences.echo_explanations)
    return card or {"status": "none"}


@router.post("/{offer_id}/actions")
async def act(
    offer_id: str,
    body: Action,
    user: Annotated[User, Depends(get_current_user)],
    engine: Annotated[Engine, Depends(Engine)],
):
    uid = str(user.id)
    card = await offer(engine, uid) if enabled() and user.preferences.echo else None
    if not card or card.get("id") != offer_id:
        raise HTTPException(404)
    db = engine.db
    field = "shown" if body.action == "shown" else "action"
    key = f"{uid}:{card['entry_id']}:{offer_id}"
    result = await db.echo_jobs.update_one(
        {"_id": key, field: {"$exists": False}}, {"$set": {field: body.action}}
    )
    if result.modified_count:
        await db.echo_state.update_one(
            {"_id": uid}, {"$inc": {"counts." + body.action: 1}}
        )
        if body.action == "not_related":
            match = {"uid": uid, "entry": card["entry_id"], "source": card["source"]}
            await db.echo_blocked.update_one(match, {"$set": match}, upsert=True)
    return {"ok": True}
