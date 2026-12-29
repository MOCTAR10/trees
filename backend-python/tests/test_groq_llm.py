"""Groq texts: a silent service never holds a scan nor a plan."""

import asyncio

import httpx
import pytest
import respx

from app.services import groq_llm, http

ANSWER = {"choices": [{"message": {"content": '{"ok": true}'}}]}


@pytest.fixture(autouse=True)
def key(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "secret-key-123")
    monkeypatch.setattr(http, "INITIAL_BACKOFF_S", 0.01)


@pytest.mark.asyncio
async def test_a_silent_service_is_cut_at_the_limit_retries_included(monkeypatch):
    async def slow(*_args, **_kwargs):
        await asyncio.sleep(5)

    monkeypatch.setattr(groq_llm, "TEXT_TIMEOUT_S", 0.05)
    monkeypatch.setattr(groq_llm, "PLAN_TIMEOUT_S", 0.05)
    monkeypatch.setattr(groq_llm.http, "request", slow)
    for ask in (groq_llm.chat_text, groq_llm.chat_json):
        with pytest.raises(RuntimeError, match="unreachable") as error:
            await ask("system", "user")
        assert "secret-key-123" not in str(error.value)


@pytest.mark.asyncio
async def test_a_short_refusal_is_still_tried_again():
    with respx.mock:
        route = respx.post(url__regex=r".*/chat/completions").mock(
            side_effect=[httpx.Response(503), httpx.Response(200, json=ANSWER)]
        )
        assert await groq_llm.chat_json("system", "user") == {"ok": True}
    assert route.call_count == 2


@pytest.mark.asyncio
async def test_a_wrong_key_is_an_error():
    with respx.mock:
        respx.post(url__regex=r".*/chat/completions").mock(return_value=httpx.Response(401))
        with pytest.raises(httpx.HTTPStatusError):
            await groq_llm.chat_text("system", "user")
