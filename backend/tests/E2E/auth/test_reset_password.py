"""Unavailable recovery must never claim an email was sent."""

import pytest
from httpx import AsyncClient


@pytest.mark.asyncio
async def test_reset_unavailable_for_every_account(client: AsyncClient, test_user: dict):
    for email in (test_user["email"], "unknown@example.com"):
        response = await client.post("/api/v0/auth/reset-password", json={"email": email})
        assert response.status_code == 501
        assert response.json()["detail"] == "Password recovery is unavailable."
