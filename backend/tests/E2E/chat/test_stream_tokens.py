import json
from collections.abc import AsyncIterator
from unittest.mock import Mock

import pytest
from fastapi import FastAPI
from httpx import AsyncClient

from app.ai.integrations.base import LLMClient
from app.ai.llm_provider import get_llm_client
from app.chat.db.models import Chat


@pytest.mark.asyncio
@pytest.mark.parametrize("fails", [False, True])
async def test_stream_preserves_token_order_and_persists_partial_replies(
    app: FastAPI, authenticated_client: AsyncClient, fails: bool
) -> None:
    async def generate_stream(**kwargs: object) -> AsyncIterator[str]:
        yield "first"
        yield " second"
        if fails:
            raise RuntimeError("provider disconnected")

    llm = Mock(spec=LLMClient)
    llm.generate_stream = generate_stream
    app.dependency_overrides[get_llm_client] = lambda: llm

    response = await authenticated_client.post(
        "/api/v0/chat/stream", json={"content": "hello", "message_id": "client-message"}
    )

    assert response.status_code == 200
    events = []
    for block in response.text.strip().split("\n\n"):
        name, data = block.splitlines()
        events.append((name.removeprefix("event: "), json.loads(data.removeprefix("data: "))))
    chat_id = events[0][1]["chat_id"]
    assert events[:4] == [
        ("context_loaded", {"chat_id": chat_id}),
        ("ack", {"message_id": "client-message"}),
        ("token", {"content": "first"}),
        ("token", {"content": " second"}),
    ]
    terminal = ("error", {"content": "An unexpected error occurred during generation."}) if fails else (
        "done", {"chat_id": chat_id, "is_first": True}
    )
    assert events[4:] == [terminal]
    chat = await Chat.get(chat_id)
    assert [(message.role, message.content) for message in chat.messages] == [
        ("user", "hello"), ("assistant", "first second")
    ]


@pytest.mark.asyncio
async def test_failed_edit_preserves_original_and_retry_replaces_only_last_turn(
    app: FastAPI, authenticated_client: AsyncClient, test_user: dict
) -> None:
    from app.chat.db.models import ChatMessage

    chat = Chat(user_id=test_user["user_id"], messages=[
        ChatMessage(role="assistant", content="opening"),
        ChatMessage(role="user", content="old"),
        ChatMessage(role="assistant", content="original"),
    ])
    await chat.insert()
    payload = dict(chat_id=str(chat.id), edit_message_index=1, original_content="old",
                   expected_message_count=3, content="corrected")

    async def interrupted(**kwargs: object) -> AsyncIterator[str]:
        yield "partial"
        raise RuntimeError("disconnected")

    llm = Mock(spec=LLMClient)
    llm.generate_stream = interrupted
    app.dependency_overrides[get_llm_client] = lambda: llm
    url = "/api/v0/chat/stream"
    response = await authenticated_client.post(url, json=payload)
    assert "event: error" in response.text
    assert [m.content for m in (await Chat.get(chat.id)).messages] == ["opening", "old", "original"]

    async def success(**kwargs: object) -> AsyncIterator[str]:
        yield "replacement"

    llm.generate_stream = success
    assert "event: done" in (await authenticated_client.post(url, json=payload)).text
    assert "event: error" in (await authenticated_client.post(url, json=payload)).text
    assert [m.content for m in (await Chat.get(chat.id)).messages] == ["opening", "corrected", "replacement"]
    for index in (0, 2, 3):
        assert "event: error" in (await authenticated_client.post(url, json={**payload, "edit_message_index": index})).text

    follow_up = dict(chat_id=str(chat.id), expected_message_count=3, content="next")
    assert "event: done" in (await authenticated_client.post(url, json=follow_up)).text
    assert "event: error" in (await authenticated_client.post(url, json=follow_up)).text
    assert len((await Chat.get(chat.id)).messages) == 5


@pytest.mark.asyncio
async def test_concurrent_reply_prevents_edit_overwriting_history(
    app: FastAPI, authenticated_client: AsyncClient, test_user: dict
) -> None:
    from app.chat.db.models import ChatMessage
    from app.chat.db.repository import ChatRepository

    chat = Chat(user_id=test_user["user_id"], messages=[
        ChatMessage(role="user", content="initial"),
        ChatMessage(role="assistant", content="answer"),
    ])
    await chat.insert()

    async def reply(**kwargs: object) -> AsyncIterator[str]:
        yield "partial"
        await ChatRepository().append_message(chat.id, chat.user_id, "user", "newer")
        yield " reply"

    llm = Mock(spec=LLMClient)
    llm.generate_stream = reply
    app.dependency_overrides[get_llm_client] = lambda: llm
    result = await authenticated_client.post("/api/v0/chat/stream", json={
        "chat_id": str(chat.id), "edit_message_index": 0, "expected_message_count": 2,
        "original_content": "initial", "content": "edited",
    })
    assert '"stale": true' in result.text
    assert "event: done" not in result.text
    assert [m.content for m in (await Chat.get(chat.id)).messages] == ["initial", "answer", "newer"]


@pytest.mark.asyncio
async def test_interrupted_send_keeps_writer_message_and_retries_once(
    app: FastAPI, authenticated_client: AsyncClient, test_user: dict
) -> None:
    chat = Chat(user_id=test_user["user_id"])
    await chat.insert()
    url = "/api/v0/chat/stream"
    payload = dict(chat_id=str(chat.id), content="keep this", expected_message_count=0, message_id="writer")

    async def interrupted(**kwargs: object) -> AsyncIterator[str]:
        assert [m.content for m in (await Chat.get(chat.id)).messages] == ["keep this"]
        yield "partial"
        raise RuntimeError("disconnected")

    llm = Mock(spec=LLMClient)
    llm.generate_stream = interrupted
    app.dependency_overrides[get_llm_client] = lambda: llm
    response = await authenticated_client.post(url, json=payload)
    assert '"saved": true' in response.text and "event: token" in response.text
    assert "event: error" in response.text
    assert [m.content for m in (await Chat.get(chat.id)).messages] == ["keep this"]

    async def success(**kwargs: object) -> AsyncIterator[str]:
        yield "complete"

    llm.generate_stream = success
    for change in ({"message_id": "other"}, {"content": "different"}):
        assert '"stale": true' in (await authenticated_client.post(url, json={**payload, **change})).text
    assert "event: done" in (await authenticated_client.post(url, json=payload)).text
    assert '"stale": true' in (await authenticated_client.post(url, json=payload)).text
    assert [m.content for m in (await Chat.get(chat.id)).messages] == ["keep this", "complete"]
