from __future__ import annotations

import hashlib
from datetime import datetime, timedelta, timezone
from threading import RLock
from typing import Any, Protocol
from uuid import UUID, uuid4

import httpx
from fastapi import Depends

from app.core.config import Settings, get_settings
from app.core.time import cairo_day_bounds_utc, cairo_today
from app.domain.models import Opportunity, Profile, Role, Stage, now


class RepositoryError(RuntimeError):
    """Raised when durable storage cannot complete an operation safely."""


class Repository(Protocol):
    backend_name: str

    def ping(self) -> bool: ...
    def profile_for(self, user_id: str, email: str | None = None) -> Profile: ...
    def update_profile(self, profile: Profile, changes: dict[str, Any]) -> Profile: ...
    def visible_opportunities(self, profile: Profile) -> list[Opportunity]: ...
    def user_courses(self, profile: Profile) -> list[dict[str, Any]]: ...
    def can_create_opportunity(self, profile: Profile) -> bool: ...
    def create_opportunity(self, item: Opportunity) -> Opportunity: ...
    def has_pending_stage_change(self, user_id: str) -> bool: ...
    def create_stage_change_request(self, profile: Profile, payload: Any) -> dict[str, Any]: ...
    def create_conversation(self, profile: Profile, channel: str, subject: str | None) -> dict[str, Any]: ...
    def list_conversations(self, profile: Profile) -> list[dict[str, Any]]: ...
    def get_conversation(self, conversation_id: str) -> dict[str, Any] | None: ...
    def update_conversation_status(self, conversation_id: str, status: str) -> dict[str, Any]: ...
    def create_message(self, conversation: dict[str, Any], profile: Profile, body: str) -> dict[str, Any]: ...
    def save_opportunity(self, user_id: str, opportunity_id: str) -> None: ...
    def create_reminder(self, profile: Profile, opportunity: Opportunity, days_before: int) -> dict[str, Any]: ...
    def update_application_status(self, user_id: str, opportunity_id: str, status: str) -> None: ...
    def record_ai_session(self, profile: Profile, conversation_id: str | None, model: str | None) -> None: ...
    def audit(self, actor_id: str, action: str, resource: str, metadata: dict[str, Any] | None = None, organization_id: str | None = None) -> None: ...
    def usage(self, user_id: str, kind: str, quantity: int = 1, organization_id: str | None = None, metadata: dict[str, Any] | None = None) -> None: ...
    def usage_count_today(self, user_id: str, kind_prefix: str) -> int: ...
    def usage_total_today(self, kind_prefix: str) -> int: ...
    def list_audit_logs(self, limit: int = 200) -> list[dict[str, Any]]: ...
    def list_usage_records(self, limit: int = 200) -> list[dict[str, Any]]: ...
    def record_webhook_event(self, provider: str, event_id: str, payload_hash: str) -> bool: ...


def _is_uuid(value: str | None) -> bool:
    if not value:
        return False
    try:
        UUID(str(value))
        return True
    except (ValueError, TypeError):
        return False


def _profile_from_row(row: dict[str, Any], organization_id: str | None = None) -> Profile:
    return Profile(
        id=str(row["id"]),
        email=row.get("email"),
        first_name=row.get("first_name") or "",
        last_name=row.get("last_name") or "",
        role=Role(row.get("role") or "student"),
        organization_id=organization_id,
        stage=Stage(row["stage"]) if row.get("stage") else None,
        grade=row.get("grade"),
        education_system=row.get("education_system"),
        track=row.get("track"),
        governorate=row.get("governorate"),
        city=row.get("city"),
        birth_year=row.get("birth_year"),
        goal=row.get("goal"),
        avatar_url=row.get("avatar_url"),
        bio=row.get("bio"),
        interests=list(row.get("interests") or []),
        whatsapp_number=row.get("whatsapp_number"),
        whatsapp_opt_in=bool(row.get("whatsapp_opt_in")),
        notification_channel=row.get("notification_channel") or "web",
        # 0 is valid (remind on the deadline day); `or 1` rewrote it.
        reminder_days_before=(
            int(row["reminder_days_before"])
            if row.get("reminder_days_before") is not None else 1
        ),
        onboarding_completed=bool(row.get("onboarding_completed")),
    )


def _opportunity_from_row(row: dict[str, Any]) -> Opportunity:
    return Opportunity(
        id=str(row["id"]),
        organization_id=str(row["organization_id"]) if row.get("organization_id") else None,
        title=row["title"],
        provider=row["provider"],
        description=row["description"],
        category=row["category"],
        stage=Stage(row["stage"]),
        grades=list(row.get("grades") or []),
        education_systems=list(row.get("education_systems") or []),
        tracks=list(row.get("tracks") or []),
        governorates=list(row.get("governorates") or []),
        deadline=row["deadline"],
        application_url=row["application_url"],
        source_url=row["source_url"],
        verified=bool(row.get("verified")),
        verification_confidence=row.get("verification_confidence"),
        last_verified_at=row.get("last_verified_at"),
        status=row.get("status") or "draft",
        created_by=str(row["created_by"]) if row.get("created_by") else None,
        created_at=row.get("created_at") or now(),
    )


def _normalize_place(value: str | None) -> str:
    """Loose Arabic place-name comparison (ة/ه, إ/ا, ى/ي, spacing)."""
    text = (value or "").strip()
    text = (
        text.replace("إ", "ا").replace("أ", "ا").replace("آ", "ا")
        .replace("ى", "ي").replace("ة", "ه")
    )
    return " ".join(text.split()).casefold()


def opportunity_matches_student(item: Opportunity, profile: Profile) -> bool:
    """Defense-in-depth segment check, also used by the memory adapter.

    Exact stage+grade, plus system/track/governorate whenever the
    opportunity restricts them (empty list = unrestricted on that
    dimension). A governorate-restricted opportunity is hidden from a
    student whose profile governorate is unset or different.
    """
    return bool(
        # Student-facing visibility is segment-based even for an admin who
        # also has a student profile; admin management uses separate routes.
        profile.role in {Role.student, Role.admin}
        and profile.onboarding_completed
        and item.status == "published"
        and item.deadline >= cairo_today()
        and item.stage == profile.stage
        and profile.grade in item.grades
        and (not item.education_systems or profile.education_system in item.education_systems)
        and (not item.tracks or profile.track in item.tracks)
        and (
            not item.governorates
            or _normalize_place(profile.governorate)
            in {_normalize_place(name) for name in item.governorates}
        )
    )


class InMemoryRepository:
    """Explicit local/test adapter only. It is never a production fallback."""

    backend_name = "memory"

    def __init__(self) -> None:
        self.lock = RLock()
        self.profiles: dict[str, Profile] = {
            "dev-student": Profile(
                id="dev-student", email="student@example.test", first_name="طالب", last_name="تجريبي",
                stage=Stage.secondary, grade="grade_1", education_system="general",
                governorate="القاهرة", goal="training", interests=["programming", "ai"],
                onboarding_completed=True,
            ),
            "dev-admin": Profile(
                id="dev-admin", email="admin@example.test", first_name="مدير", last_name="SUMM",
                role=Role.admin, onboarding_completed=True,
            ),
        }
        deadline = cairo_today() + timedelta(days=14)
        self.opportunities: dict[str, Opportunity] = {
            "opp-secondary-ai": Opportunity(
                id="opp-secondary-ai", title="تدريب أساسيات الذكاء الاصطناعي",
                provider="جهة تجريبية للتشغيل المحلي",
                description="مثال محلي لاختبار العزل والمطابقة، وليس فرصة حقيقية منشورة.",
                category="ai", stage=Stage.secondary, grades=["grade_1"],
                education_systems=["general"], governorates=["القاهرة"], deadline=deadline,
                application_url="https://example.test/apply", source_url="https://example.test/source",
            ),
            "opp-university-hidden": Opportunity(
                id="opp-university-hidden", title="فرصة جامعية يجب ألا تظهر لطالب الثانوي",
                provider="جهة تجريبية", description="سجل اختبار للعزل.", category="training",
                stage=Stage.university, grades=["year_1"], deadline=deadline,
                application_url="https://example.test/apply", source_url="https://example.test/source",
            ),
        }
        self.courses: dict[str, list[dict[str, Any]]] = {}
        self.conversations: dict[str, dict[str, Any]] = {}
        self.messages: list[dict[str, Any]] = []
        self.saved: set[tuple[str, str]] = set()
        self.reminders: list[dict[str, Any]] = []
        self.applications: dict[tuple[str, str], str] = {}
        self.stage_change_requests: list[dict[str, Any]] = []
        self.ai_sessions: list[dict[str, Any]] = []
        self.audit_logs: list[dict[str, Any]] = []
        self.usage_records: list[dict[str, Any]] = []
        self.webhook_events: set[tuple[str, str]] = set()

    def ping(self) -> bool:
        return True

    def profile_for(self, user_id: str, email: str | None = None) -> Profile:
        with self.lock:
            if user_id not in self.profiles:
                # Memory mode is local/test only, so unknown dev users get a
                # deterministic completed segment for API contract tests.
                self.profiles[user_id] = Profile(
                    id=user_id, email=email, stage=Stage.secondary, grade="grade_1",
                    education_system="general", onboarding_completed=True,
                )
            return self.profiles[user_id]

    def update_profile(self, profile: Profile, changes: dict[str, Any]) -> Profile:
        # Same allowlist as the Supabase adapter: without it, any
        # caller passing role/stage/onboarding_completed in `changes`
        # would mutate locked/privileged fields in memory mode.
        allowed = {
            "first_name", "last_name", "governorate", "city", "goal",
            "interests", "avatar_url", "bio", "whatsapp_number",
            "whatsapp_opt_in", "notification_channel",
            "reminder_days_before",
        }
        with self.lock:
            stored = self.profile_for(profile.id, profile.email)
            for key, value in changes.items():
                if key in allowed:
                    setattr(stored, key, value)
            return stored

    def visible_opportunities(self, profile: Profile) -> list[Opportunity]:
        if profile.role in {Role.provider, Role.support} and profile.organization_id:
            return sorted(
                [item for item in self.opportunities.values() if item.organization_id == profile.organization_id],
                key=lambda item: item.deadline,
            )
        return sorted(
            [item for item in self.opportunities.values() if opportunity_matches_student(item, profile)],
            key=lambda item: item.deadline,
        )

    def user_courses(self, profile: Profile) -> list[dict[str, Any]]:
        return list(self.courses.get(profile.id, []))

    def can_create_opportunity(self, profile: Profile) -> bool:
        return profile.role == Role.admin or (profile.role == Role.provider and bool(profile.organization_id))

    def create_opportunity(self, item: Opportunity) -> Opportunity:
        with self.lock:
            self.opportunities[item.id] = item
            return item

    def has_pending_stage_change(self, user_id: str) -> bool:
        return any(item["user_id"] == user_id and item["status"] == "pending" for item in self.stage_change_requests)

    def create_stage_change_request(self, profile: Profile, payload: Any) -> dict[str, Any]:
        item = {
            "id": str(uuid4()), "user_id": profile.id,
            "current": {
                "stage": profile.stage.value if profile.stage else None,
                "grade": profile.grade,
                "education_system": profile.education_system,
                "track": profile.track,
            },
            "requested": payload.model_dump(mode="json"),
            "status": "pending", "created_at": now().isoformat(),
        }
        self.stage_change_requests.append(item)
        return item

    def create_conversation(self, profile: Profile, channel: str, subject: str | None) -> dict[str, Any]:
        item = {
            "id": str(uuid4()), "user_id": profile.id, "organization_id": profile.organization_id,
            "channel": channel, "subject": subject, "status": "open", "assigned_to": None,
            "created_at": now().isoformat(), "updated_at": now().isoformat(),
        }
        self.conversations[item["id"]] = item
        return item

    def list_conversations(self, profile: Profile) -> list[dict[str, Any]]:
        # Mirror the Supabase adapter: support sees only its own
        # organization's (or assigned) conversations, never everyone's.
        if profile.role == Role.admin:
            return list(self.conversations.values())
        if profile.role == Role.support:
            if profile.organization_id:
                return [
                    item for item in self.conversations.values()
                    if item.get("organization_id") == profile.organization_id
                ]
            return [
                item for item in self.conversations.values()
                if item.get("assigned_to") == profile.id
            ]
        return [item for item in self.conversations.values() if item["user_id"] == profile.id]

    def get_conversation(self, conversation_id: str) -> dict[str, Any] | None:
        return self.conversations.get(conversation_id)

    def update_conversation_status(self, conversation_id: str, status: str) -> dict[str, Any]:
        item = self.conversations[conversation_id]
        item["status"] = status
        item["updated_at"] = now().isoformat()
        return item

    def create_message(self, conversation: dict[str, Any], profile: Profile, body: str) -> dict[str, Any]:
        item = {
            "id": str(uuid4()), "conversation_id": conversation["id"], "sender_id": profile.id,
            "direction": "outbound" if profile.role in {Role.admin, Role.support} else "inbound",
            "channel": conversation["channel"], "body": body, "status": "stored",
            "created_at": now().isoformat(),
        }
        self.messages.append(item)
        return item

    def save_opportunity(self, user_id: str, opportunity_id: str) -> None:
        self.saved.add((user_id, opportunity_id))

    def create_reminder(self, profile: Profile, opportunity: Opportunity, days_before: int) -> dict[str, Any]:
        remind_at = cairo_day_bounds_utc(opportunity.deadline)[0] - timedelta(days=days_before)
        item = {
            "id": str(uuid4()), "user_id": profile.id, "opportunity_id": opportunity.id,
            "remind_at": remind_at.isoformat(), "channel": profile.notification_channel,
            "status": "scheduled",
        }
        self.reminders.append(item)
        return item

    def update_application_status(self, user_id: str, opportunity_id: str, status: str) -> None:
        self.applications[(user_id, opportunity_id)] = status

    def record_ai_session(self, profile: Profile, conversation_id: str | None, model: str | None) -> None:
        self.ai_sessions.append({
            "id": str(uuid4()), "user_id": profile.id, "conversation_id": conversation_id,
            "model": model, "created_at": now().isoformat(),
        })

    def audit(self, actor_id: str, action: str, resource: str, metadata: dict[str, Any] | None = None, organization_id: str | None = None) -> None:
        self.audit_logs.append({
            "id": str(uuid4()), "organization_id": organization_id, "actor_id": actor_id,
            "action": action, "resource": resource, "metadata": metadata or {},
            "created_at": now().isoformat(),
        })

    def usage(self, user_id: str, kind: str, quantity: int = 1, organization_id: str | None = None, metadata: dict[str, Any] | None = None) -> None:
        self.usage_records.append({
            "id": str(uuid4()), "organization_id": organization_id, "user_id": user_id,
            "kind": kind, "quantity": quantity, "unit": "count", "metadata": metadata or {},
            "created_at": now().isoformat(),
        })

    def usage_count_today(self, user_id: str, kind_prefix: str) -> int:
        start, end = cairo_day_bounds_utc()
        total = 0
        for record in self.usage_records:
            if record["user_id"] != user_id or not str(
                record["kind"]
            ).startswith(kind_prefix):
                continue
            try:
                created = datetime.fromisoformat(
                    str(record["created_at"]).replace("Z", "+00:00")
                )
            except ValueError:
                continue
            if created.tzinfo is None:
                created = created.replace(tzinfo=timezone.utc)
            if start <= created < end:
                total += int(record["quantity"])
        return total

    def usage_total_today(self, kind_prefix: str) -> int:
        start, end = cairo_day_bounds_utc()
        total = 0
        for record in self.usage_records:
            if not str(record["kind"]).startswith(kind_prefix):
                continue
            try:
                created = datetime.fromisoformat(
                    str(record["created_at"]).replace("Z", "+00:00")
                )
            except ValueError:
                continue
            if created.tzinfo is None:
                created = created.replace(tzinfo=timezone.utc)
            if start <= created < end:
                total += int(record["quantity"])
        return total

    def list_audit_logs(self, limit: int = 200) -> list[dict[str, Any]]:
        return self.audit_logs[-limit:]

    def list_usage_records(self, limit: int = 200) -> list[dict[str, Any]]:
        return self.usage_records[-limit:]

    def record_webhook_event(self, provider: str, event_id: str, payload_hash: str) -> bool:
        key = (provider, event_id)
        if key in self.webhook_events:
            return False
        self.webhook_events.add(key)
        return True


class SupabaseRepository:
    """
    Durable adapter over Supabase PostgREST/PostgreSQL.

    The service/secret key bypasses RLS, so every caller-facing method here
    receives an already-authenticated Profile and applies explicit ownership,
    organization, role, and segment filters. RLS remains the second boundary
    for direct frontend Data API access. This avoids adding a PostgreSQL
    driver/connection-pool dependency for the first hosted backend while using
    the same applied schema and tables.
    """

    backend_name = "supabase"

    def __init__(self, settings: Settings, transport: httpx.BaseTransport | None = None) -> None:
        settings.validate()
        if settings.repository_backend != "supabase":
            raise RepositoryError("SupabaseRepository requires REPOSITORY_BACKEND=supabase")
        self.settings = settings
        self.base_url = f"{settings.supabase_url}/rest/v1"
        self.client = httpx.Client(
            base_url=self.base_url,
            timeout=settings.supabase_timeout_seconds,
            transport=transport,
            headers={
                "apikey": settings.supabase_service_role_key,
                "Authorization": f"Bearer {settings.supabase_service_role_key}",
                "Content-Type": "application/json",
            },
        )

    def _request(
        self,
        method: str,
        table: str,
        *,
        params: dict[str, str] | None = None,
        payload: Any = None,
        prefer: str | None = None,
    ) -> Any:
        headers = {"Prefer": prefer} if prefer else None
        try:
            response = self.client.request(method, f"/{table}", params=params, json=payload, headers=headers)
            response.raise_for_status()
        except httpx.HTTPError as exc:
            # Do not include response bodies or credentials in API errors/logs.
            raise RepositoryError(f"Supabase {method} {table} failed") from exc
        if response.status_code == 204 or not response.content:
            return None
        try:
            return response.json()
        except ValueError as exc:
            raise RepositoryError(f"Supabase {method} {table} returned invalid JSON") from exc

    @staticmethod
    def _rows(value: Any) -> list[dict[str, Any]]:
        if isinstance(value, list):
            return [row for row in value if isinstance(row, dict)]
        if isinstance(value, dict):
            return [value]
        return []

    def ping(self) -> bool:
        self._request("GET", "profiles", params={"select": "id", "limit": "1"})
        return True

    def _organization_for(self, user_id: str) -> str | None:
        rows = self._rows(self._request(
            "GET", "memberships",
            params={
                "select": "organization_id", "user_id": f"eq.{user_id}",
                # Deterministic pick for multi-org users instead of
                # whichever row PostgREST happens to return first.
                "order": "created_at.asc,organization_id.asc", "limit": "1",
            },
        ))
        return str(rows[0]["organization_id"]) if rows else None

    def profile_for(self, user_id: str, email: str | None = None) -> Profile:
        if not _is_uuid(user_id):
            raise RepositoryError("Authenticated user id is not a UUID")
        rows = self._rows(self._request(
            "GET", "profiles", params={"select": "*", "id": f"eq.{user_id}", "limit": "1"}
        ))
        if not rows:
            rows = self._rows(self._request(
                "POST", "profiles", params={"on_conflict": "id"},
                payload={"id": user_id, "email": email, "role": "student"},
                prefer="resolution=ignore-duplicates,return=representation",
            ))
        if not rows:
            rows = self._rows(self._request(
                "GET", "profiles", params={"select": "*", "id": f"eq.{user_id}", "limit": "1"}
            ))
        if not rows:
            raise RepositoryError("Profile could not be loaded or created")
        return _profile_from_row(rows[0], self._organization_for(user_id))

    def update_profile(self, profile: Profile, changes: dict[str, Any]) -> Profile:
        allowed = {
            "first_name", "last_name", "governorate", "city", "goal", "interests",
            "avatar_url", "bio",
            "whatsapp_number", "whatsapp_opt_in", "notification_channel", "reminder_days_before",
        }
        safe = {key: value for key, value in changes.items() if key in allowed}
        if not safe:
            return profile
        rows = self._rows(self._request(
            "PATCH", "profiles", params={"id": f"eq.{profile.id}"}, payload=safe,
            prefer="return=representation",
        ))
        if not rows:
            raise RepositoryError("Profile update returned no row")
        return _profile_from_row(rows[0], profile.organization_id)

    def visible_opportunities(self, profile: Profile) -> list[Opportunity]:
        params: dict[str, str] = {"select": "*", "order": "deadline.asc"}
        if profile.role in {Role.provider, Role.support}:
            if not profile.organization_id:
                return []
            params["organization_id"] = f"eq.{profile.organization_id}"
        else:
            if not profile.onboarding_completed or not profile.stage or not profile.grade or not profile.education_system:
                return []
            # PostgREST array containment + explicit empty-array alternatives
            # mirror opportunity_visible_to_me()/RLS. The Python recheck below
            # is defense in depth before anything reaches the student or AI.
            params.update({
                "status": "eq.published",
                "stage": f"eq.{profile.stage.value}",
                "grades": f"cs.{{{profile.grade}}}",
                "deadline": f"gte.{cairo_today().isoformat()}",
                "or": (
                    f"(education_systems.eq.{{}},education_systems.cs.{{{profile.education_system}}})"
                ),
            })
            # A second or= parameter cannot be represented in one dict; track
            # and governorate are therefore enforced by the exact Python
            # recheck below (opportunity_matches_student). Stage, grade,
            # system, status, and deadline are already constrained in SQL via
            # PostgREST, and no non-matching row is returned to the caller.
        rows = self._rows(self._request("GET", "opportunities", params=params))
        items = [_opportunity_from_row(row) for row in rows]
        if profile.role in {Role.student, Role.admin}:
            items = [item for item in items if opportunity_matches_student(item, profile)]
        return sorted(items, key=lambda item: item.deadline)

    def user_courses(self, profile: Profile) -> list[dict[str, Any]]:
        # Service key bypasses RLS: ownership filter is explicit here.
        return self._rows(self._request(
            "GET", "courses",
            params={
                "select": "title,provider,status,starts_on,ends_on,course_url",
                "user_id": f"eq.{profile.id}",
                "order": "updated_at.desc",
                "limit": "20",
            },
        ))

    def can_create_opportunity(self, profile: Profile) -> bool:
        if profile.role == Role.admin:
            return True
        if profile.role != Role.provider or not profile.organization_id:
            return False
        rows = self._rows(self._request(
            "GET", "memberships",
            params={
                "select": "role", "organization_id": f"eq.{profile.organization_id}",
                "user_id": f"eq.{profile.id}", "role": "in.(owner,editor)", "limit": "1",
            },
        ))
        return bool(rows)

    def create_opportunity(self, item: Opportunity) -> Opportunity:
        payload = item.model_dump(mode="json", exclude={"created_at"})
        if not _is_uuid(payload.get("id")):
            payload.pop("id", None)
        if not _is_uuid(payload.get("organization_id")):
            payload["organization_id"] = None
        if not _is_uuid(payload.get("created_by")):
            payload["created_by"] = None
        rows = self._rows(self._request(
            "POST", "opportunities", payload=payload, prefer="return=representation"
        ))
        if not rows:
            raise RepositoryError("Opportunity creation returned no row")
        return _opportunity_from_row(rows[0])

    def has_pending_stage_change(self, user_id: str) -> bool:
        rows = self._rows(self._request(
            "GET", "stage_change_requests",
            params={"select": "id", "user_id": f"eq.{user_id}", "status": "eq.pending", "limit": "1"},
        ))
        return bool(rows)

    def create_stage_change_request(self, profile: Profile, payload: Any) -> dict[str, Any]:
        row = {
            "user_id": profile.id,
            "current_stage": profile.stage.value if profile.stage else None,
            "current_grade": profile.grade,
            "current_education_system": profile.education_system,
            "current_track": profile.track,
            "requested_stage": payload.requested_stage.value,
            "requested_grade": payload.requested_grade,
            "requested_education_system": payload.requested_education_system,
            "requested_track": payload.requested_track,
            "reason": payload.reason,
            "status": "pending",
        }
        rows = self._rows(self._request(
            "POST", "stage_change_requests", payload=row, prefer="return=representation"
        ))
        if not rows:
            raise RepositoryError("Stage-change request creation returned no row")
        saved = rows[0]
        return {
            "id": str(saved["id"]), "user_id": str(saved["user_id"]),
            "current": {
                "stage": saved.get("current_stage"), "grade": saved.get("current_grade"),
                "education_system": saved.get("current_education_system"), "track": saved.get("current_track"),
            },
            "requested": {
                "requested_stage": saved.get("requested_stage"), "requested_grade": saved.get("requested_grade"),
                "requested_education_system": saved.get("requested_education_system"),
                "requested_track": saved.get("requested_track"), "reason": saved.get("reason"),
            },
            "status": saved.get("status"), "created_at": saved.get("created_at"),
        }

    def create_conversation(self, profile: Profile, channel: str, subject: str | None) -> dict[str, Any]:
        rows = self._rows(self._request(
            "POST", "conversations",
            payload={
                "user_id": profile.id,
                "organization_id": profile.organization_id if _is_uuid(profile.organization_id) else None,
                "channel": channel, "subject": subject, "status": "open",
            },
            prefer="return=representation",
        ))
        if not rows:
            raise RepositoryError("Conversation creation returned no row")
        return rows[0]

    def list_conversations(self, profile: Profile) -> list[dict[str, Any]]:
        params = {"select": "*", "order": "updated_at.desc"}
        if profile.role not in {Role.admin, Role.support}:
            params["user_id"] = f"eq.{profile.id}"
        elif profile.role == Role.support:
            if profile.organization_id:
                params["organization_id"] = f"eq.{profile.organization_id}"
            else:
                params["assigned_to"] = f"eq.{profile.id}"
        return self._rows(self._request("GET", "conversations", params=params))

    def get_conversation(self, conversation_id: str) -> dict[str, Any] | None:
        if not _is_uuid(conversation_id):
            return None
        rows = self._rows(self._request(
            "GET", "conversations", params={"select": "*", "id": f"eq.{conversation_id}", "limit": "1"}
        ))
        return rows[0] if rows else None

    def update_conversation_status(self, conversation_id: str, status: str) -> dict[str, Any]:
        rows = self._rows(self._request(
            "PATCH", "conversations", params={"id": f"eq.{conversation_id}"},
            payload={"status": status, "updated_at": now().isoformat()},
            prefer="return=representation",
        ))
        if not rows:
            raise RepositoryError("Conversation update returned no row")
        return rows[0]

    def create_message(self, conversation: dict[str, Any], profile: Profile, body: str) -> dict[str, Any]:
        rows = self._rows(self._request(
            "POST", "messages",
            payload={
                "conversation_id": conversation["id"], "sender_id": profile.id,
                "direction": "outbound" if profile.role in {Role.admin, Role.support} else "inbound",
                "channel": conversation["channel"], "body": body, "status": "stored",
            },
            prefer="return=representation",
        ))
        if not rows:
            raise RepositoryError("Message creation returned no row")
        return rows[0]

    def save_opportunity(self, user_id: str, opportunity_id: str) -> None:
        self._request(
            "POST", "saved_opportunities",
            params={"on_conflict": "user_id,opportunity_id"},
            payload={"user_id": user_id, "opportunity_id": opportunity_id},
            prefer="resolution=ignore-duplicates,return=minimal",
        )

    def create_reminder(self, profile: Profile, opportunity: Opportunity, days_before: int) -> dict[str, Any]:
        remind_at = cairo_day_bounds_utc(opportunity.deadline)[0] - timedelta(days=days_before)
        idempotency_key = hashlib.sha256(
            f"{profile.id}:{opportunity.id}:{remind_at.isoformat()}:{profile.notification_channel}".encode()
        ).hexdigest()
        rows = self._rows(self._request(
            "POST", "reminders", params={"on_conflict": "idempotency_key"},
            payload={
                "user_id": profile.id, "opportunity_id": opportunity.id,
                "remind_at": remind_at.isoformat(), "channel": profile.notification_channel,
                "status": "scheduled", "idempotency_key": idempotency_key,
            },
            prefer="resolution=ignore-duplicates,return=representation",
        ))
        if rows:
            return rows[0]
        existing = self._rows(self._request(
            "GET", "reminders", params={"select": "*", "idempotency_key": f"eq.{idempotency_key}", "limit": "1"}
        ))
        if not existing:
            raise RepositoryError("Reminder creation returned no row")
        return existing[0]

    def update_application_status(self, user_id: str, opportunity_id: str, status: str) -> None:
        self._request(
            "POST", "applications", params={"on_conflict": "user_id,opportunity_id"},
            payload={
                "user_id": user_id, "opportunity_id": opportunity_id, "status": status,
                "updated_at": now().isoformat(),
            },
            prefer="resolution=merge-duplicates,return=minimal",
        )

    def record_ai_session(self, profile: Profile, conversation_id: str | None, model: str | None) -> None:
        self._request(
            "POST", "ai_sessions",
            payload={
                "user_id": profile.id,
                "conversation_id": conversation_id if _is_uuid(conversation_id) else None,
                "model": model,
            },
            prefer="return=minimal",
        )

    def audit(self, actor_id: str, action: str, resource: str, metadata: dict[str, Any] | None = None, organization_id: str | None = None) -> None:
        safe_metadata = dict(metadata or {})
        if not _is_uuid(actor_id):
            safe_metadata.setdefault("actor_label", actor_id)
        self._request(
            "POST", "audit_logs",
            payload={
                "organization_id": organization_id if _is_uuid(organization_id) else None,
                "actor_id": actor_id if _is_uuid(actor_id) else None,
                "action": action, "resource": resource, "metadata": safe_metadata,
            },
            prefer="return=minimal",
        )

    def usage(self, user_id: str, kind: str, quantity: int = 1, organization_id: str | None = None, metadata: dict[str, Any] | None = None) -> None:
        self._request(
            "POST", "usage_records",
            payload={
                "organization_id": organization_id if _is_uuid(organization_id) else None,
                "user_id": user_id if _is_uuid(user_id) else None,
                "kind": kind, "quantity": quantity, "unit": "count", "metadata": metadata or {},
            },
            prefer="return=minimal",
        )

    def usage_count_today(self, user_id: str, kind_prefix: str) -> int:
        # Daily limits reset at Cairo midnight, not UTC midnight.
        start, end = cairo_day_bounds_utc()
        rows = self._rows(self._request(
            "GET", "usage_records",
            params=[
                ("select", "kind,quantity"),
                ("user_id", f"eq.{user_id}"),
                # Escape LIKE wildcards: the ai_tool: prefix contains
                # an underscore, which LIKE would match as any char.
                ("kind", "like." + kind_prefix.replace(
                    "\\", "\\\\").replace("%", "\\%").replace(
                    "_", "\\_") + "%"),
                ("created_at", f"gte.{start.isoformat()}"),
                ("created_at", f"lt.{end.isoformat()}"),
            ],
        ))
        return int(sum(float(row.get("quantity") or 0) for row in rows))

    def usage_total_today(self, kind_prefix: str) -> int:
        # All users, Cairo day: the assistant's global Gemini ceiling.
        start, end = cairo_day_bounds_utc()
        rows = self._rows(self._request(
            "GET", "usage_records",
            params=[
                ("select", "kind,quantity"),
                ("kind", "like." + kind_prefix.replace(
                    "\\", "\\\\").replace("%", "\\%").replace(
                    "_", "\\_") + "%"),
                ("created_at", f"gte.{start.isoformat()}"),
                ("created_at", f"lt.{end.isoformat()}"),
            ],
        ))
        return int(sum(float(row.get("quantity") or 0) for row in rows))

    def list_audit_logs(self, limit: int = 200) -> list[dict[str, Any]]:
        return self._rows(self._request(
            "GET", "audit_logs", params={"select": "*", "order": "created_at.desc", "limit": str(limit)}
        ))

    def list_usage_records(self, limit: int = 200) -> list[dict[str, Any]]:
        return self._rows(self._request(
            "GET", "usage_records", params={"select": "*", "order": "created_at.desc", "limit": str(limit)}
        ))

    def record_webhook_event(self, provider: str, event_id: str, payload_hash: str) -> bool:
        rows = self._rows(self._request(
            "POST", "webhook_events", params={"on_conflict": "provider,event_id"},
            payload={"provider": provider, "event_id": event_id, "payload_hash": payload_hash},
            prefer="resolution=ignore-duplicates,return=representation",
        ))
        return bool(rows)


_memory_repository = InMemoryRepository()
_supabase_repository: SupabaseRepository | None = None
_repository_lock = RLock()


def build_repository(settings: Settings) -> Repository:
    settings.validate()
    if settings.repository_backend == "memory":
        return _memory_repository
    return SupabaseRepository(settings)


def get_repository(settings: Settings = Depends(get_settings)) -> Repository:
    global _supabase_repository
    settings.validate()
    if settings.repository_backend == "memory":
        return _memory_repository
    with _repository_lock:
        if _supabase_repository is None:
            _supabase_repository = SupabaseRepository(settings)
        return _supabase_repository
