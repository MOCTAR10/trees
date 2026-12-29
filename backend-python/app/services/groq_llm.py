"""Groq chat-completions client (structured JSON generation).

Default model: openai/gpt-oss-120b (GROQ_MODEL env override). The model id
is configuration, never hard-pinned — Groq has retired the Llama 3.x
versatile ids.
"""

import asyncio
import json

import httpx

from app.config import get_settings
from app.services import http

#: Longest wait, retries included. The text of a scan is a bonus and is asked before the scan
#: is recorded: it must stay short. A plan is the answer itself, but the
#: app stops waiting after 25 s (API_TIMEOUT_MS).
TEXT_TIMEOUT_S = 15.0
PLAN_TIMEOUT_S = 20.0


async def _complete(payload: dict, limit_s: float) -> str:
    settings = get_settings()
    headers = {
        "Authorization": f"Bearer {settings.groq_api_key}",
        "Content-Type": "application/json",
    }
    try:
        async with asyncio.timeout(limit_s):
            resp = await http.request(
                "POST",
                f"{settings.groq_base_url}/chat/completions",
                json=payload,
                headers=headers,
                timeout=limit_s,
            )
    except (TimeoutError, httpx.TransportError) as exc:
        raise RuntimeError(f"Groq unreachable ({type(exc).__name__})") from None
    resp.raise_for_status()
    return resp.json()["choices"][0]["message"]["content"]


async def chat_json(
    system_prompt: str,
    user_prompt: str,
    temperature: float = 0.2,
    max_tokens: int = 4096,
) -> dict:
    """Call Groq with JSON response format; return the parsed object."""
    settings = get_settings()
    if not settings.groq_api_key:
        raise RuntimeError("GROQ_API_KEY is not configured")

    payload = {
        "model": settings.groq_model,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ],
        "temperature": temperature,
        "max_tokens": max_tokens,
        "response_format": {"type": "json_object"},
    }
    return json.loads(await _complete(payload, PLAN_TIMEOUT_S))


async def chat_text(
    system_prompt: str,
    user_prompt: str,
    temperature: float = 0.4,
    max_tokens: int = 2048,
) -> str:
    """Free-text completion (French user-facing narratives)."""
    settings = get_settings()
    if not settings.groq_api_key:
        raise RuntimeError("GROQ_API_KEY is not configured")

    payload = {
        "model": settings.groq_model,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ],
        "temperature": temperature,
        "max_tokens": max_tokens,
    }
    return await _complete(payload, TEXT_TIMEOUT_S)
