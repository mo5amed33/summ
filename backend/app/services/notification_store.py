"""Supabase PostgREST store for course-deadline reminder jobs.

The scheduler runs server-side with the Supabase service-role/secret key.
That key bypasses RLS, so this module only reads the minimum profile,
preference, course, and task fields needed to build owned candidates and
writes jobs/deliveries for those same user/task pairs.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any
from urllib.parse import quote

import httpx

from app.core.config import Settings
from app.services.notifications import (
    ReminderCandidate,
    ReminderPreferences,
    ReminderTrigger,
    parse_datetime,
    parse_time,
)


class NotificationStoreError(RuntimeError):
    pass


class SupabaseNotificationStore:
    def __init__(
        self,
        settings: Settings,
        *,
        transport: httpx.BaseTransport | None = None,
    ) -> None:
        if not settings.supabase_url or not settings.supabase_service_role_key:
            raise NotificationStoreError("Supabase server configuration is required")
        self.settings = settings
        self.transport = transport
        self.base_url = f"{settings.supabase_url}/rest/v1"

    def _request(
        self,
        method: str,
        table: str,
        *,
        params: dict[str, str] | None = None,
        payload: Any = None,
        prefer: str | None = None,
    ) -> Any:
        headers = {
            "apikey": self.settings.supabase_service_role_key,
            "Authorization": f"Bearer {self.settings.supabase_service_role_key}",
            "Content-Type": "application/json",
        }
        if prefer:
            headers["Prefer"] = prefer
        with httpx.Client(
            timeout=self.settings.supabase_timeout_seconds,
            transport=self.transport,
        ) as client:
            response = client.request(
                method,
                f"{self.base_url}/{quote(table, safe='')}",
                params=params,
                json=payload,
                headers=headers,
            )
        if response.status_code >= 400:
            raise NotificationStoreError(
                f"Supabase {table} request failed with HTTP {response.status_code}"
            )
        if not response.content:
            return []
        return response.json()

    @staticmethod
    def _rows(value: Any) -> list[dict[str, Any]]:
        return value if isinstance(value, list) else []

    def load_candidates(
        self,
        *,
        now: datetime | None = None,
        lookahead_days: int = 31,
        stale_hours: int = 24,
    ) -> list[ReminderCandidate]:
        current = (now or datetime.now(timezone.utc)).astimezone(timezone.utc)
        start = current - timedelta(hours=stale_hours)
        end = current + timedelta(days=lookahead_days)
        tasks = self._rows(
            self._request(
                "GET",
                "course_tasks",
                params={
                    "select": "id,user_id,course_id,title,task_url,due_at,status,priority,courses(title,course_url)",
                    "status": "in.(pending,in_progress)",
                    "due_at": f"gte.{start.isoformat()}",
                    # PostgREST allows repeated filters through and=; use a
                    # second bounded condition in the and expression.
                    "and": f"(due_at.lte.{end.isoformat()})",
                    "order": "due_at.asc",
                    "limit": "1000",
                },
            )
        )
        if not tasks:
            return []

        user_ids = sorted({str(task["user_id"]) for task in tasks})
        id_filter = f"in.({','.join(user_ids)})"
        profiles = {
            str(row["id"]): row
            for row in self._rows(
                self._request(
                    "GET",
                    "profiles",
                    params={
                        "select": "id,whatsapp_number,whatsapp_opt_in",
                        "id": id_filter,
                    },
                )
            )
        }
        preferences = {
            str(row["user_id"]): row
            for row in self._rows(
                self._request(
                    "GET",
                    "study_reminder_preferences",
                    params={
                        "select": (
                            "user_id,timezone,reminder_mode,remind_hours_before,"
                            "study_time,quiet_hours_start,quiet_hours_end,"
                            "whatsapp_enabled,whatsapp_last_inbound_at"
                        ),
                        "user_id": id_filter,
                    },
                )
            )
        }

        candidates: list[ReminderCandidate] = []
        for task in tasks:
            user_id = str(task["user_id"])
            profile = profiles.get(user_id, {})
            pref = preferences.get(user_id, {})
            course = task.get("courses") if isinstance(task.get("courses"), dict) else {}
            due_at = parse_datetime(task.get("due_at"))
            if due_at is None:
                continue
            candidates.append(
                ReminderCandidate(
                    user_id=user_id,
                    task_id=str(task["id"]),
                    task_title=str(task.get("title") or ""),
                    due_at=due_at,
                    course_title=course.get("title"),
                    task_url=task.get("task_url"),
                    course_url=course.get("course_url"),
                    status=str(task.get("status") or "pending"),
                    priority=str(task.get("priority") or "normal"),
                    whatsapp_number=profile.get("whatsapp_number"),
                    whatsapp_opt_in=bool(profile.get("whatsapp_opt_in")),
                    preferences=ReminderPreferences(
                        timezone=str(pref.get("timezone") or "Africa/Cairo"),
                        reminder_mode=str(pref.get("reminder_mode") or "both"),
                        remind_hours_before=int(pref.get("remind_hours_before") or 24),
                        study_time=parse_time(pref.get("study_time")),
                        quiet_hours_start=parse_time(pref.get("quiet_hours_start")),
                        quiet_hours_end=parse_time(pref.get("quiet_hours_end")),
                        whatsapp_enabled=bool(pref.get("whatsapp_enabled")),
                        whatsapp_last_inbound_at=parse_datetime(
                            pref.get("whatsapp_last_inbound_at")
                        ),
                    ),
                )
            )
        return candidates

    def claim_job(
        self,
        candidate: ReminderCandidate,
        trigger: ReminderTrigger,
        payload: dict[str, Any],
    ) -> str | None:
        row = {
            "user_id": candidate.user_id,
            "course_task_id": candidate.task_id,
            "channel": "whatsapp",
            "trigger_kind": trigger.kind,
            "scheduled_for": trigger.scheduled_for.astimezone(timezone.utc).isoformat(),
            "status": "processing",
            "idempotency_key": trigger.idempotency_key,
            "payload": payload,
            "attempts": 1,
            "locked_at": datetime.now(timezone.utc).isoformat(),
        }
        inserted = self._rows(
            self._request(
                "POST",
                "notification_jobs",
                params={"on_conflict": "idempotency_key"},
                payload=row,
                prefer="resolution=ignore-duplicates,return=representation",
            )
        )
        if inserted:
            return str(inserted[0]["id"])

        existing = self._rows(
            self._request(
                "GET",
                "notification_jobs",
                params={
                    "select": "id,status,attempts",
                    "idempotency_key": f"eq.{trigger.idempotency_key}",
                    "limit": "1",
                },
            )
        )
        if not existing:
            return None
        job = existing[0]
        attempts = int(job.get("attempts") or 0)
        if job.get("status") not in {"queued", "failed"} or attempts >= 3:
            return None

        # Conditional update is the claim: only one scheduler can move the
        # same queued/failed job to processing.
        claimed = self._rows(
            self._request(
                "PATCH",
                "notification_jobs",
                params={
                    "id": f"eq.{job['id']}",
                    "status": f"eq.{job['status']}",
                },
                payload={
                    "status": "processing",
                    "attempts": attempts + 1,
                    "locked_at": datetime.now(timezone.utc).isoformat(),
                    "last_error": None,
                    "payload": payload,
                },
                prefer="return=representation",
            )
        )
        return str(claimed[0]["id"]) if claimed else None

    def mark_sent(
        self,
        job_id: str,
        *,
        provider_message_id: str | None,
        request_payload: dict[str, Any],
        response_payload: dict[str, Any] | None,
    ) -> None:
        now = datetime.now(timezone.utc).isoformat()
        self._request(
            "POST",
            "notification_deliveries",
            payload={
                "notification_job_id": job_id,
                "provider": "meta_whatsapp",
                "provider_message_id": provider_message_id,
                "status": "sent",
                "request_payload": request_payload,
                "response_payload": response_payload,
                "sent_at": now,
            },
            prefer="return=minimal",
        )
        self._request(
            "PATCH",
            "notification_jobs",
            params={"id": f"eq.{job_id}"},
            payload={"status": "sent", "locked_at": None, "last_error": None},
            prefer="return=minimal",
        )

    def mark_failed(self, job_id: str, error: str) -> None:
        self._request(
            "PATCH",
            "notification_jobs",
            params={"id": f"eq.{job_id}"},
            payload={"status": "failed", "locked_at": None, "last_error": error[:1000]},
            prefer="return=minimal",
        )
