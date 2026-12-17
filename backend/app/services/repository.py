from datetime import date, timedelta
from threading import RLock
from typing import Any
from uuid import uuid4

from app.domain.models import Opportunity, Profile, Role, Stage, now


class InMemoryRepository:
    """
    Local-development repository.

    Production persistence is defined by the Supabase migrations. Keeping this
    adapter in memory makes the API runnable and testable before external
    accounts exist, without pretending that local data is durable.
    """

    def __init__(self) -> None:
        self.lock = RLock()
        self.profiles: dict[str, Profile] = {
            "dev-student": Profile(
                id="dev-student",
                email="student@example.test",
                first_name="طالب",
                last_name="تجريبي",
                stage=Stage.secondary,
                grade="grade_1",
                education_system="general",
                governorate="القاهرة",
                goal="training",
                interests=["programming", "ai"],
            ),
            "dev-admin": Profile(
                id="dev-admin",
                email="admin@example.test",
                first_name="مدير",
                last_name="SUMM",
                role=Role.admin,
                organization_id="org_summ",
            ),
        }
        deadline = date.today() + timedelta(days=14)
        self.opportunities: dict[str, Opportunity] = {
            "opp-secondary-ai": Opportunity(
                id="opp-secondary-ai",
                title="تدريب أساسيات الذكاء الاصطناعي",
                provider="جهة تجريبية للتشغيل المحلي",
                description="مثال محلي لاختبار العزل والمطابقة، وليس فرصة حقيقية منشورة.",
                category="ai",
                stage=Stage.secondary,
                grades=["grade_1"],
                education_systems=["general"],
                governorates=["القاهرة"],
                deadline=deadline,
                application_url="https://example.test/apply",
                source_url="https://example.test/source",
                verified=False,
            ),
            "opp-university-hidden": Opportunity(
                id="opp-university-hidden",
                title="فرصة جامعية يجب ألا تظهر لطالب الثانوي",
                provider="جهة تجريبية",
                description="سجل اختبار للعزل.",
                category="training",
                stage=Stage.university,
                grades=["year_1"],
                deadline=deadline,
                application_url="https://example.test/apply",
                source_url="https://example.test/source",
            ),
        }
        self.conversations: dict[str, dict[str, Any]] = {}
        self.messages: list[dict[str, Any]] = []
        self.saved: set[tuple[str, str]] = set()
        self.reminders: list[dict[str, Any]] = []
        self.applications: dict[tuple[str, str], str] = {}
        self.stage_change_requests: list[dict[str, Any]] = []
        self.audit_logs: list[dict[str, Any]] = []
        self.usage_records: list[dict[str, Any]] = []
        self.webhook_events: set[str] = set()

    def profile_for(self, user_id: str, email: str | None = None) -> Profile:
        with self.lock:
            if user_id not in self.profiles:
                self.profiles[user_id] = Profile(id=user_id, email=email)
            return self.profiles[user_id]

    def visible_opportunities(self, profile: Profile) -> list[Opportunity]:
        if profile.role == Role.admin:
            return list(self.opportunities.values())
        result: list[Opportunity] = []
        for item in self.opportunities.values():
            if item.status != "published":
                continue
            if item.stage != profile.stage:
                continue
            if profile.grade not in item.grades:
                continue
            if item.education_systems and profile.education_system not in item.education_systems:
                continue
            if item.tracks and profile.track not in item.tracks:
                continue
            result.append(item)
        return sorted(result, key=lambda item: item.deadline)

    def audit(self, actor_id: str, action: str, resource: str, metadata: dict[str, Any] | None = None) -> None:
        # Never put secrets, tokens, or full message bodies in audit metadata.
        self.audit_logs.append(
            {
                "id": str(uuid4()),
                "actor_id": actor_id,
                "action": action,
                "resource": resource,
                "metadata": metadata or {},
                "created_at": now().isoformat(),
            }
        )

    def usage(self, user_id: str, kind: str, quantity: int = 1) -> None:
        self.usage_records.append(
            {
                "id": str(uuid4()),
                "user_id": user_id,
                "kind": kind,
                "quantity": quantity,
                "created_at": now().isoformat(),
            }
        )


repository = InMemoryRepository()
