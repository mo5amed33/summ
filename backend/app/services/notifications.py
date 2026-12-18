"""Deterministic course-deadline reminders for WhatsApp Cloud API.

This module is deliberately independent from ``app.main`` and
``app.services.repository``. A scheduler (Azure Container Apps Job, cron, or
another worker) can call :func:`process_reminder_candidates` with a store and
sender. Nothing is sent unless the caller supplies a configured sender and
explicitly runs the processor in non-dry-run mode.

Gemini is optional: callers may inject a summarizer, but eligibility, dates,
quiet hours, opt-in, and idempotency are always calculated deterministically
from stored data. Without Gemini, the Arabic fallback message below is used.
"""

from __future__ import annotations

import hashlib
from dataclasses import dataclass
from datetime import datetime, time, timedelta, timezone
from typing import Any, Awaitable, Callable, Protocol
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import httpx

from app.core.config import Settings


@dataclass(frozen=True)
class ReminderPreferences:
    timezone: str = "Africa/Cairo"
    reminder_mode: str = "both"  # hours_before | study_time | both
    remind_hours_before: int = 24
    study_time: time | None = time(20, 0)
    quiet_hours_start: time | None = time(23, 0)
    quiet_hours_end: time | None = time(8, 0)
    whatsapp_enabled: bool = False
    whatsapp_last_inbound_at: datetime | None = None


@dataclass(frozen=True)
class ReminderCandidate:
    user_id: str
    task_id: str
    task_title: str
    due_at: datetime
    course_title: str | None = None
    task_url: str | None = None
    course_url: str | None = None
    status: str = "pending"
    priority: str = "normal"
    whatsapp_number: str | None = None
    whatsapp_opt_in: bool = False
    preferences: ReminderPreferences = ReminderPreferences()

    @property
    def direct_url(self) -> str | None:
        return self.task_url or self.course_url


@dataclass(frozen=True)
class ReminderTrigger:
    kind: str  # hours_before | study_time
    scheduled_for: datetime
    idempotency_key: str


@dataclass(frozen=True)
class ProcessResult:
    examined: int = 0
    eligible: int = 0
    due: int = 0
    claimed: int = 0
    sent: int = 0
    skipped: int = 0
    failed: int = 0
    dry_run: bool = False


class ReminderStore(Protocol):
    def claim_job(
        self,
        candidate: ReminderCandidate,
        trigger: ReminderTrigger,
        payload: dict[str, Any],
    ) -> str | None:
        """Atomically create/claim a job, or return None if already handled."""
        ...

    def mark_sent(
        self,
        job_id: str,
        *,
        provider_message_id: str | None,
        request_payload: dict[str, Any],
        response_payload: dict[str, Any] | None,
    ) -> None:
        ...

    def mark_failed(self, job_id: str, error: str) -> None:
        ...


class ReminderSender(Protocol):
    async def send(self, payload: dict[str, Any]) -> dict[str, Any]:
        ...


Summarizer = Callable[[ReminderCandidate, str], Awaitable[str | None]]


def parse_datetime(value: str | datetime | None) -> datetime | None:
    if value is None:
        return None
    if isinstance(value, datetime):
        parsed = value
    else:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(timezone.utc)


def parse_time(value: str | time | None) -> time | None:
    if value is None or isinstance(value, time):
        return value
    parts = value.split(":")
    if len(parts) < 2:
        return None
    return time(int(parts[0]), int(parts[1]), int(parts[2]) if len(parts) > 2 else 0)


def _zone(name: str) -> ZoneInfo:
    try:
        return ZoneInfo(name or "Africa/Cairo")
    except (ZoneInfoNotFoundError, ValueError):
        return ZoneInfo("Africa/Cairo")


def _in_quiet_hours(local: datetime, start: time | None, end: time | None) -> bool:
    if start is None or end is None or start == end:
        return False
    current = local.timetz().replace(tzinfo=None)
    if start < end:
        return start <= current < end
    return current >= start or current < end


def adjust_for_quiet_hours(
    scheduled_for: datetime,
    preferences: ReminderPreferences,
) -> datetime:
    """Move a reminder to the end of quiet hours in the student's timezone."""
    zone = _zone(preferences.timezone)
    local = scheduled_for.astimezone(zone)
    start = preferences.quiet_hours_start
    end = preferences.quiet_hours_end
    if not _in_quiet_hours(local, start, end) or end is None:
        return scheduled_for.astimezone(timezone.utc)

    quiet_end = datetime.combine(local.date(), end, tzinfo=zone)
    # Overnight quiet hours: 23:00-08:00. At 23:30 the end is tomorrow;
    # at 02:00 the end is today. Same-day quiet hours end later today.
    if start is not None and start > end and local.timetz().replace(tzinfo=None) >= start:
        quiet_end += timedelta(days=1)
    elif quiet_end <= local:
        quiet_end += timedelta(days=1)
    return quiet_end.astimezone(timezone.utc)


def _idempotency_key(candidate: ReminderCandidate, trigger_kind: str) -> str:
    preferences = candidate.preferences
    raw = "|".join(
        [
            "course-task-reminder-v1",
            candidate.user_id,
            candidate.task_id,
            trigger_kind,
            candidate.due_at.astimezone(timezone.utc).isoformat(),
            preferences.timezone,
            str(preferences.remind_hours_before),
            preferences.study_time.isoformat() if preferences.study_time else "",
        ]
    )
    digest = hashlib.sha256(raw.encode("utf-8")).hexdigest()
    return f"course-task:{candidate.task_id}:{trigger_kind}:{digest}"


def reminder_triggers(candidate: ReminderCandidate) -> list[ReminderTrigger]:
    preferences = candidate.preferences
    zone = _zone(preferences.timezone)
    due_utc = candidate.due_at.astimezone(timezone.utc)
    triggers: list[ReminderTrigger] = []

    if preferences.reminder_mode in {"hours_before", "both"}:
        scheduled = due_utc - timedelta(hours=max(0, preferences.remind_hours_before))
        scheduled = adjust_for_quiet_hours(scheduled, preferences)
        triggers.append(
            ReminderTrigger(
                kind="hours_before",
                scheduled_for=scheduled,
                idempotency_key=_idempotency_key(candidate, "hours_before"),
            )
        )

    if preferences.reminder_mode in {"study_time", "both"} and preferences.study_time:
        due_local = due_utc.astimezone(zone)
        scheduled_local = datetime.combine(due_local.date(), preferences.study_time, tzinfo=zone)
        if scheduled_local >= due_local:
            scheduled_local -= timedelta(days=1)
        scheduled = adjust_for_quiet_hours(scheduled_local.astimezone(timezone.utc), preferences)
        triggers.append(
            ReminderTrigger(
                kind="study_time",
                scheduled_for=scheduled,
                idempotency_key=_idempotency_key(candidate, "study_time"),
            )
        )

    # If both modes collapse to the same minute, keep one deterministic job.
    unique: dict[tuple[str, int], ReminderTrigger] = {}
    for trigger in triggers:
        unique[(trigger.kind, int(trigger.scheduled_for.timestamp() // 60))] = trigger
    return sorted(unique.values(), key=lambda item: item.scheduled_for)


def eligibility_reason(candidate: ReminderCandidate) -> str | None:
    if candidate.status in {"completed", "cancelled"}:
        return "task_closed"
    if not candidate.preferences.whatsapp_enabled:
        return "whatsapp_disabled"
    if not candidate.whatsapp_opt_in:
        return "whatsapp_not_opted_in"
    if not candidate.whatsapp_number:
        return "whatsapp_number_missing"
    return None


def time_remaining_label(due_at: datetime, now: datetime) -> str:
    seconds = int((due_at - now).total_seconds())
    if seconds < 0:
        minutes = max(1, abs(seconds) // 60)
        if minutes < 60:
            return f"متأخر من {minutes} دقيقة"
        if minutes < 60 * 24:
            return f"متأخر من {round(minutes / 60)} ساعة"
        return f"متأخر من {round(minutes / (60 * 24))} يوم"
    minutes = max(1, seconds // 60)
    if minutes < 60:
        return f"فاضل {minutes} دقيقة"
    if minutes < 60 * 24:
        return f"فاضل {round(minutes / 60)} ساعة"
    return f"فاضل {round(minutes / (60 * 24))} يوم"


def fallback_message(candidate: ReminderCandidate, now: datetime) -> str:
    course = candidate.course_title or "كورسك"
    remaining = time_remaining_label(candidate.due_at, now)
    lines = [
        "تذكير من بوصلة SUMM",
        f"الكورس: {course}",
        f"المطلوب: {candidate.task_title}",
        f"الموعد: {remaining}",
    ]
    if candidate.direct_url:
        lines.append(f"افتح المهمة: {candidate.direct_url}")
    return "\n".join(lines)


def within_whatsapp_service_window(
    last_inbound_at: datetime | None,
    now: datetime,
) -> bool:
    return bool(last_inbound_at and now - last_inbound_at < timedelta(hours=24))


def build_whatsapp_payload(
    candidate: ReminderCandidate,
    *,
    now: datetime,
    message: str,
    template_name: str,
    template_language: str = "ar_EG",
) -> dict[str, Any]:
    """Build a Meta Cloud API payload without sending it.

    Free-form text is used only inside the 24-hour customer-service window.
    Outside it, an approved utility template is required. Template body
    parameters are, in order: course, task, time remaining, direct link.
    """
    if not candidate.whatsapp_number:
        raise ValueError("WhatsApp number is required")
    if within_whatsapp_service_window(candidate.preferences.whatsapp_last_inbound_at, now):
        return {
            "messaging_product": "whatsapp",
            "recipient_type": "individual",
            "to": candidate.whatsapp_number,
            "type": "text",
            "text": {"preview_url": bool(candidate.direct_url), "body": message},
        }

    if not template_name:
        raise ValueError("Approved WhatsApp deadline template is not configured")
    parameters = [
        candidate.course_title or "الكورس",
        candidate.task_title,
        time_remaining_label(candidate.due_at, now),
        candidate.direct_url or "افتح SUMM لمراجعة المهمة",
    ]
    return {
        "messaging_product": "whatsapp",
        "recipient_type": "individual",
        "to": candidate.whatsapp_number,
        "type": "template",
        "template": {
            "name": template_name,
            "language": {"code": template_language},
            "components": [
                {
                    "type": "body",
                    "parameters": [
                        {"type": "text", "text": value} for value in parameters
                    ],
                }
            ],
        },
    }


class MetaWhatsAppReminderSender:
    """Small sender wrapper; construction alone never sends a message."""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings

    @property
    def configured(self) -> bool:
        return bool(
            self.settings.whatsapp_access_token
            and self.settings.whatsapp_phone_number_id
        )

    async def send(self, payload: dict[str, Any]) -> dict[str, Any]:
        if not self.configured:
            raise RuntimeError("WhatsApp Cloud API is not configured")
        url = (
            "https://graph.facebook.com/v21.0/"
            f"{self.settings.whatsapp_phone_number_id}/messages"
        )
        async with httpx.AsyncClient(timeout=30) as client:
            response = await client.post(
                url,
                headers={
                    "Authorization": f"Bearer {self.settings.whatsapp_access_token}",
                    "Content-Type": "application/json",
                },
                json=payload,
            )
            response.raise_for_status()
            return response.json()


def provider_message_id(response: dict[str, Any] | None) -> str | None:
    if not response:
        return None
    messages = response.get("messages")
    if isinstance(messages, list) and messages and isinstance(messages[0], dict):
        value = messages[0].get("id")
        return str(value) if value else None
    return None


async def process_reminder_candidates(
    candidates: list[ReminderCandidate],
    *,
    store: ReminderStore,
    sender: ReminderSender,
    now: datetime | None = None,
    dry_run: bool = True,
    template_name: str = "summ_deadline_reminder",
    template_language: str = "ar_EG",
    summarizer: Summarizer | None = None,
    stale_after: timedelta = timedelta(hours=24),
) -> ProcessResult:
    """Claim and send due reminders exactly once per idempotency key.

    ``dry_run=True`` is the safe default: it calculates eligibility and due
    triggers but does not claim jobs or call the sender.
    """
    current = (now or datetime.now(timezone.utc)).astimezone(timezone.utc)
    examined = len(candidates)
    eligible = due = claimed = sent = skipped = failed = 0

    for candidate in candidates:
        if eligibility_reason(candidate):
            skipped += 1
            continue
        eligible += 1
        if candidate.due_at < current - stale_after:
            skipped += 1
            continue

        for trigger in reminder_triggers(candidate):
            if trigger.scheduled_for > current:
                continue
            due += 1
            if dry_run:
                continue

            message = fallback_message(candidate, current)
            if summarizer is not None:
                try:
                    summarized = await summarizer(candidate, message)
                    if summarized and summarized.strip():
                        message = summarized.strip()
                except Exception:
                    # Gemini is an enhancement only; deterministic fallback
                    # must still deliver the deadline reminder.
                    pass

            try:
                payload = build_whatsapp_payload(
                    candidate,
                    now=current,
                    message=message,
                    template_name=template_name,
                    template_language=template_language,
                )
            except ValueError:
                skipped += 1
                continue

            job_payload = {
                "course_title": candidate.course_title,
                "task_title": candidate.task_title,
                "due_at": candidate.due_at.astimezone(timezone.utc).isoformat(),
                "direct_url": candidate.direct_url,
                "message": message,
                "whatsapp_payload_type": payload.get("type"),
            }
            job_id = store.claim_job(candidate, trigger, job_payload)
            if not job_id:
                skipped += 1
                continue
            claimed += 1
            try:
                response = await sender.send(payload)
            except Exception as exc:  # provider/network failure is retryable
                failed += 1
                store.mark_failed(job_id, f"{type(exc).__name__}: {exc}"[:1000])
                continue
            store.mark_sent(
                job_id,
                provider_message_id=provider_message_id(response),
                request_payload=payload,
                response_payload=response,
            )
            sent += 1

    return ProcessResult(
        examined=examined,
        eligible=eligible,
        due=due,
        claimed=claimed,
        sent=sent,
        skipped=skipped,
        failed=failed,
        dry_run=dry_run,
    )
