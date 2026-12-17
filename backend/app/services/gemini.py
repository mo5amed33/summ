from dataclasses import dataclass
from typing import Any

import httpx

from app.core.config import Settings


@dataclass(frozen=True)
class GeminiResult:
    answer: str | None
    model: str
    prompt_tokens: int | None = None
    output_tokens: int | None = None
    total_tokens: int | None = None
    unavailable_reason: str | None = None


def _extract_text(data: dict[str, Any]) -> str | None:
    try:
        parts = data["candidates"][0]["content"]["parts"]
        text = "".join(str(part.get("text", "")) for part in parts if isinstance(part, dict)).strip()
        return text or None
    except (KeyError, IndexError, TypeError, AttributeError):
        return None


async def generate_grounded_answer(
    settings: Settings,
    prompt: str,
    *,
    transport: httpx.AsyncBaseTransport | None = None,
) -> GeminiResult:
    """
    Call Gemini only with a server-side key.

    The caller supplies a prompt grounded exclusively in opportunities already
    authorized for the student. Gemini receives no SQL, database credentials,
    or direct tool execution capability; SUMM tools stay allow-listed in
    FastAPI and mutating tools still require explicit confirmation.
    """
    model = settings.gemini_model or "gemini-2.5-flash"
    if not settings.gemini_api_key:
        return GeminiResult(answer=None, model=model, unavailable_reason="not_configured")

    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
    payload = {
        "contents": [{"role": "user", "parts": [{"text": prompt}]}],
        "generationConfig": {
            "temperature": max(0.0, min(settings.gemini_temperature, 1.0)),
            "maxOutputTokens": settings.gemini_max_output_tokens,
        },
    }
    try:
        async with httpx.AsyncClient(
            timeout=settings.gemini_timeout_seconds,
            transport=transport,
        ) as client:
            response = await client.post(
                url,
                headers={"x-goog-api-key": settings.gemini_api_key},
                json=payload,
            )
            response.raise_for_status()
            data = response.json()
    except httpx.TimeoutException:
        return GeminiResult(answer=None, model=model, unavailable_reason="timeout")
    except (httpx.HTTPError, ValueError):
        return GeminiResult(answer=None, model=model, unavailable_reason="provider_error")

    if not isinstance(data, dict):
        return GeminiResult(answer=None, model=model, unavailable_reason="invalid_response")
    answer = _extract_text(data)
    usage = data.get("usageMetadata") if isinstance(data.get("usageMetadata"), dict) else {}
    return GeminiResult(
        answer=answer,
        model=model,
        prompt_tokens=usage.get("promptTokenCount"),
        output_tokens=usage.get("candidatesTokenCount"),
        total_tokens=usage.get("totalTokenCount"),
        unavailable_reason=None if answer else "empty_response",
    )
