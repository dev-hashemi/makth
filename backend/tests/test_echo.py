import json

import httpx
import pytest

from app.ai.embeddings import Embeddings, Profile
from app.auth.db.models import User
from app.echo.engine import Engine
from app.echo.passages import split
from app.journals.db.models import Journal
from tests.conftest import make_tiptap_json


def test_chunks():
    text = "Dr. Kim left early. I was sad.\n\nسلام دنیا 🌱"
    parts = split(text)
    assert parts[0].sentences[0].read(text) == "Dr. Kim left early."
    assert parts[-1].read(text).endswith("سلام دنیا 🌱")
    assert len(split("abc " * 800)) >= 5
    assert not split("   ")
    assert Profile().key != Profile(dimensions=512).key


@pytest.mark.asyncio
@pytest.mark.parametrize("provider", ["voyage", "openrouter", "perplexity"])
async def test_context(provider):
    def respond(req):
        body = json.loads(req.content)
        assert body.get("input", body.get("inputs")) == [["first", "next"]]
        return httpx.Response(
            200,
            json={
                "data": [
                    {
                        "index": 0,
                        "data": [
                            {"index": i, "embedding": [i + 1, 1] + [0] * 1022}
                            for i in (1, 0)
                        ],
                    }
                ]
            },
        )

    p = Profile(
        provider=provider,
        model={
            "voyage": "voyage-context-4",
            "openrouter": "perplexity/pplx-embed-v2-context-9b",
            "perplexity": "pplx-embed-v2-context-9b",
        }[provider],
    )
    e = Embeddings(p, api_key="test", transport=httpx.MockTransport(respond))
    vectors = (await e.embed_documents([["first", "next"]]))[0]
    assert vectors.shape == (2, 1024)
    assert vectors[0, 0] < vectors[1, 0]


@pytest.mark.asyncio
@pytest.mark.parametrize("explanations", [True, False])
async def test_flow(authenticated_client, test_user, monkeypatch, explanations):
    monkeypatch.setenv("ECHO_ENABLED", "true")
    monkeypatch.setenv("ECHO_PROFILE", '{"provider":"mock","model":"mock"}')
    uid = test_user["user_id"]
    client = authenticated_client
    engine = Engine()

    async def entry(text):
        return await Journal(
            user_id=uid, content_text=text, content_json=make_tiptap_json(text)
        ).insert()

    source = await entry("I keep working late to impress my boss.")
    import asyncio

    await asyncio.sleep(0.01)
    today = await entry("Working late for praise again.")
    assert (
        await client.put("/api/v0/auth/me/preferences", json={"echo": True})
    ).json()["preferences"]["echo"]
    path = "/api/v0/echoes/"
    # Opting in immediately reconciles backlog vectors without waiting for the 30s scan tick.
    indexing = (await client.get(path + "status")).json()
    assert indexing == {"status": "indexing", "indexed": 0, "total": 2}

    async def choose(prompt: str, *, explain: bool) -> str:
        assert explain is explanations
        if not explain:
            return '{"candidate":0,"start":0,"end":0}'
        return '{"candidate":0,"start":0,"end":0,"observation":"Both mention working late."}'

    monkeypatch.setattr(engine, "choose", choose)
    data = {"entry_id": str(today.id), "updated_at": today.updated_at.isoformat()}
    for _ in range(2):
        assert (await client.post(path + "evaluate", json=data)).is_success
    settings = "/api/v0/auth/me/preferences"
    # A queued job must honor changes made before selection starts.
    if not explanations:
        response = await client.put(settings, json={"echo_explanations": False})
        assert response.json()["preferences"]["echo_explanations"] is False
    await engine.db.echo_jobs.update_many({}, {"$set": {"due": 9999999999}})
    await engine.tick()
    await engine.tick()
    await engine.db.echo_jobs.update_many({}, {"$set": {"due": 0}})
    for _ in range(6):
        await engine.tick()
    card = (await client.get(path + "current")).json()
    assert card["quote"] == source.content_text
    assert (await client.get(path + "status")).json() == {
        "status": "ready",
        "indexed": 2,
        "total": 2,
    }
    job = await engine.db.echo_jobs.find_one({"uid": uid, "kind": "evaluate"})
    assert ("observation" in job) is explanations
    assert ("observation" in card) is explanations
    if explanations:
        assert card["observation"] == "Both mention working late."
        await client.put(settings, json={"echo_explanations": False})
        assert (await client.get(path + "current")).json() == {
            key: value for key, value in card.items() if key != "observation"
        }
    else:
        await client.put(settings, json={"echo_explanations": True})
        assert (await client.get(path + "current")).json() == card
    assert await engine.db.echo_jobs.count_documents({"kind": "evaluate"}) == 1
    action = path + card["id"] + "/actions"
    for _ in range(2):
        assert (await client.post(action, json={"action": "shown"})).is_success
    assert (await engine.db.echo_state.find_one({"_id": uid}))["counts"] == {"shown": 1}
    await engine.db.journals.update_one(
        {"_id": source.id}, {"$set": {"content_text": "Edited"}}
    )
    assert not (await client.get(path + "current")).json().get("quote")
    await engine.db.journals.update_one(
        {"_id": source.id}, {"$set": {"content_text": source.content_text}}
    )
    assert (await client.post(action, json={"action": "not_related"})).is_success
    assert await engine.db.echo_blocked.count_documents({"uid": uid}) == 1
    assert not (await client.get(path + "current")).json().get("quote")
    await source.delete()
    assert not (await client.get(path + "current")).json().get("quote")
    await client.put("/api/v0/auth/me/preferences", json={"echo": False})
    assert await engine.db.echo_vectors.count_documents({}) == 0
    assert not (await User.get(test_user["user_id"])).preferences.echo


def test_context_guard_and_exclusions():
    from app.echo.passages import eligible

    with pytest.raises(ValueError):
        Embeddings(Profile(provider="openrouter", model="unverified"))
    doc = {
        "content": [
            {
                "type": "blockquote",
                "attrs": {"echoSource": "abc"},
                "content": make_tiptap_json("Earlier words")["content"],
            },
            *make_tiptap_json("My words")["content"],
        ]
    }
    assert eligible("Earlier words\nMy words", doc).strip() == "My words"
    repeated = "A long thought. " * 22
    assert len(split(repeated, mode="paragraph")) == 1
    assert len(split(repeated, mode="groups")) > 1


@pytest.mark.asyncio
async def test_query_decoding():
    import base64

    def reply(req):
        assert json.loads(req.content)["input_type"] == "query"
        return httpx.Response(
            200,
            json={
                "data": [
                    {
                        "index": 0,
                        "embedding": base64.b64encode(
                            bytes([253, 4] + [0] * 1022)
                        ).decode(),
                    }
                ]
            },
        )

    p = Profile(provider="perplexity", model="pplx-embed-v2-context-0.6b")
    a = await Embeddings(
        p, api_key="test", transport=httpx.MockTransport(reply)
    ).embed_queries(["today"])
    assert list(a[0, :2]) == pytest.approx([-0.6, 0.8])


@pytest.mark.asyncio
async def test_reject_bad_vector():
    def reply(req):
        return httpx.Response(200, json={"data": [{"index": 0, "embedding": [1, 2]}]})

    with pytest.raises(ValueError):
        await Embeddings(
            Profile(), api_key="test", transport=httpx.MockTransport(reply)
        ).embed_queries(["today"])


@pytest.mark.asyncio
async def test_scope_and_migration(test_user, monkeypatch):
    monkeypatch.setenv("ECHO_ENABLED", "true")
    monkeypatch.setenv("ECHO_PROFILE", '{"provider":"mock","model":"mock"}')
    from bson import ObjectId

    uid = test_user["user_id"]
    e = Engine()
    await e.db.users.update_one(
        {"_id": ObjectId(uid)}, {"$set": {"preferences.echo": True}}
    )
    entry = await Journal(
        user_id=uid, content_text="Hello", content_json=make_tiptap_json("Hello")
    ).insert()
    await Journal(user_id=str(ObjectId()), content_text="Secret").insert()
    await e.tick()
    assert await e.db.echo_vectors.count_documents({}) == 1
    old = e.profile.key
    e.profile = e.profile.model_copy(update={"dimensions": 512})
    await e.reconcile(uid)
    assert (await e.db.echo_state.find_one({"_id": uid}))["active"] == old
    await e.tick()
    monkeypatch.setenv("ECHO_PROMOTE", e.profile.key)
    await e.reconcile(uid)
    assert (await e.db.echo_state.find_one({"_id": uid}))["active"] == e.profile.key
    await e.db.journals.update_one(
        {"_id": entry.id},
        {
            "$set": {
                "content_text": "New",
                "content_json": make_tiptap_json("New"),
                "updated_at": entry.created_at.replace(year=2020),
            }
        },
    )
    await e.reconcile(uid)
    assert (
        await e.db.echo_vectors.count_documents(
            {"entry": str(entry.id), "status": "ready"}
        )
        == 0
    )


@pytest.mark.asyncio
async def test_disabled_and_pause(authenticated_client, test_user, monkeypatch):
    client = authenticated_client
    uid = test_user["user_id"]
    j = await Journal(user_id=uid, content_text="Pause", rumination_index=0.8).insert()
    req = {"entry_id": str(j.id), "updated_at": j.updated_at.isoformat()}
    endpoint = "/api/v0/echoes/evaluate"
    assert (await client.post(endpoint, json=req)).json()["status"] == "disabled"
    assert (await client.get("/api/v0/echoes/status")).json() == {
        "status": "disabled",
        "indexed": 0,
        "total": 0,
    }
    monkeypatch.setenv("ECHO_ENABLED", "true")
    monkeypatch.setenv("ECHO_PROFILE", '{"provider":"mock","model":"mock"}')
    await client.put("/api/v0/auth/me/preferences", json={"echo": True})
    assert (await client.post(endpoint, json=req)).json()["status"] == "pause"
    assert (await client.get("/api/v0/echoes/pause")).json()["pause"]
    assert await Engine().db.echo_jobs.count_documents({}) == 0
    assert (await client.post(endpoint, json={**req, "resume": True})).json()[
        "status"
    ] == "pending"
    other = await Journal(user_id="another").insert()
    assert (
        await client.post(endpoint, json={**req, "entry_id": str(other.id)})
    ).status_code == 404
    assert (
        await client.post(endpoint, json={**req, "updated_at": "2021-02-02T12:00:00Z"})
    ).status_code == 409


@pytest.mark.asyncio
async def test_budget_and_retry(test_db_client, monkeypatch):
    e = Engine()
    monkeypatch.setenv("ECHO_BYTE_BUDGET", "100")
    await e.reserve(90)
    with pytest.raises(RuntimeError):
        await e.reserve(11)
    attempts = []

    def reply(req):
        attempts.append(req)
        return httpx.Response(429)

    async def no_delay(seconds):
        pass

    monkeypatch.setattr("app.ai.embeddings.service.asyncio.sleep", no_delay)
    with pytest.raises(httpx.HTTPStatusError):
        await Embeddings(
            Profile(), api_key="test", transport=httpx.MockTransport(reply)
        ).embed_queries(["hello"])
    assert len(attempts) == 3
