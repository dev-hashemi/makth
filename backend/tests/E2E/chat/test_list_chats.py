"""
E2E tests for listing chats.

Tests the happy path for the GET /api/v0/chats endpoint.
"""

import pytest
from httpx import AsyncClient
from datetime import datetime

from app.chat.db.models import Chat, ChatMessage
from tests.config import CHAT_PREFIX


@pytest.mark.asyncio
async def test_list_chats_empty(authenticated_client: AsyncClient, test_user: dict):
    """
    Test listing chats when user has no chats.

    Args:
        authenticated_client: HTTP client with authentication headers
        test_user: Test user fixture with credentials
    """
    response = await authenticated_client.get(CHAT_PREFIX)

    assert response.status_code == 200
    response_data = response.json()

    assert response_data["total"] == 0
    assert response_data["items"] == []
    assert response_data["page"] == 1
    assert response_data["page_size"] == 50
    assert response_data["total_pages"] == 0


@pytest.mark.asyncio
async def test_list_chats_with_data(authenticated_client: AsyncClient, test_user: dict):
    """
    Test listing chats when user has multiple chats.

    Args:
        authenticated_client: HTTP client with authentication headers
        test_user: Test user fixture with credentials
    """
    user_id = test_user["user_id"]

    chats_data = [
        {"title": "Chat One", "message_count": 2},
        {"title": "Chat Two", "message_count": 4},
        {"title": "Chat Three", "message_count": 1},
    ]

    for cd in chats_data:
        chat = Chat(
            user_id=user_id,
            title=cd["title"],
            messages=[ChatMessage(role="user", content="Hello") for _ in range(cd["message_count"])],
        )
        await chat.insert()

    response = await authenticated_client.get(CHAT_PREFIX)

    assert response.status_code == 200
    response_data = response.json()

    assert response_data["total"] == 3
    assert len(response_data["items"]) == 3
    assert response_data["page"] == 1
    assert response_data["page_size"] == 50
    assert response_data["total_pages"] == 1

    titles = [item["title"] for item in response_data["items"]]
    assert "Chat One" in titles
    assert "Chat Two" in titles
    assert "Chat Three" in titles

    for item in response_data["items"]:
        assert "id" in item
        assert "title" in item
        assert "message_count" in item
        assert "created_at" in item
        assert "updated_at" in item


@pytest.mark.asyncio
async def test_list_chats_pagination(authenticated_client: AsyncClient, test_user: dict):
    """
    Test pagination when listing chats.

    Args:
        authenticated_client: HTTP client with authentication headers
        test_user: Test user fixture with credentials
    """
    user_id = test_user["user_id"]

    for i in range(5):
        chat = Chat(
            user_id=user_id,
            title=f"Chat {i + 1}",
            messages=[ChatMessage(role="user", content=f"Message {i + 1}")],
        )
        await chat.insert()

    response = await authenticated_client.get(f"{CHAT_PREFIX}?page=1&page_size=2")

    assert response.status_code == 200
    response_data = response.json()

    assert response_data["total"] == 5
    assert len(response_data["items"]) == 2
    assert response_data["page"] == 1
    assert response_data["page_size"] == 2
    assert response_data["total_pages"] == 3

    response_page2 = await authenticated_client.get(f"{CHAT_PREFIX}?page=2&page_size=2")

    assert response_page2.status_code == 200
    response_data_page2 = response_page2.json()

    assert response_data_page2["total"] == 5
    assert len(response_data_page2["items"]) == 2
    assert response_data_page2["page"] == 2


@pytest.mark.asyncio
async def test_list_chats_with_overlong_title(authenticated_client: AsyncClient, test_user: dict):
    """
    Test that legacy/raw documents in MongoDB with titles exceeding 100 characters
    are truncated gracefully rather than skipped with validation errors.
    """
    user_id = test_user["user_id"]

    long_title = "I just received this emotional reflection on my journaling and I'd like to explore it with you: " + "a" * 100
    chat = Chat(
        user_id=user_id,
        title=long_title,
        messages=[ChatMessage(role="user", content="Hello")],
    )
    await chat.insert()

    response = await authenticated_client.get(CHAT_PREFIX)
    assert response.status_code == 200
    response_data = response.json()
    assert response_data["total"] == 1
    assert len(response_data["items"]) == 1
    assert len(response_data["items"][0]["title"]) <= 100
    assert response_data["items"][0]["title"].endswith("...")


@pytest.mark.asyncio
async def test_list_chats_filtered_by_linked_entry_id(
    authenticated_client: AsyncClient, test_user: dict
):
    """Test filtering chats by linked_entry_id returns only conversations bound to that entry."""
    user_id = test_user["user_id"]

    await Chat(
        user_id=user_id,
        title="About entry A",
        linked_entry_id="entry-a",
        context_type="journal",
        source_title="Not asking",
        source_date="October 14",
        messages=[ChatMessage(role="assistant", content="What were you hoping would happen?")],
    ).insert()
    await Chat(
        user_id=user_id,
        title="About entry B",
        linked_entry_id="entry-b",
        context_type="journal",
        source_title="The call",
        messages=[ChatMessage(role="user", content="I called today")],
    ).insert()

    response = await authenticated_client.get(f"{CHAT_PREFIX}?linked_entry_id=entry-a")
    assert response.status_code == 200
    data = response.json()
    assert data["total"] == 1
    assert len(data["items"]) == 1
    assert data["items"][0]["linked_entry_id"] == "entry-a"
    assert data["items"][0]["source_title"] == "Not asking"
    assert data["items"][0]["source_date"] == "October 14"




@pytest.mark.asyncio
async def test_search_before_pagination(authenticated_client: AsyncClient, test_user: dict):
    for title in ("ABC.1", "ABC.2", "ABCx3", "other"):
        await Chat(user_id=test_user["user_id"], title=title).insert()
    response = await authenticated_client.get(CHAT_PREFIX, params={"q": "abc.", "page_size": 1, "page": 2})
    assert response.json()["total"] == 2
    assert response.json()["items"][0]["title"] == "ABC.1"
