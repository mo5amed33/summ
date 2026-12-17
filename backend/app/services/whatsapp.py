import hashlib
import hmac
from typing import Any

import httpx

from app.core.config import Settings


def valid_signature(secret: str, body: bytes, signature: str | None) -> bool:
    if not secret or not signature or not signature.startswith("sha256="):
        return False
    expected = hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, signature.removeprefix("sha256="))


def extract_message_ids(payload: dict[str, Any]) -> list[str]:
    ids: list[str] = []
    for entry in payload.get("entry", []):
        for change in entry.get("changes", []):
            value = change.get("value", {})
            for message in value.get("messages", []):
                if message.get("id"):
                    ids.append(str(message["id"]))
            for status in value.get("statuses", []):
                if status.get("id") and status.get("status"):
                    ids.append(f"status:{status['id']}:{status['status']}")
    return ids


async def send_text(settings: Settings, to: str, body: str) -> dict[str, Any]:
    """Send through Meta Cloud API. Callers must enforce opt-in and 24h rules."""
    if not settings.whatsapp_access_token or not settings.whatsapp_phone_number_id:
        raise RuntimeError("WhatsApp Cloud API is not configured")
    url = f"https://graph.facebook.com/v21.0/{settings.whatsapp_phone_number_id}/messages"
    async with httpx.AsyncClient(timeout=30) as client:
        response = await client.post(
            url,
            headers={"Authorization": f"Bearer {settings.whatsapp_access_token}"},
            json={
                "messaging_product": "whatsapp",
                "to": to,
                "type": "text",
                "text": {"body": body},
            },
        )
        response.raise_for_status()
        return response.json()
