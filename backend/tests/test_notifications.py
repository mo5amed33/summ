import asyncio
from datetime import datetime, time, timezone

from app.services.notifications import (
    ReminderCandidate,
    ReminderPreferences,
    adjust_for_quiet_hours,
    build_whatsapp_payload,
    fallback_message,
    process_reminder_candidates,
    reminder_triggers,
)


def candidate(**overrides):
    values = {
        "user_id": "user-1",
        "task_id": "task-1",
        "task_title": "تسليم الواجب",
        "course_title": "أساسيات البرمجة",
        "task_url": "https://example.test/task",
        "due_at": datetime(2026, 12, 20, 18, 0, tzinfo=timezone.utc),
        "whatsapp_number": "+201000000000",
        "whatsapp_opt_in": True,
        "preferences": ReminderPreferences(
            timezone="Africa/Cairo",
            reminder_mode="both",
            remind_hours_before=24,
            study_time=time(20, 0),
            quiet_hours_start=time(23, 0),
            quiet_hours_end=time(8, 0),
            whatsapp_enabled=True,
        ),
    }
    values.update(overrides)
    return ReminderCandidate(**values)


def test_triggers_are_deterministic_and_idempotent():
    first = reminder_triggers(candidate())
    second = reminder_triggers(candidate())
    assert [item.kind for item in first] == ["hours_before", "study_time"]
    assert [item.idempotency_key for item in first] == [
        item.idempotency_key for item in second
    ]
    # Due 20:00 Cairo on Dec 20; study-time reminder moves to Dec 19 20:00
    # Cairo because the same-day study time is not before the deadline.
    assert first[1].scheduled_for == datetime(2026, 12, 19, 18, 0, tzinfo=timezone.utc)


def test_quiet_hours_defer_to_morning_in_student_timezone():
    preferences = ReminderPreferences(
        timezone="Africa/Cairo",
        quiet_hours_start=time(23, 0),
        quiet_hours_end=time(8, 0),
        whatsapp_enabled=True,
    )
    # 21:30 UTC = 23:30 Cairo, so delivery moves to 08:00 Cairo next day.
    adjusted = adjust_for_quiet_hours(
        datetime(2026, 12, 19, 21, 30, tzinfo=timezone.utc), preferences
    )
    assert adjusted == datetime(2026, 12, 20, 6, 0, tzinfo=timezone.utc)


def test_payload_uses_template_outside_24_hour_window_and_text_inside():
    now = datetime(2026, 12, 19, 18, 0, tzinfo=timezone.utc)
    outside = build_whatsapp_payload(
        candidate(),
        now=now,
        message=fallback_message(candidate(), now),
        template_name="summ_deadline_reminder",
    )
    assert outside["type"] == "template"
    params = outside["template"]["components"][0]["parameters"]
    assert [item["text"] for item in params][0:2] == ["أساسيات البرمجة", "تسليم الواجب"]
    assert params[3]["text"] == "https://example.test/task"

    inside_candidate = candidate(
        preferences=ReminderPreferences(
            whatsapp_enabled=True,
            whatsapp_last_inbound_at=datetime(2026, 12, 19, 17, 0, tzinfo=timezone.utc),
        )
    )
    inside = build_whatsapp_payload(
        inside_candidate,
        now=now,
        message="رسالة مخصصة",
        template_name="summ_deadline_reminder",
    )
    assert inside["type"] == "text"
    assert inside["text"]["body"] == "رسالة مخصصة"


class FakeStore:
    def __init__(self):
        self.claimed = {}
        self.sent = []
        self.failed = []

    def claim_job(self, candidate, trigger, payload):
        if trigger.idempotency_key in self.claimed:
            return None
        job_id = f"job-{len(self.claimed) + 1}"
        self.claimed[trigger.idempotency_key] = job_id
        return job_id

    def mark_sent(self, job_id, **kwargs):
        self.sent.append((job_id, kwargs))

    def mark_failed(self, job_id, error):
        self.failed.append((job_id, error))


class FakeSender:
    def __init__(self):
        self.payloads = []

    async def send(self, payload):
        self.payloads.append(payload)
        return {"messages": [{"id": f"wamid.{len(self.payloads)}"}]}


def test_processor_dry_run_and_idempotent_send_without_gemini():
    now = datetime(2026, 12, 19, 18, 0, tzinfo=timezone.utc)
    store = FakeStore()
    sender = FakeSender()

    dry = asyncio.run(
        process_reminder_candidates(
            [candidate()], store=store, sender=sender, now=now, dry_run=True
        )
    )
    assert dry.due == 2
    assert dry.sent == 0
    assert sender.payloads == []

    sent = asyncio.run(
        process_reminder_candidates(
            [candidate()], store=store, sender=sender, now=now, dry_run=False
        )
    )
    assert sent.claimed == 2
    assert sent.sent == 2
    assert len(store.sent) == 2

    repeated = asyncio.run(
        process_reminder_candidates(
            [candidate()], store=store, sender=sender, now=now, dry_run=False
        )
    )
    assert repeated.sent == 0
    assert repeated.skipped == 2
    assert len(sender.payloads) == 2


def test_processor_requires_opt_in():
    now = datetime(2026, 12, 19, 18, 0, tzinfo=timezone.utc)
    result = asyncio.run(
        process_reminder_candidates(
            [candidate(whatsapp_opt_in=False)],
            store=FakeStore(),
            sender=FakeSender(),
            now=now,
            dry_run=False,
        )
    )
    assert result.eligible == 0
    assert result.sent == 0
    assert result.skipped == 1


def test_fallback_message_uses_summ_assistant_identity():
    now = datetime(2026, 12, 19, 18, 0, tzinfo=timezone.utc)
    message = fallback_message(candidate(), now)
    assert message.startswith("تذكير من مساعد SUMM")
    assert "بوصلة" not in message
