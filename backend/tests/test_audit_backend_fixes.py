"""Regression tests for the 2026-12-20 full-audit backend fixes.

Covers: assistant validator prose inventions (eligibility / provider /
coverage / Arabic + no-year dates / days_left / bare domains), updated
WhatsApp/save knowledge, AI limit reservation + global cap, opportunity
taxonomy/deadline creation gate, tool ValidationError -> 422, env bool
fail-closed, discovery snapshot fail-closed + inferred-deadline warning.
Local only: in-memory stores, no live data, nothing published.
"""

from __future__ import annotations

import asyncio
import threading
from datetime import date, timedelta

import httpx
import pytest

from app.core.config import Settings
from app.core.time import cairo_today
from app.domain.models import Opportunity, Profile, Stage
from app.main import _reserve_ai_message, _reserve_gemini_call
from app.services.assistant import (
    SUMM_KNOWLEDGE_AR,
    SUMM_KNOWLEDGE_EN,
    deterministic_intent_answer,
    validate_gemini_answer,
)
from app.services.discovery import (
    DiscoveryError,
    DiscoveryFetcher,
    DiscoverySource,
    MemoryDiscoveryStore,
    RawItem,
    build_candidate,
    run_discovery,
)
from app.services.repository import InMemoryRepository

TODAY = date(2026, 12, 18)


def _opp(id_: str, title: str, days: int, **overrides) -> Opportunity:
    values = dict(
        id=id_, title=title, provider="جهة رسمية", description="وصف",
        category="training", stage=Stage.university, grades=["year_1"],
        deadline=TODAY + timedelta(days=days),
        application_url=f"https://example.test/{id_}",
        source_url=f"https://example.test/src-{id_}",
    )
    values.update(overrides)
    return Opportunity(**values)


def _visible():
    return [
        _opp("a", "تدريب البرمجة الصيفي", 10),
        _opp("b", "مسابقة الروبوتات الوطنية", 20),
    ]


def _validate(answer: str, visible=None):
    return validate_gemini_answer(answer, visible or _visible(), today=TODAY)


# ---------------------------------------------------------- validator prose

@pytest.mark.parametrize("answer", [
    # Invented scholarship in prose: no quote, date, or link.
    "في منحة سفر ممولة بالكامل لألمانيا تقدر تقدم عليها دلوقتي.",
    # Invented provider + eligibility + coverage.
    "منحة جامعة هارفارد متاحة لطلاب الطب وتغطي مصاريف السفر والإقامة.",
    # Real title, invented eligibility.
    "تدريب البرمجة الصيفي متاح لطلاب الطب فقط.",
    # Real title, invented coverage.
    "تدريب البرمجة الصيفي بيغطي مصاريف السفر وراتب شهري.",
    # Date spellings that used to slip past.
    "تدريب البرمجة الصيفي آخر موعد 15-02-2027.",
    "تدريب البرمجة الصيفي آخر موعد 15 فبراير.",
    "تدريب البرمجة الصيفي آخر موعد خمسة عشر فبراير.",
    "تدريب البرمجة الصيفي آخر موعد February 15.",
    # Wrong days_left, numeric and spelled.
    "تدريب البرمجة الصيفي فاضل 3 أيام ويقفل.",
    "تدريب البرمجة الصيفي فاضل ثلاثة أيام ويقفل.",
    # Stale product claims.
    "هيوصلك تذكير واتساب قبل ما الفرصة تقفل.",
    "اضغط زرار الحفظ عشان تحفظ الفرصة وترجعلها بعدين.",
])
def test_validator_rejects_prose_inventions(answer):
    assert _validate(answer) is None


def test_validator_keeps_grounded_claims_and_general_advice():
    grounded = [_opp(
        "a", "منحة الطب الصيفية", 10, provider="وزارة الصحة",
        description="منحة لطلاب الطب تغطي مصاريف السفر والإقامة",
        category="scholarship",
    )]
    result = _validate(
        "منحة الطب الصيفية من وزارة الصحة متاحة لطلاب الطب "
        "وتغطي مصاريف السفر والإقامة، آخر موعد 28 ديسمبر "
        "وفاضل عشرة أيام.",
        grounded,
    )
    assert result is not None
    assert result["stripped"] == []

    for general in [
        "المنح الدراسية عادة بتطلب سيرة ذاتية قوية وخطاب دافع مكتوب كويس.",
        "دور على تدريب في مجالك وجهز سيرتك الذاتية من بدري.",
        "راجع موقع الجامعة الرسمي عشان تتأكد من شروط المنحة قبل التقديم.",
        "واتساب مش متاح في SUMM ومفيش تذكيرات واتساب.",
        "في فرص ظاهرة لك في فرصي تقدر تراجعها دلوقتي.",
    ]:
        result = _validate(general)
        assert result is not None, general
        assert result["answer"] == general


def test_validator_strips_bare_invented_domain_from_grounded_line():
    for answer in [
        "تدريب البرمجة الصيفي آخر موعد 2026-12-28 — قدم من evil.com/apply",
        "قدم على تدريب البرمجة الصيفي من apply-now.example.com",
    ]:
        result = _validate(answer)
        assert result is not None
        assert "evil.com" not in result["answer"]
        assert "example.com" not in result["answer"]
        assert "invented_link" in result["stripped"]


# ---------------------------------------------------------- knowledge

def test_knowledge_no_whatsapp_no_save_button_no_reminder_sending():
    for knowledge in (SUMM_KNOWLEDGE_AR, SUMM_KNOWLEDGE_EN):
        assert "واتساب مش متاح" in knowledge or "WhatsApp is not available" in knowledge
    profile = Profile(
        id="u1", stage=Stage.university, grade="year_1",
        education_system="national", track="engineering",
        onboarding_completed=True,
    )
    reminder = deterministic_intent_answer(
        profile=profile, visible=[], message="إزاي أعمل تذكير؟", today=TODAY,
    )
    assert "واتساب مش متاح" in reminder["answer"]
    assert "لسه ما بدأش" in reminder["answer"]
    assert "اختار إيميل أو واتساب" not in reminder["answer"]
    save = deterministic_intent_answer(
        profile=profile, visible=[], message="إزاي احفظ فرصة؟", today=TODAY,
    )
    assert "لسه مش متاح" in save["answer"]
    assert "عشان يوصلك تذكير" not in save["answer"]


# ---------------------------------------------------------- env bool

def test_env_bool_fails_closed_on_typo(monkeypatch):
    monkeypatch.setenv("DISCOVERY_RESPECT_ROBOTS", "treu")
    with pytest.raises(ValueError, match="DISCOVERY_RESPECT_ROBOTS"):
        Settings()
    monkeypatch.setenv("DISCOVERY_RESPECT_ROBOTS", "false")
    assert Settings().discovery_respect_robots is False
    monkeypatch.setenv("ALLOW_DEV_AUTH", "maybe")
    with pytest.raises(ValueError, match="ALLOW_DEV_AUTH"):
        Settings()
    monkeypatch.setenv("ALLOW_DEV_AUTH", "")
    monkeypatch.delenv("DISCOVERY_RESPECT_ROBOTS")
    settings = Settings()
    assert settings.allow_dev_auth is False
    assert settings.discovery_respect_robots is True


# ---------------------------------------------------------- AI limits

def test_ai_message_reservation_is_exact_under_parallelism():
    repository = InMemoryRepository()
    profile = Profile(id="parallel-user", onboarding_completed=True)
    settings = Settings()
    settings.ai_daily_message_limit = 5
    results: list[bool] = []

    def reserve():
        results.append(_reserve_ai_message(repository, profile, settings))

    threads = [threading.Thread(target=reserve) for _ in range(20)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    assert results.count(True) == 5
    assert repository.usage_count_today(profile.id, "ai_chat") == 5


def test_gemini_global_cap_reservation():
    repository = InMemoryRepository()
    profile = Profile(id="cap-user", onboarding_completed=True)
    settings = Settings()
    settings.ai_daily_total_limit = 3
    assert [_reserve_gemini_call(repository, profile, settings)
            for _ in range(5)] == [True, True, True, False, False]
    assert repository.usage_total_today("ai_gemini_call") == 3


def test_chat_global_cap_blocks_gemini_and_falls_back(
    client, monkeypatch
):
    import app.main as main_module
    from app.core.config import get_settings
    from app.services.gemini import GeminiResult

    settings = get_settings()
    calls: list[str] = []

    async def fake_generate(_settings, prompt):
        calls.append(prompt)
        return GeminiResult(answer="خطة مذاكرة عامة", model="gemini-test")

    monkeypatch.setattr(main_module, "generate_grounded_answer", fake_generate)
    monkeypatch.setattr(settings, "gemini_api_key", "test-key")
    monkeypatch.setattr(settings, "ai_daily_total_limit", 0)
    response = client.post(
        "/api/v1/ai/chat",
        headers={"X-Dev-User": "global-cap-student"},
        json={"message": "رشحلي خطة مذاكرة للفيزياء"},
    )
    assert response.status_code == 200
    body = response.json()
    assert calls == []
    assert body["provider"] == "deterministic-fallback"
    assert body["unavailable_reason"] == "daily_total_limit_reached"


# ---------------------------------------------------------- opportunity gate

def _opportunity_payload(**overrides):
    payload = {
        "title": "تدريب اختبار بوابة التصنيف",
        "provider": "جهة اختبار",
        "description": "وصف اختبار محلي",
        "category": "training",
        "stage": "university",
        "grades": ["year_1"],
        "education_systems": [],
        "tracks": ["engineering"],
        "governorates": [],
        "deadline": (cairo_today() + timedelta(days=30)).isoformat(),
        "application_url": "https://example.test/apply",
        "source_url": "https://example.test/source",
    }
    payload.update(overrides)
    return payload


def test_create_opportunity_taxonomy_and_deadline_gate(client, admin_headers):
    created = client.post(
        "/api/v1/opportunities", headers=admin_headers,
        json=_opportunity_payload(),
    )
    assert created.status_code == 201, created.text

    for overrides in [
        {"grades": ["secondary_1"]},          # grade of another stage
        {"grades": ["bogus_grade"]},
        {"category": "ai"},                    # not a taxonomy category
        {"tracks": ["general_science"]},      # secondary track
        {"education_systems": ["general"]},   # secondary system
        {"governorates": ["Atlantis"]},
        {"deadline": "2020-01-01"},           # past deadline
    ]:
        response = client.post(
            "/api/v1/opportunities", headers=admin_headers,
            json=_opportunity_payload(**overrides),
        )
        assert response.status_code == 422, overrides


# ---------------------------------------------------------- tool arguments

def test_tool_malformed_arguments_are_422_not_500(client, student_headers):
    cases = [
        ("draft_stage_change_request", {}),
        ("draft_stage_change_request", {"requested_stage": "nope"}),
        ("save_opportunity", {"opportunity_id": ["opp-secondary-ai"]}),
        ("save_opportunity", {}),
        ("create_reminder", {
            "opportunity_id": "opp-secondary-ai", "days_before": "3",
        }),
        ("update_application_status", {
            "opportunity_id": "opp-secondary-ai", "status": 7,
        }),
    ]
    for tool, arguments in cases:
        response = client.post(
            f"/api/v1/ai/tools/{tool}/execute",
            headers=student_headers,
            json={"arguments": arguments, "confirmed": True},
        )
        assert response.status_code == 422, (tool, arguments, response.text)


# ---------------------------------------------------------- discovery

_SOURCE = DiscoverySource(
    id="22222222-2222-2222-2222-222222222222",
    slug="audit-source",
    name_ar="مصدر اختبار",
    name_en="Audit Source",
    provider="Audit Provider",
    url="https://example.org/",
    allowed_domains=["example.org"],
    enabled=True,
    frequency_hours=12,
)

_LISTING = """
<html><head><title>Audit</title></head><body>
<a href="/news/1">Free training program for university students apply now</a>
</body></html>
"""
_DETAIL = """
<html><head><title>Training</title>
<meta name="description" content="Free training for university students.">
</head><body><h1>Free training program for university students</h1>
<p>Free training for university students. Deadline December 25, 2099.</p>
<a href="https://example.org/apply">Apply now</a></body></html>
"""


def _discovery_settings() -> Settings:
    settings = Settings()
    settings.discovery_gemini_enabled = False
    settings.gemini_api_key = ""
    return settings


def _fetcher() -> DiscoveryFetcher:
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/robots.txt":
            return httpx.Response(404, text="not found")
        if request.url.path == "/":
            return httpx.Response(200, text=_LISTING)
        if request.url.path == "/news/1":
            return httpx.Response(200, text=_DETAIL)
        return httpx.Response(404, text="nope")

    return DiscoveryFetcher(
        _discovery_settings(), transport=httpx.MockTransport(handler)
    )


class _SnapshotFailingStore(MemoryDiscoveryStore):
    def candidates_snapshot(self, limit):
        raise DiscoveryError("snapshot store unavailable")


def test_discovery_write_run_fails_closed_on_snapshot_failure():
    store = _SnapshotFailingStore(sources=[_SOURCE])
    summary = asyncio.run(run_discovery(
        settings=_discovery_settings(), store=store,
        fetcher=_fetcher(), dry_run=False,
    ))
    assert summary.status == "failed"
    assert summary.limits["snapshot_failures"] == ["dedupe"]
    # Zero writes: no run row, no candidates, no source stamps.
    assert store.runs == []
    assert store.candidates == {}
    assert store.sources[0].last_checked_at is None
    assert store.opportunity_writes == 0


def test_discovery_dry_run_previews_despite_snapshot_failure():
    store = _SnapshotFailingStore(sources=[_SOURCE])
    summary = asyncio.run(run_discovery(
        settings=_discovery_settings(), store=store,
        fetcher=_fetcher(), dry_run=True,
    ))
    assert summary.errors >= 1
    assert summary.candidates_found == 1
    assert store.candidates == {}
    assert store.runs == []


@pytest.mark.parametrize("description,expected_deadline", [
    ("تدريب مجاني لطلاب الجامعة. آخر موعد التقديم 15 فبراير.",
     date(2027, 2, 15)),
    ("تدريب مجاني لطلاب الجامعة. ينتهي التقديم خلال أسبوعين.",
     TODAY + timedelta(days=14)),
])
def test_inferred_deadline_warns_and_needs_review(
    description, expected_deadline
):
    item = RawItem(
        title="تدريب مجاني لطلاب الجامعة",
        url="https://example.org/news/9",
        description=description,
    )
    draft = build_candidate(source=_SOURCE, item=item, today=TODAY)
    assert draft.deadline == expected_deadline
    assert "deadline_inferred" in draft.warnings
    assert draft.status == "needs_review"
    assert draft.evidence["deadline_method"] in {
        "relative_window", "cued_no_year",
    }
