import json
from unittest.mock import AsyncMock

import pytest
from httpx import AsyncClient

from app.ai.prompts.chat import build_system_prompt
from app.core.services.email_service import build_verification_email
from app.echo.selector import build_selector_prompt, select
from app.journals.api.config import JournalRoutes
from app.journals.utils.search_normalize import build_journal_search_text, normalize_search_text
from tests.config import AUTH_PREFIX, JOURNALS_PREFIX, MEMORY_PREFIX
from tests.conftest import make_tiptap_json


def test_normalize_search_text_variants():
    assert normalize_search_text("كتابِ مَن") == "کتاب من"
    assert normalize_search_text("ياسين كاظم") == "یاسین کاظم"
    assert normalize_search_text("سال ۱۴۰۴ و ١٤٠٥") == "سال 1404 و 1405"
    assert normalize_search_text("خانه‌ام می‌روم") == "خانه ام می روم"
    assert normalize_search_text("ســـلام") == "سلام"
    assert normalize_search_text("Hello WORLD") == "hello world"
    assert build_journal_search_text("می‌روم", "كتاب ١") == "می روم\nکتاب 1"


def test_build_verification_email_en_and_fa():
    en_subj, en_html = build_verification_email("https://example.com/?verify=abc", language="en")
    assert "makth" in en_subj
    assert 'dir="ltr"' in en_html
    assert 'aria-label="makth"' in en_html

    fa_subj, fa_html = build_verification_email("https://example.com/?verify=abc", language="fa")
    assert "مکث" in fa_subj
    assert 'dir="rtl"' in fa_html
    assert 'lang="fa"' in fa_html
    assert 'aria-label="مکث"' in fa_html
    assert "ایمیلت" in fa_html


def test_chat_and_echo_prompts_respect_language():
    base_prompt = build_system_prompt("{}")
    assert "تو" in base_prompt
    assert "شما" in base_prompt
    assert "spoken Persian" in base_prompt

    fa_prompt = build_system_prompt("{}", anchor_block="Anchored", interface_language="fa")
    assert "never translate" in fa_prompt.lower()
    assert "Persian" in fa_prompt
    assert "تو" in fa_prompt

    echo_fa = build_selector_prompt(explain=True, language="fa")
    assert "Persian" in echo_fa
    assert "تو" in echo_fa
    echo_en = build_selector_prompt(explain=True, language="en")
    assert "English" in echo_en
    echo_quote = build_selector_prompt(explain=False, language="fa")
    assert "observation" not in echo_quote


@pytest.mark.asyncio
async def test_echo_select_passes_interface_language(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ECHO_SELECTOR_MODEL", "groq/openai/gpt-oss-120b")
    monkeypatch.setenv("GROQ_API_KEY", "test")
    client = AsyncMock()
    client.generate.return_value = '{"choice":{"candidate":0,"start":0,"end":0,"observation":"هر دو به انتظار اشاره دارن."}}'
    monkeypatch.setattr("app.echo.selector.get_cached_litellm_client", lambda *args: client)

    result = await select("[]", AsyncMock(), synthetic=True, explain=True, language="fa")
    assert json.loads(result)["observation"] == "هر دو به انتظار اشاره دارن."
    assert "Persian" in client.generate.call_args.kwargs["system_prompt"]


@pytest.mark.asyncio
async def test_persian_search_normalization_and_zwnj_preservation(
    authenticated_client: AsyncClient, test_user: dict
):
    text_with_zwnj = "امروز می‌خواهم به کتاب‌فروشی بروم و ۱۲ صفحه بخوانم #کار"
    resp = await authenticated_client.post(
        f"{JOURNALS_PREFIX}{JournalRoutes.ROOT}",
        json={
            "title": "برنامه‌ی امروز",
            "content_json": make_tiptap_json(text_with_zwnj),
            "tags": ["کار", "خانه‌ام"],
        },
    )
    assert resp.status_code == 201
    created = resp.json()
    assert created["title"] == "برنامه‌ی امروز"
    assert created["content_text"] == text_with_zwnj
    assert "search_text" not in created

    for query in ["برنامه ی", "مي خواهم", "كتاب", "كـتاب", "12", "۱۲", "١٢"]:
        list_resp = await authenticated_client.get(
            f"{JOURNALS_PREFIX}{JournalRoutes.ROOT}",
            params={"q": query},
        )
        assert list_resp.status_code == 200
        ids = [item["id"] for item in list_resp.json()["items"]]
        assert created["id"] in ids, f"Query {query!r} did not match Persian entry"

    export_resp = await authenticated_client.get("/api/v0/export", params={"format": "json"})
    assert export_resp.status_code == 200
    bundle = json.loads(export_resp.content.decode("utf-8"))
    assert bundle["entries"][0]["content_text"] == text_with_zwnj
    assert bundle["entries"][0]["tags"] == ["کار", "خانه‌ام"]


@pytest.mark.asyncio
async def test_register_accepts_persian_language(client: AsyncClient):
    resp = await client.post(
        f"{AUTH_PREFIX}/register",
        json={
            "email": "persian-user@example.com",
            "password": "SecurePass123!",
            "confirm_password": "SecurePass123!",
            "language": "fa",
        },
    )
    assert resp.status_code == 201
    login_resp = await client.post(
        f"{AUTH_PREFIX}/login",
        json={"email": "persian-user@example.com", "password": "SecurePass123!"},
    )
    assert login_resp.status_code == 200
    assert login_resp.json()["user"]["preferences"]["language"] == "fa"


@pytest.mark.asyncio
async def test_user_model_updater_passes_interface_language(
    authenticated_client: AsyncClient, monkeypatch: pytest.MonkeyPatch
):
    await authenticated_client.put(
        f"{AUTH_PREFIX}/me/preferences",
        json={"language": "fa"},
    )
    await authenticated_client.post(
        f"{JOURNALS_PREFIX}{JournalRoutes.ROOT}",
        json={"title": "فکر", "content_json": make_tiptap_json("امروز خیلی منتظر موندم.")},
    )

    from app.ai.integrations.mock_llm_client import MockLLMClient

    captured_prompts: list[str] = []
    orig_generate = MockLLMClient.generate

    async def spy_generate(self, prompt, system_prompt=None, max_tokens=500, temperature=0.7):
        captured_prompts.append(prompt)
        return await orig_generate(self, prompt, system_prompt, max_tokens, temperature)

    monkeypatch.setattr(MockLLMClient, "generate", spy_generate)
    resp = await authenticated_client.post(f"{MEMORY_PREFIX}/update-user-model")
    assert resp.status_code == 200
    assert any("Persian (فارسی)" in p for p in captured_prompts)
