"""Scheduler entrypoint for SUMM course-deadline WhatsApp reminders.

Safe by default: without ``--send`` this only loads candidates and reports
how many reminders are due. It does not claim jobs or call Meta.

Examples:
    python -m app.jobs.send_course_reminders
    python -m app.jobs.send_course_reminders --send

Run the ``--send`` form every five minutes from Azure Container Apps Jobs
(or another scheduler) after Supabase and Meta credentials are configured.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import sys
from dataclasses import asdict

from app.core.config import get_settings
from app.services.notification_store import SupabaseNotificationStore
from app.services.notifications import (
    MetaWhatsAppReminderSender,
    process_reminder_candidates,
)


async def run(*, send: bool) -> int:
    settings = get_settings()
    settings.validate()
    store = SupabaseNotificationStore(settings)
    sender = MetaWhatsAppReminderSender(settings)

    if send and not sender.configured:
        print(
            json.dumps(
                {
                    "ok": False,
                    "error": "WhatsApp Cloud API credentials are not configured",
                    "sent": 0,
                },
                ensure_ascii=False,
            )
        )
        return 2
    if send and not settings.whatsapp_deadline_template_name:
        print(
            json.dumps(
                {
                    "ok": False,
                    "error": "WHATSAPP_DEADLINE_TEMPLATE_NAME is not configured",
                    "sent": 0,
                },
                ensure_ascii=False,
            )
        )
        return 2

    candidates = store.load_candidates()
    result = await process_reminder_candidates(
        candidates,
        store=store,
        sender=sender,
        dry_run=not send,
        template_name=settings.whatsapp_deadline_template_name,
        template_language=settings.whatsapp_deadline_template_language,
        # Gemini summarization is intentionally not wired here yet. The
        # deterministic Arabic fallback contains course, task, remaining
        # time, and direct link, and never invents a deadline.
        summarizer=None,
    )
    print(json.dumps({"ok": True, **asdict(result)}, ensure_ascii=False))
    return 0 if result.failed == 0 else 1


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--send",
        action="store_true",
        help="Actually claim due jobs and send through Meta WhatsApp Cloud API.",
    )
    args = parser.parse_args()
    return asyncio.run(run(send=args.send))


if __name__ == "__main__":
    sys.exit(main())
