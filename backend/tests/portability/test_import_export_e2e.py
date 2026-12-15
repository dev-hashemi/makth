import io
import json
import zipfile
import pytest
from httpx import AsyncClient

from app.auth.db.models import User
from app.chat.db.models import Chat, ChatMessage
from app.journals.db.models import Journal
from app.journals.db.tag_model import Tag
from app.memory.db.models import PatternExcerpt, PatternItem, UserModel


@pytest.mark.asyncio
async def test_import_and_export_require_auth(client: AsyncClient):
    res_imp = await client.post(
        "/api/v0/journals/import",
        files=[("files", ("note.md", b"# Hello\n\nWorld", "text/markdown"))],
    )
    assert res_imp.status_code == 401

    res_exp = await client.get("/api/v0/export?format=json")
    assert res_exp.status_code == 401


@pytest.mark.asyncio
async def test_import_dry_run_then_commit_idempotency_and_no_echo_spam(
    authenticated_client: AsyncClient, test_user: dict, test_db_client
):
    md = (
        "---\n"
        "title: Autumn Walk\n"
        "date: 2024-10-12\n"
        "tags:\n"
        "  - reflection\n"
        "---\n\n"
        "Walking cleared my head #calm\n"
    ).encode("utf-8")

    keep_json = json.dumps({
        "title": "Quick thought",
        "textContent": "Remember to breathe.",
        "labels": [{"name": "Mindfulness"}],
        "createdTimestampUsec": 1_700_000_000_000_000,
        "isTrashed": False,
    }).encode("utf-8")

    # 1. Dry-run preview must not persist entries or tags
    dry = await authenticated_client.post(
        "/api/v0/journals/import",
        data={"dry_run": "true"},
        files=[
            ("files", ("walk.md", md, "text/markdown")),
            ("files", ("keep.json", keep_json, "application/json")),
        ],
    )
    assert dry.status_code == 200
    dry_data = dry.json()
    assert dry_data["dry_run"] is True
    assert dry_data["created_count"] == 2
    assert await Journal.find(Journal.user_id == test_user["user_id"]).count() == 0

    # 2. Commit import
    commit = await authenticated_client.post(
        "/api/v0/journals/import",
        data={"dry_run": "false"},
        files=[
            ("files", ("walk.md", md, "text/markdown")),
            ("files", ("keep.json", keep_json, "application/json")),
        ],
    )
    assert commit.status_code == 200
    commit_data = commit.json()
    assert commit_data["created_count"] == 2
    assert commit_data["skipped_duplicate_count"] == 0

    entries = await Journal.find(Journal.user_id == test_user["user_id"]).to_list()
    assert len(entries) == 2

    # Tag registry must be reconciled cleanly
    tags = await Tag.find(Tag.user_id == test_user["user_id"]).to_list()
    tag_names = {t.name for t in tags}
    assert {"reflection", "calm", "mindfulness"} <= tag_names

    # Echo jobs must NOT be queued by bulk import (no echo spam)
    db = User.get_motor_collection().database
    assert await db.echo_jobs.count_documents({"uid": test_user["user_id"]}) == 0

    # 3. Re-importing the exact same files skips duplicates idempotently
    again = await authenticated_client.post(
        "/api/v0/journals/import",
        data={"dry_run": "false"},
        files=[
            ("files", ("walk.md", md, "text/markdown")),
            ("files", ("keep.json", keep_json, "application/json")),
        ],
    )
    assert again.status_code == 200
    again_data = again.json()
    assert again_data["created_count"] == 0
    assert again_data["skipped_duplicate_count"] == 2
    assert await Journal.find(Journal.user_id == test_user["user_id"]).count() == 2


@pytest.mark.asyncio
async def test_export_markdown_and_json_isolation_and_round_trip(
    authenticated_client: AsyncClient,
    client: AsyncClient,
    test_user: dict,
    another_test_user: dict,
):
    # Create one entry, one chat, and one pattern for test_user
    md_note = b"---\ntitle: User One Entry\ndate: 2025-02-14\ntags: [heart]\n---\n\nFirst line with **bold** text."
    res = await authenticated_client.post(
        "/api/v0/journals/import",
        files=[("files", ("one.md", md_note, "text/markdown"))],
    )
    assert res.status_code == 200
    entry = await Journal.find_one(Journal.user_id == test_user["user_id"])
    assert entry is not None

    chat = Chat(
        user_id=test_user["user_id"],
        title="Anchored thought",
        linked_entry_id=str(entry.id),
        context_type="journal",
        source_title="User One Entry",
        source_quote="First line",
        messages=[
            ChatMessage(role="user", content="Why did I write that?"),
            ChatMessage(role="assistant", content="Notice what stood out to you."),
        ],
    )
    await chat.insert()

    await UserModel.find(UserModel.user_id == test_user["user_id"]).delete()
    user_model = UserModel(
        user_id=test_user["user_id"],
        patterns=[
            PatternItem(
                description="Returning to clarity",
                evidence="Mentioned explicitly",
                source_excerpts=[PatternExcerpt(entry_id=str(entry.id), quote="First line", entry_date="2025-02-14")],
            )
        ],
    )
    await user_model.insert()

    # Export JSON (including CORS Origin header to verify Content-Disposition exposure)
    exp_json = await authenticated_client.get(
        "/api/v0/export?format=json",
        headers={"Origin": "http://localhost:5173"},
    )
    assert exp_json.status_code == 200
    assert "application/json" in exp_json.headers["content-type"]
    assert "attachment;" in exp_json.headers["content-disposition"]
    assert "Content-Disposition" in exp_json.headers.get("access-control-expose-headers", "")
    bundle = exp_json.json()
    assert bundle["app"] == "makth"
    assert bundle["account"]["email"] == test_user["email"]
    assert "hashed_password" not in bundle["account"]
    assert len(bundle["entries"]) == 1
    assert bundle["entries"][0]["title"] == "User One Entry"
    assert len(bundle["chats"]) == 1
    assert len(bundle["chats"][0]["messages"]) == 2
    assert len(bundle["patterns"]) == 1

    # Export Markdown ZIP
    exp_md = await authenticated_client.get("/api/v0/export?format=markdown")
    assert exp_md.status_code == 200
    assert "application/zip" in exp_md.headers["content-type"]
    zf = zipfile.ZipFile(io.BytesIO(exp_md.content))
    names = zf.namelist()
    assert "README.md" in names
    entry_files = [n for n in names if n.startswith("entries/") and n.endswith(".md")]
    chat_files = [n for n in names if n.startswith("conversations/") and n.endswith(".md")]
    assert len(entry_files) == 1
    assert len(chat_files) == 1
    md_content = zf.read(entry_files[0]).decode("utf-8")
    assert "User One Entry" in md_content
    assert "**bold**" in md_content
    chat_content = zf.read(chat_files[0]).decode("utf-8")
    assert "Why did I write that?" in chat_content

    # Another user must not receive test_user's data, and can round-trip import the JSON backup
    client.cookies.set("access_token", another_test_user["access_token"])
    other_exp = await client.get("/api/v0/export?format=json")
    assert other_exp.status_code == 200
    assert other_exp.json()["entries"] == []
    assert other_exp.json()["chats"] == []

    round_trip = await client.post(
        "/api/v0/journals/import",
        files=[("files", ("backup.json", exp_json.content, "application/json"))],
    )
    assert round_trip.status_code == 200
    assert round_trip.json()["created_count"] == 1
    restored = await Journal.find_one(Journal.user_id == another_test_user["user_id"])
    assert restored is not None
    assert restored.title == "User One Entry"
    assert restored.tags == ["heart"]
    assert restored.created_at.strftime("%Y-%m-%d") == "2025-02-14"


@pytest.mark.asyncio
async def test_empty_export_and_oversized_split_e2e(authenticated_client: AsyncClient, test_user: dict):
    empty_json = await authenticated_client.get("/api/v0/export?format=json")
    assert empty_json.status_code == 200
    assert empty_json.json()["entries"] == []

    empty_zip = await authenticated_client.get("/api/v0/export?format=markdown")
    assert empty_zip.status_code == 200
    assert "README.md" in zipfile.ZipFile(io.BytesIO(empty_zip.content)).namelist()

    para = ("A quiet thought worth keeping over the years. " * 25).strip()
    huge = "\n\n".join([para] * 60).encode("utf-8")
    res = await authenticated_client.post(
        "/api/v0/journals/import",
        files=[("files", ("2023-09-01 - Huge Reflection.md", huge, "text/markdown"))],
    )
    assert res.status_code == 200
    data = res.json()
    assert data["created_count"] >= 2
    assert data["failed_count"] == 0
    docs = await Journal.find(Journal.user_id == test_user["user_id"]).to_list()
    assert len(docs) == data["created_count"]
    assert all(len(d.content_text) <= 50_000 for d in docs)
