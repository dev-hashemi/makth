import json
from unittest.mock import AsyncMock

import pytest
from pydantic import ValidationError

from app.echo.selector import route, select


def test_routes(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("GROQ_API_KEY", "test")
    monkeypatch.setenv("OPENROUTER_API_KEY", "other")
    monkeypatch.delenv("ECHO_GROQ_ZDR_VERIFIED", raising=False)
    model = "groq/openai/gpt-oss-120b"
    with pytest.raises(ValueError):
        route(model)
    with pytest.raises(ValueError):
        route("groq/unknown", synthetic=True)
    with pytest.raises(ValueError):
        route("openrouter/paid")
    monkeypatch.setenv("ECHO_GROQ_ZDR_VERIFIED", "true")
    assert route(model)["api_key"] == "test"
    params = route("openrouter/model:free")
    assert params["api_key"] == "other"
    assert params["extra_body"]["provider"] == {
        "zdr": True,
        "data_collection": "deny",
        "allow_fallbacks": False,
        "require_parameters": True,
    }


@pytest.mark.asyncio
async def test_selector(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ECHO_SELECTOR_MODEL", "groq/openai/gpt-oss-120b")
    monkeypatch.setenv("GROQ_API_KEY", "test")
    client = AsyncMock()

    def factory(models, *args):
        params = json.loads(models[0])["litellm_params"]
        assert params["response_format"]["json_schema"]["strict"]
        return client

    monkeypatch.setattr("app.echo.selector.get_cached_litellm_client", factory)
    reserve = AsyncMock()
    client.generate.return_value = '{"choice":null}'
    assert await select("[]", reserve, synthetic=True) == "null"
    reserve.assert_awaited_once()
    for bad in ["null", "[]", '{"choice":{}}', '{"choice":null,"extra":0}']:
        client.generate.return_value = bad
        with pytest.raises(ValidationError):
            await select("[]", reserve, synthetic=True)


@pytest.mark.asyncio
async def test_quote_only_selector(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ECHO_SELECTOR_MODEL", "groq/openai/gpt-oss-120b")
    monkeypatch.setenv("GROQ_API_KEY", "test")
    client = AsyncMock()

    def factory(models, *args):
        params = json.loads(models[0])["litellm_params"]
        schema = params["response_format"]["json_schema"]["schema"]
        choice = schema["properties"]["choice"]["anyOf"][1]
        assert choice["required"] == ["candidate", "start", "end"]
        assert "observation" not in choice["properties"]
        assert not choice["additionalProperties"]
        return client

    monkeypatch.setattr("app.echo.selector.get_cached_litellm_client", factory)
    choice = {"candidate": 0, "start": 1, "end": 1}
    client.generate.return_value = json.dumps({"choice": choice})
    result = await select("[]", AsyncMock(), synthetic=True, explain=False)
    assert json.loads(result) == choice
    assert "observation" not in client.generate.call_args.kwargs["system_prompt"]
    client.generate.return_value = '{"choice":null}'
    assert await select("[]", AsyncMock(), synthetic=True, explain=False) == "null"
    client.generate.return_value = json.dumps(
        {"choice": {**choice, "observation": "Extra"}}
    )
    with pytest.raises(ValidationError):
        await select("[]", AsyncMock(), synthetic=True, explain=False)


@pytest.mark.asyncio
async def test_production_selector_validates_before_returning(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.echo.engine import Engine

    monkeypatch.setenv("ECHO_SELECTOR_MODEL", "groq/openai/gpt-oss-120b")
    monkeypatch.setenv("GROQ_API_KEY", "test")
    monkeypatch.delenv("ECHO_GROQ_ZDR_VERIFIED", raising=False)
    worker = AsyncMock()
    client = AsyncMock()
    monkeypatch.setattr(
        "app.echo.selector.get_cached_litellm_client", lambda *args: client
    )
    with pytest.raises(ValueError):
        await Engine.choose(worker, "[]")
    worker.reserve.assert_not_awaited()
    client.generate.assert_not_awaited()
    monkeypatch.setenv("ECHO_GROQ_ZDR_VERIFIED", "true")
    choice = {
        "candidate": 0,
        "start": 1,
        "end": 1,
        "observation": "You seem to be finding time to read again.",
    }
    client.generate.return_value = json.dumps({"choice": choice})
    assert json.loads(await Engine.choose(worker, "[]")) == choice
    for field, value in [
        ("candidate", -1),
        ("start", "0"),
        ("observation", "   "),
        ("observation", "a\nb"),
        ("observation", "a" * 221),
    ]:
        client.generate.return_value = json.dumps({"choice": {**choice, field: value}})
        with pytest.raises(ValidationError):
            await Engine.choose(worker, "[]")
    worker.reserve.side_effect = RuntimeError("exhausted")
    client.generate.reset_mock()
    with pytest.raises(RuntimeError):
        await Engine.choose(worker, "[]")
    client.generate.assert_not_awaited()
