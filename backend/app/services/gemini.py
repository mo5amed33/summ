import logging
import re
from dataclasses import dataclass
from typing import Any

import httpx

from app.core.config import Settings

logger = logging.getLogger(__name__)

_MAX_PROVIDER_MESSAGE_CHARS = 200
_SECRET_PATTERNS = (
    re.compile(r"AIza[0-9A-Za-z_-]{10,}"),
    re.compile(r"(?i)(api[_-]?key\s*[:=]\s*)\S+"),
    re.compile(r"(?i)(bearer\s+)\S+"),
)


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


def _sanitize_provider_message(message: object, api_key: str | None) -> str:
    """Return a short provider message safe for logs.

    Only Google's error message/status is extracted by the caller. This
    helper additionally removes the configured key and common credential
    shapes, collapses whitespace, and truncates the result. It never sees
    request headers or the prompt.
    """
    text = " ".join(str(message or "").split())
    if api_key:
        text = text.replace(api_key, "[redacted]")
    for pattern in _SECRET_PATTERNS:
        text = pattern.sub(
            lambda match: f"{match.group(1)}[redacted]" if match.lastindex else "[redacted]",
            text,
        )
    if len(text) > _MAX_PROVIDER_MESSAGE_CHARS:
        text = text[: _MAX_PROVIDER_MESSAGE_CHARS - 1].rstrip() + "…"
    return text or "no provider message"


def _provider_error_message(response: httpx.Response, api_key: str | None) -> str:
    try:
        data = response.json()
    except ValueError:
        return "no provider message"
    if not isinstance(data, dict):
        return "no provider message"
    error = data.get("error")
    if isinstance(error, dict):
        message = error.get("message") or error.get("status")
    else:
        message = error
    return _sanitize_provider_message(message, api_key)


async def generate_grounded_answer(
    settings: Settings,
    prompt: str,
    *,
    transport: httpx.AsyncBaseTransport | None = None,
    json_response: bool = False,
    max_output_tokens: int | None = None,
    temperature: float | None = None,
) -> GeminiResult:
    """
    Call Gemini only with a server-side key.

    The caller supplies a prompt grounded exclusively in opportunities already
    authorized for the student. Gemini receives no SQL, database credentials,
    or direct tool execution capability; SUMM tools stay allow-listed in
    FastAPI and mutating tools still require explicit confirmation.
    """
    model = settings.gemini_model or "gemini-3.5-flash-lite"
    if not settings.gemini_api_key:
        return GeminiResult(answer=None, model=model, unavailable_reason="not_configured")

    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
    generation_config: dict[str, Any] = {
        "temperature": max(
            0.0,
            min(
                settings.gemini_temperature
                if temperature is None else temperature,
                1.0,
            ),
        ),
        # Callers may only tighten the configured output cap (cost
        # control for classification), never raise it past settings.
        "maxOutputTokens": max(
            1,
            min(
                settings.gemini_max_output_tokens,
                max_output_tokens
                if max_output_tokens is not None
                else settings.gemini_max_output_tokens,
            ),
        ),
    }
    if json_response:
        generation_config["responseMimeType"] = "application/json"
    payload = {
        "contents": [{"role": "user", "parts": [{"text": prompt}]}],
        "generationConfig": generation_config,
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
    except httpx.HTTPStatusError as exc:
        status_code = exc.response.status_code
        logger.warning(
            "Gemini provider HTTP error: status=%s model=%s message=%s",
            status_code,
            model,
            _provider_error_message(exc.response, settings.gemini_api_key),
        )
        return GeminiResult(
            answer=None,
            model=model,
            unavailable_reason=f"provider_http_{status_code}",
        )
    except httpx.TimeoutException:
        logger.warning("Gemini provider timeout: model=%s", model)
        return GeminiResult(answer=None, model=model, unavailable_reason="timeout")
    except httpx.NetworkError:
        logger.warning("Gemini provider network error: model=%s", model)
        return GeminiResult(answer=None, model=model, unavailable_reason="network_error")
    except ValueError as exc:
        logger.warning(
            "Gemini provider invalid response: error_type=%s model=%s",
            type(exc).__name__,
            model,
        )
        return GeminiResult(answer=None, model=model, unavailable_reason="invalid_response")
    except httpx.HTTPError as exc:
        logger.warning(
            "Gemini provider error: error_type=%s model=%s",
            type(exc).__name__,
            model,
        )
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
