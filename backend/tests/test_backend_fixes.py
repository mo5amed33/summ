"""Regression tests: dedupe-before-Gemini, daily cap, constraint
extraction, narrow assistant intents, Cairo calendar, referenced
opportunities from the validated Gemini reply."""

from __future__ import annotations

import asyncio
from datetime import date, datetime, timedelta, timezone

import httpx

from app.core.config import Settings
from app.core.time import cairo_day_bounds_utc, cairo_today, days_left
from app.domain.models import Opportunity, Profile, Stage
from app.services.assistant import (
    deterministic_intent_answer,
    validate_gemini_answer,
)
from app.services.discovery import (
    CandidateDraft,
    DiscoveryFetcher,
    DiscoverySource,
    MemoryDiscoveryStore,
    RawItem,
    build_candidate,
    extract_constraints,
    run_discovery,
    utcnow,
)

SOURCE = DiscoverySource(
    id="11111111-1111-1111-1111-111111111111",
    slug="mcit-news", name_ar="وزارة الاتصالات", name_en="MCIT",
    provider="MCIT", url="https://mcit.gov.eg/",
    allowed_domains=["mcit.gov.eg"], enabled=True, frequency_hours=12,
)

LISTING = """
<html><body>
<a href="/news/5">فتح باب التقديم في مسابقة البرمجة للطلاب</a>
</body></html>
"""
DETAIL = """
<html><head><title>مسابقة البرمجة</title>
<meta name="description" content="مسابقة وطنية في البرمجة والذكاء الاصطناعي للطلاب.">
</head><body><h1>فتح باب التقديم في مسابقة البرمجة للطلاب</h1>
<p>مسابقة وطنية في البرمجة.</p></body></html>
"""


def _handler(request: httpx.Request) -> httpx.Response:
    if request.url.path == "/robots.txt":
        return httpx.Response(404, text="not found")
    if request.url.path == "/":
        return httpx.Response(200, text=LISTING)
    return httpx.Response(200, text=DETAIL)


def _settings(**overrides) -> Settings:
    settings = Settings()
    settings.discovery_gemini_enabled = True
    settings.gemini_api_key = "test-key"
    for key, value in overrides.items():
        setattr(settings, key, value)
    return settings


def _run(store, enricher, **settings_overrides):
    settings = _settings(**settings_overrides)
    return asyncio.run(run_discovery(
        settings=settings, store=store,
        fetcher=DiscoveryFetcher(
            settings, transport=httpx.MockTransport(_handler)
        ),
        dry_run=False, enricher=enricher,
    ))


def _counting_enricher(calls: list):
    async def enrich(draft):
        calls.append(draft.title)
        return draft
    return enrich


# --------------------------------------------------------------- Cairo time

def test_cairo_today_and_day_bounds():
    # 22:30 UTC in December is already tomorrow in Cairo (UTC+2).
    assert cairo_today(datetime(2026, 12, 18, 22, 30, tzinfo=timezone.utc)) \
        == date(2026, 12, 19)
    # Summer DST (UTC+3): 21:30 UTC is tomorrow in Cairo.
    assert cairo_today(datetime(2026, 7, 1, 21, 30, tzinfo=timezone.utc)) \
        == date(2026, 7, 2)
    start, end = cairo_day_bounds_utc(date(2026, 12, 19))
    assert start == datetime(2026, 12, 18, 22, 0, tzinfo=timezone.utc)
    assert end == datetime(2026, 12, 19, 22, 0, tzinfo=timezone.utc)
    assert days_left(date(2026, 12, 19), today=date(2026, 12, 19)) == 0
    assert days_left(date(2026, 12, 25), today=date(2026, 12, 19)) == 6


# ------------------------------------------------------- constraint extraction

def test_extract_constraints_free_paid_and_prize():
    free = extract_constraints("منحة تدريبية مجانية للطلاب، بدون رسوم")
    assert free["is_free"] is True and free["warnings"] == []

    paid = extract_constraints("تدريب برسوم التقديم ٥٠٠ جنيه")
    assert paid["is_free"] is False
    assert paid["price_amount"] == 500 and paid["price_currency"] == "EGP"
    assert "paid_opportunity" in paid["warnings"]

    # A prize amount is not a price; free status stays unconfirmed.
    prize = extract_constraints("جائزة قدرها 10000 جنيه للفائز")
    assert prize["price_amount"] is None and prize["is_free"] is None
    assert "free_not_confirmed" in prize["warnings"]

    assert extract_constraints("feel free to apply")["is_free"] is None
    assert extract_constraints("الدورة غير مجانية")["is_free"] is False

    conflict = extract_constraints(
        "free training program, certificate fee 100 EGP"
    )
    assert conflict["is_free"] is None
    assert conflict["price_amount"] == 100
    assert "free_and_paid_conflict" in conflict["warnings"]


def test_extract_constraints_age_and_nationality():
    found = extract_constraints(
        "السن من ١٨ إلى ٢٥ سنة، والتقديم للمصريين فقط، والبرنامج مجاني"
    )
    assert (found["age_min"], found["age_max"]) == (18, 25)
    assert found["nationalities"] == ["egyptian"]
    assert "age_restriction" in found["warnings"]
    assert "nationality_restriction" in found["warnings"]
    assert found["evidence"]["age"] and found["evidence"]["nationality"]

    both = extract_constraints(
        "لا يقل عمره عن 18 سنة ولا يزيد عمره عن 30 سنة، لجميع الجنسيات"
    )
    assert (both["age_min"], both["age_max"]) == (18, 30)
    assert both["nationalities"] == ["all"]
    assert "nationality_restriction" not in both["warnings"]

    english = extract_constraints("Aged 16-21. Egyptian nationals only.")
    assert (english["age_min"], english["age_max"]) == (16, 21)
    assert english["nationalities"] == ["egyptian"]

    # Unclassifiable nationality requirement still warns, never guesses.
    other = extract_constraints("يشترط الجنسية السعودية للتقديم")
    assert other["nationalities"] == []
    assert "nationality_restriction" in other["warnings"]


def test_candidate_free_confirmation_gate_and_evidence():
    item = RawItem(
        title="فتح باب التقديم في مسابقة البرمجة",
        url="https://mcit.gov.eg/news/5",
        description="مسابقة وطنية في البرمجة. رسوم التقديم 250 جنيه. "
                    "السن من 15 إلى 18 سنة للمصريين فقط.",
    )
    draft = build_candidate(source=SOURCE, item=item, today=date(2026, 12, 18))
    assert draft.is_free is False and draft.price_amount == 250
    assert (draft.age_min, draft.age_max) == (15, 18)
    assert draft.nationalities == ["egyptian"]
    assert draft.status == "needs_review"
    assert "free_confirmation" in draft.missing_fields
    row = draft.to_row(run_id=None, now=utcnow())
    # No schema columns yet: constraints ride in evidence jsonb, and the
    # row itself carries no unknown columns for PostgREST.
    assert row["evidence"]["constraints"]["price_amount"] == 250
    assert "price_amount" not in row and "is_free" not in row
    assert draft.preview()["is_free"] is False


# ------------------------------------------- dedupe before Gemini + daily cap

def test_gemini_not_called_for_duplicate_candidate():
    store = MemoryDiscoveryStore(sources=[SOURCE])
    existing = CandidateDraft(
        title="فتح باب التقديم في مسابقة البرمجة للطلاب", provider="MCIT",
        source_url="https://mcit.gov.eg/news/5", fingerprint="fp-existing",
        status="needs_review",
    )
    store.insert_candidate(existing.to_row(run_id=None, now=utcnow()))
    calls: list = []
    summary = _run(store, _counting_enricher(calls))
    assert calls == []  # dedupe ran before enrichment
    assert summary.gemini_used == 0
    assert summary.gemini_skipped_duplicate == 1
    assert summary.candidates[0]["evidence"]["gemini_skipped_reason"] \
        == "duplicate"
    # Same URL merges into the known candidate; no duplicate row.
    assert len(store.candidates) == 1
    assert summary.candidates_updated == 1


def test_gemini_not_called_for_tombstone():
    store = MemoryDiscoveryStore(sources=[SOURCE])
    store.add_tombstone({
        "fingerprint": "fp-dead",
        "source_url": "https://mcit.gov.eg/news/5",
        "application_url": None,
        "title": "فتح باب التقديم في مسابقة البرمجة للطلاب",
        "provider": "MCIT", "reason": "rejected",
    })
    calls: list = []
    summary = _run(store, _counting_enricher(calls))
    assert calls == []
    assert summary.gemini_skipped_duplicate == 1
    assert summary.preserved == 1
    assert store.candidates == {}


def test_gemini_daily_cap_blocks_and_records_usage():
    store = MemoryDiscoveryStore(sources=[SOURCE])
    calls: list = []
    summary = _run(
        store, _counting_enricher(calls), discovery_gemini_daily_limit=1
    )
    assert len(calls) == 1 and summary.gemini_used == 1
    assert len(store.gemini_usage) == 1  # persisted for later runs
    assert summary.limits["gemini_daily_limit"] == 1

    # A second, different candidate the same Cairo day hits the cap.
    store2 = MemoryDiscoveryStore(sources=[SOURCE])
    store2.gemini_usage = list(store.gemini_usage)
    calls2: list = []
    summary2 = _run(
        store2, _counting_enricher(calls2), discovery_gemini_daily_limit=1
    )
    assert calls2 == []
    assert summary2.gemini_skipped_daily_cap == 1
    assert summary2.candidates_created == 1  # deterministic fallback kept

    # Yesterday's usage does not count against today.
    store3 = MemoryDiscoveryStore(sources=[SOURCE])
    store3.record_gemini_usage(now=utcnow() - timedelta(days=2))
    calls3: list = []
    _run(store3, _counting_enricher(calls3), discovery_gemini_daily_limit=1)
    assert len(calls3) == 1


def test_gemini_daily_limit_config_env(monkeypatch):
    monkeypatch.setenv("DISCOVERY_GEMINI_DAILY_LIMIT", "7")
    assert Settings().discovery_gemini_daily_limit == 7
    monkeypatch.setenv("DISCOVERY_GEMINI_DAILY_LIMIT", "-1")
    assert any(
        "DISCOVERY_GEMINI_DAILY_LIMIT" in error
        for error in Settings().configuration_errors()
    )
    monkeypatch.delenv("DISCOVERY_GEMINI_DAILY_LIMIT")
    assert Settings().discovery_gemini_daily_limit == 50


# ------------------------------------------------------ narrow assistant intents

def _profile() -> Profile:
    return Profile(
        id="u1", stage=Stage.university, grade="year_1",
        education_system="national", track="engineering",
        interests=["programming"], onboarding_completed=True,
    )


def _ask(message: str, visible=None, courses=None):
    return deterministic_intent_answer(
        profile=_profile(), visible=visible or [], message=message,
        courses=courses, today=date(2026, 12, 18),
    )


def test_intents_no_longer_hijack_topical_questions():
    # Specific deadline question -> model, not the closing-soon list.
    assert _ask("إيه آخر موعد للتقديم في تدريب البرمجة؟") is None
    assert _ask("what is the deadline for the programming training?") is None
    # Faculty mention is topical, not an other-stage ask.
    assert _ask("إيه فرص التدريب في كلية الهندسة؟") is None
    # Generic save/reminder/interests/courses asks go to the model.
    assert _ask("إزاي احفظ كلمة السر؟") is None
    assert _ask("فكرني بكرة الساعة 8") is None
    assert _ask("إيه اهتمامات مجال الذكاء الاصطناعي؟") is None
    assert _ask("رشحلي كورسات برمجة للمبتدئين") is None
    assert _ask("recommend programming courses for me") is None


def test_intents_still_answer_their_real_questions():
    assert _ask("إيه الفرص اللي قربت تقفل؟") is not None
    assert _ask("إيه فرص الثانوي؟") is not None
    assert "لسه مش متاح" in _ask("إزاي احفظ فرصة؟")["answer"]
    assert "التذكيرات" in _ask("إزاي أعمل تذكير؟")["answer"]
    assert "programming" in _ask("إيه اهتماماتي؟")["answer"]
    assert "Python" in _ask(
        "إيه كورساتي؟", courses=[{"title": "Python"}]
    )["answer"]


def test_validate_referenced_from_quoted_partial_title():
    visible = [Opportunity(
        id="a", title="تدريب البرمجة الصيفي للطلاب", provider="جهة رسمية",
        description="وصف", category="training", stage=Stage.university,
        grades=["year_1"], deadline=date(2026, 12, 28),
        application_url="https://example.test/a",
        source_url="https://example.test/src-a",
    )]
    result = validate_gemini_answer(
        "أنصحك بـ«تدريب البرمجة الصيفي» لأنه مناسب لاهتماماتك في البرمجة.",
        visible, today=date(2026, 12, 18),
    )
    assert result is not None
    assert [item.id for item in result["referenced"]] == ["a"]


def test_chat_referenced_opportunities_from_validated_reply(
    client, student_headers, monkeypatch
):
    import app.main as main_module
    from app.services.gemini import GeminiResult

    visible = client.get(
        "/api/v1/opportunities", headers=student_headers
    ).json()
    assert visible
    item = visible[0]

    async def fake_generate(settings, prompt):
        return GeminiResult(
            answer=(
                f"أنصحك بده:\n- {item['title']} — آخر موعد "
                f"{item['deadline']} — {item['application_url']}"
            ),
            model="gemini-test",
        )

    monkeypatch.setattr(main_module, "generate_grounded_answer", fake_generate)
    response = client.post(
        "/api/v1/ai/chat", headers=student_headers,
        json={"message": "رشحلي حاجة مناسبة ليا في البرمجة"},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["provider"] == "gemini"
    assert body["referenced_opportunity_ids"] == [item["id"]]
    assert body["referenced_opportunities"][0]["id"] == item["id"]
    assert body["referenced_opportunities"][0]["deadline"] == item["deadline"]


def test_gemini_merge_cannot_invent_governorate_or_constraints():
    from app.services.discovery import merge_gemini_payload

    item = RawItem(
        title="فتح باب التقديم في مسابقة البرمجة المجانية",
        url="https://mcit.gov.eg/news/5",
        description="مسابقة وطنية مجانية في البرمجة للطلاب.",
    )
    draft = build_candidate(source=SOURCE, item=item, today=date(2026, 12, 18))
    assert draft.is_free is True and draft.governorates == []
    merged = merge_gemini_payload(draft, {
        "governorates": ["القاهرة"],
        "is_free": False, "price_amount": 999,
        "age_min": 30, "nationalities": ["egyptian"],
    })
    assert merged.governorates == []
    assert merged.is_free is True and merged.price_amount is None
    assert merged.age_min is None and merged.nationalities == []
