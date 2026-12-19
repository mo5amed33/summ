"""Phase-2 backend gap closure regressions.

P-2 tombstone historical deadline, P-5 evidence scoping, P-6 snapshot
pagination/truncation warnings, AI-1 deterministic global Gemini
prioritization, SRC-2 feed/sitemap fallback for JS shells. Adversarial
cases: annual editions, competing deadlines, footer contamination,
snapshot boundaries, Gemini budget exhaustion, cross-stage leakage.
No publishing anywhere: candidates only, admin review preserved.
"""

from __future__ import annotations

import asyncio
from datetime import date
from pathlib import Path

import httpx
import pytest

from app.core.config import Settings
from app.services import discovery as discovery_module
from app.services.discovery import (
    CandidateDraft,
    DiscoveryFetcher,
    DiscoverySource,
    MemoryDiscoveryStore,
    PreparedCandidate,
    RawItem,
    SupabaseDiscoveryStore,
    alternate_listing_urls,
    build_candidate,
    competing_deadlines,
    extract_deadline,
    find_tombstone,
    make_fingerprint,
    merge_gemini_payload,
    order_gemini_candidates,
    run_discovery,
    upsert_candidate,
    utcnow,
)

TODAY = date(2026, 12, 19)
SOURCE = DiscoverySource(
    id="11111111-1111-1111-1111-111111111111",
    slug="mcit-news", name_ar="وزارة الاتصالات", name_en="MCIT",
    provider="MCIT", url="https://mcit.gov.eg/",
    allowed_domains=["mcit.gov.eg"], enabled=True, frequency_hours=12,
)
FILLER = "نص عام عن تاريخ المؤسسة وأنشطتها المختلفة عبر السنوات. " * 40


def _settings(**overrides) -> Settings:
    settings = Settings()
    settings.discovery_gemini_enabled = True
    settings.gemini_api_key = "test-key"
    for key, value in overrides.items():
        setattr(settings, key, value)
    return settings


def _fetcher(handler, settings=None):
    return DiscoveryFetcher(
        settings or _settings(), transport=httpx.MockTransport(handler)
    )


def _supabase_store(handler):
    settings = _settings()
    settings.supabase_url = "https://example.supabase.co"
    settings.supabase_service_role_key = "service-key"
    return SupabaseDiscoveryStore(
        settings, transport=httpx.MockTransport(handler)
    )


# ------------------------------------------------------------- P-2

def test_tombstone_historical_deadline_annual_editions():
    tomb = [{
        "fingerprint": "old", "title": "منحة التميز", "provider": "MCIT",
        "source_url": "https://mcit.gov.eg/grant",
        # Rejected recently, but for the 2026 edition: the historical
        # deadline, not the rejection date, decides edition identity.
        "deadline": "2026-02-01", "created_at": "2026-12-01T00:00:00Z",
    }]
    new_edition = CandidateDraft(
        title="منحة التميز", provider="MCIT",
        source_url="https://mcit.gov.eg/grant",
        deadline=date(2027, 2, 1), fingerprint="new",
    )
    assert find_tombstone(new_edition, tomb, today=TODAY) is None
    # Same edition stays blocked.
    same = CandidateDraft(
        title="منحة التميز", provider="MCIT",
        source_url="https://mcit.gov.eg/grant",
        deadline=date(2026, 2, 1), fingerprint="same",
    )
    assert find_tombstone(same, tomb, today=date(2026, 1, 1)) is not None
    # An earlier (older) edition does not slip past either.
    older = CandidateDraft(
        title="منحة التميز", provider="MCIT",
        source_url="https://mcit.gov.eg/grant",
        deadline=date(2025, 2, 1), fingerprint="older",
    )
    assert find_tombstone(older, tomb, today=TODAY) is not None
    # No deadline evidence at all: fail safe, still blocked.
    undated = CandidateDraft(
        title="منحة التميز", provider="MCIT",
        source_url="https://mcit.gov.eg/grant", fingerprint="undated",
    )
    assert find_tombstone(undated, tomb, today=TODAY) is not None
    # Fingerprint match must not override a newer-edition deadline
    # (stored deadline admin-edited after fingerprinting).
    assert find_tombstone(
        CandidateDraft(
            title="منحة التميز", provider="MCIT",
            source_url="https://mcit.gov.eg/grant",
            deadline=date(2027, 2, 1), fingerprint="old",
        ),
        tomb, today=TODAY,
    ) is None


def test_memory_tombstone_preserves_deadline_and_upsert_editions():
    store = MemoryDiscoveryStore(sources=[SOURCE])
    draft = CandidateDraft(
        title="منحة التميز للطلاب", provider="MCIT",
        source_url="https://mcit.gov.eg/grant",
        deadline=date(2026, 2, 1), status="rejected",
    )
    draft.fingerprint = make_fingerprint(
        source_url=draft.source_url, application_url=None,
        title=draft.title, provider=draft.provider,
        deadline=draft.deadline,
    )
    store.insert_candidate(draft.to_row(run_id=None, now=utcnow()))
    store.delete_candidate_by_fingerprint(draft.fingerprint)
    assert store.tombstones[0]["deadline"] == "2026-02-01"
    # Same edition: preserved (never revived).
    assert upsert_candidate(
        store, draft, run_id=None, now=utcnow(),
        tombstones=store.tombstones,
    ) == "preserved"
    assert store.candidates == {}
    # New annual edition at the same URL: created for admin review.
    new_edition = CandidateDraft(
        title="منحة التميز للطلاب", provider="MCIT",
        source_url="https://mcit.gov.eg/grant",
        deadline=date(2027, 2, 1), status="needs_review",
        fingerprint="new-edition",
    )
    assert upsert_candidate(
        store, new_edition, run_id=None, now=utcnow(),
        tombstones=store.tombstones,
    ) == "created"
    assert len(store.candidates) == 1


def test_supabase_tombstone_deadline_select_and_legacy_fallback():
    selects: list[str] = []

    def handler(request):
        select = request.url.params.get("select", "")
        selects.append(select)
        if "deadline" in select:
            return httpx.Response(400, json={"message": "no column"})
        offset = int(request.url.params.get("offset", "0"))
        if offset:
            return httpx.Response(200, json=[])
        return httpx.Response(200, json=[{
            "fingerprint": "fp", "title": "منحة", "provider": "MCIT",
            "source_url": "https://mcit.gov.eg/grant",
            "reason": "rejected", "created_at": "2026-12-01T00:00:00Z",
        }])

    store = _supabase_store(handler)
    page = store.tombstones_snapshot(limit=10)
    assert len(page.rows) == 1 and page.truncated is False
    assert "deadline" in selects[0]  # historical deadline requested
    assert all("deadline" not in s for s in selects[1:])  # legacy retry


def test_migration_008_idempotent_and_preserves_deadline():
    sql = (
        Path(__file__).resolve().parents[2]
        / "supabase/migrations/202612190008_tombstone_historical_deadline.sql"
    ).read_text(encoding="utf-8")
    assert "add column if not exists deadline date" in sql
    assert "create index if not exists" in sql
    assert "t.deadline is null" in sql  # backfill only fills nulls
    assert "coalesce(excluded.deadline" in sql  # never erase known
    assert "row_data.deadline" in sql  # trigger records it
    pglast = pytest.importorskip("pglast")
    assert len(pglast.parse_sql(sql)) == 4


# ------------------------------------------------------------- P-5

def test_footer_contamination_scoped_out():
    body = (
        "تدريب صيفي مجاني لطلاب الفرقة الثانية بكلية الهندسة. "
        "آخر موعد للتقديم 1 مارس 2027. " + FILLER
        + "جميع الحقوق محفوظة © 2026 للوزارة. "
          "لطلاب الصف الأول الثانوي رسوم التقديم 500 جنيه "
          "وآخر موعد للتقديم 1 يونيو 2027."
    )
    draft = build_candidate(
        source=SOURCE,
        item=RawItem("فتح باب التقديم في التدريب الصيفي",
                     "https://mcit.gov.eg/news/1", body),
        today=TODAY,
    )
    assert draft.stage == "university"
    assert draft.grades == ["year_2"]
    assert draft.deadline == date(2027, 3, 1)
    assert draft.is_free is True and draft.price_amount is None

    # Footer flattened into the LEAD is dropped sentence-wise too.
    lead_footer = (
        "جميع الحقوق محفوظة © 2026 لطلاب الصف الأول الثانوي "
        "رسوم التقديم 500 جنيه. "
        "تدريب مجاني لطلاب الفرقة الثانية بكلية الهندسة. "
        "آخر موعد للتقديم 1 مارس 2027."
    )
    draft = build_candidate(
        source=SOURCE,
        item=RawItem("فتح باب التقديم في التدريب الصيفي",
                     "https://mcit.gov.eg/news/2", lead_footer),
        today=TODAY,
    )
    assert draft.stage == "university" and draft.grades == ["year_2"]
    assert draft.price_amount is None


def test_cross_stage_tail_does_not_replace_lead_segment():
    body = (
        "تدريب صيفي مجاني لطلاب الفرقة الثانية بكلية الهندسة. "
        "آخر موعد للتقديم 1 مارس 2027. " + FILLER
        + "يشترط للمنحة المجاورة أن يكون المتقدم من طلاب الصف الأول "
          "الثانوي وطلاب الصيدلة بمحافظة القاهرة فقط."
    )
    draft = build_candidate(
        source=SOURCE,
        item=RawItem("فتح باب التقديم في التدريب الصيفي",
                     "https://mcit.gov.eg/news/3", body),
        today=TODAY,
    )
    # Strict isolation: lead segment wins, neighbour track/governorate
    # do not narrow this candidate, and the conflict is flagged.
    assert draft.stage == "university"
    assert draft.grades == ["year_2"]
    assert draft.tracks == ["engineering"]
    assert draft.governorates == []
    assert "competing_stage_evidence" in draft.warnings
    assert draft.status == "needs_review"


def test_competing_deadlines_lead_anchored_and_flagged():
    body = (
        "مسابقة مجانية لطلاب الفرقة الأولى بكلية الهندسة. "
        "آخر موعد للتقديم 1 مارس 2027. " + FILLER
        + "آخر موعد للتقديم في المنحة المجاورة 1 يونيو 2027 "
          "لطلاب الجامعات."
    )
    draft = build_candidate(
        source=SOURCE,
        item=RawItem("فتح باب التقديم في مسابقة البرمجة",
                     "https://mcit.gov.eg/news/4", body),
        today=TODAY,
    )
    assert draft.deadline == date(2027, 3, 1)  # not the neighbour's
    assert "competing_deadlines" in draft.warnings
    assert draft.evidence["competing_deadlines"] == [
        "2027-03-01", "2027-06-01",
    ]
    assert draft.status == "needs_review"
    # Extension/range statements resolve, they do not compete.
    assert competing_deadlines(
        "تم تمديد آخر موعد للتقديم من 1 فبراير 2027 إلى 1 مارس 2027"
    ) == []
    assert extract_deadline(
        "التقديم من 1 يناير 2027 حتى 15 فبراير 2027", today=TODAY
    )[0] == date(2027, 2, 15)
    # Past + future without an extension cue: future kept, flagged.
    mixed = "آخر موعد للتقديم 1 فبراير 2026. آخر موعد للتقديم 1 مارس 2027"
    assert extract_deadline(mixed, today=TODAY)[0] == date(2027, 3, 1)
    assert competing_deadlines(mixed) == [date(2026, 2, 1), date(2027, 3, 1)]


def test_other_opportunities_tail_cut():
    body = (
        "تدريب مجاني لطلاب الفرقة الثانية بكلية الهندسة. "
        "آخر موعد للتقديم 1 مارس 2027. "
        "فرص أخرى: منحة لطلاب الصف الأول الثانوي رسومها 500 جنيه "
        "وآخر موعد لها 1 يونيو 2027."
    )
    draft = build_candidate(
        source=SOURCE,
        item=RawItem("فتح باب التقديم في التدريب الصيفي",
                     "https://mcit.gov.eg/news/5", body),
        today=TODAY,
    )
    assert draft.stage == "university" and draft.grades == ["year_2"]
    assert draft.deadline == date(2027, 3, 1)
    assert draft.price_amount is None


def test_gemini_merge_cross_stage_rejected():
    draft = build_candidate(
        source=SOURCE,
        item=RawItem(
            "فتح باب التقديم في التدريب الصيفي",
            "https://mcit.gov.eg/news/6",
            "تدريب مجاني لطلاب الفرقة الثانية بكلية الهندسة. "
            "آخر موعد للتقديم 1 مارس 2027.",
        ),
        today=TODAY,
    )
    merged = merge_gemini_payload(draft, {
        "stage": "secondary", "grades": ["secondary_1"],
        "tracks": ["general_science"],
    })
    assert merged.stage == "university"
    assert merged.grades == ["year_2"]
    assert "secondary_1" not in merged.grades


# ------------------------------------------------------------- P-6

def _paged_handler(total, *, server_cap=None):
    def handler(request):
        offset = int(request.url.params.get("offset", "0"))
        limit = int(request.url.params.get("limit", "1000"))
        if server_cap:
            limit = min(limit, server_cap)
        rows = [
            {"id": str(i), "fingerprint": f"fp{i}", "quantity": 1}
            for i in range(offset, min(offset + limit, total))
        ]
        return httpx.Response(200, json=rows)
    return handler


def test_snapshot_boundaries_exact_cap_and_truncation():
    store = _supabase_store(_paged_handler(total=3))
    page = store.candidates_snapshot(limit=3)
    assert len(page.rows) == 3 and page.truncated is False
    store = _supabase_store(_paged_handler(total=4))
    page = store.candidates_snapshot(limit=3)
    assert len(page.rows) == 3 and page.truncated is True
    # Server page-size cap below the request must not truncate:
    # short pages are probed past, not treated as end-of-data.
    store = _supabase_store(_paged_handler(total=5, server_cap=2))
    page = store.candidates_snapshot(limit=10)
    assert len(page.rows) == 5 and page.truncated is False


def test_snapshot_truncation_warns_in_run(monkeypatch):
    monkeypatch.setattr(
        discovery_module, "SNAPSHOT_CAPS",
        {"candidates": 5, "opportunities": 5, "tombstones": 1},
    )
    listing = ('<html><body><a href="/news/5">'
               "فتح باب التقديم في مسابقة البرمجة للطلاب</a></body></html>")
    detail = ("<html><head><title>مسابقة</title></head><body>"
              "<h1>فتح باب التقديم في مسابقة البرمجة للطلاب</h1>"
              "<p>مسابقة مجانية لطلاب الجامعات.</p></body></html>")

    def handler(request):
        if request.url.path == "/robots.txt":
            return httpx.Response(404)
        return httpx.Response(
            200, text=listing if request.url.path == "/" else detail
        )

    store = MemoryDiscoveryStore(sources=[SOURCE])
    store.tombstones = [
        {"fingerprint": "a", "title": "قديمة أ", "provider": "MCIT"},
        {"fingerprint": "b", "title": "قديمة ب", "provider": "MCIT"},
    ]
    summary = asyncio.run(run_discovery(
        settings=_settings(), store=store, fetcher=_fetcher(handler),
        dry_run=True,
    ))
    assert summary.limits["snapshot_truncated"]["tombstones"] is True
    assert any("tombstones" in w for w in summary.snapshot_warnings)
    assert any(
        e["error_code"] == "snapshot_truncated"
        for e in summary.source_errors
    )
    assert summary.status == "partial"  # never silently clean

    # Exactly at the cap: complete, no warning.
    store.tombstones = store.tombstones[:1]
    summary = asyncio.run(run_discovery(
        settings=_settings(), store=store, fetcher=_fetcher(handler),
        dry_run=True,
    ))
    assert summary.snapshot_warnings == []
    assert summary.limits["snapshot_truncated"]["tombstones"] is False


def test_gemini_usage_paginated_past_page_cap():
    store = _supabase_store(_paged_handler(total=2500))
    from datetime import datetime, timezone
    used = store.gemini_usage_between(
        datetime(2026, 12, 19, tzinfo=timezone.utc),
        datetime(2026, 12, 20, tzinfo=timezone.utc),
    )
    assert used == 2500


# ------------------------------------------------------------ AI-1

def _entry(title, *, priority, deadline=None, confidence=50,
           source_index=0, item_index=0, **flags):
    draft = CandidateDraft(
        title=title, source_url=f"https://example.edu/{title}",
        status="needs_review", deadline=deadline, confidence=confidence,
    )
    return PreparedCandidate(
        draft=draft, source_slug=f"s{source_index}",
        source_index=source_index, item_index=item_index,
        priority_score=priority, **flags,
    )


def test_gemini_order_deterministic_and_eligibility():
    entries = [
        _entry("b", priority=80, deadline=date(2027, 3, 1),
               source_index=1),
        _entry("a", priority=80, deadline=date(2027, 2, 1),
               source_index=0),
        _entry("c", priority=90, source_index=2),
        _entry("dup", priority=99, duplicate_of={"kind": "candidate"}),
        _entry("tomb", priority=99, tombstoned=True),
        _entry("same", priority=99, already_known_unchanged=True),
        _entry("low", priority=99, priority_skip="low_priority"),
    ]
    ordered = order_gemini_candidates(entries)
    assert [e.draft.title for e in ordered] == ["c", "a", "b"]
    # Input order (source completion order) does not matter.
    assert order_gemini_candidates(list(reversed(entries))) == ordered


def _two_source_handler(pages):
    def handler(request):
        if request.url.path == "/robots.txt":
            return httpx.Response(404)
        key = (request.url.host, request.url.path)
        return httpx.Response(200, text=pages[key])
    return handler


def _source(slug, host):
    return DiscoverySource(
        slug=slug, name_ar=slug, name_en=slug, provider=slug.upper(),
        url=f"https://{host}/", allowed_domains=[host], enabled=True,
        frequency_hours=24,
    )


LOW_PAGES = {
    ("a.example.edu", "/"): (
        '<html><body><a href="/low">'
        "فتح باب التقديم في مسابقة البرمجة للطلاب</a></body></html>"
    ),
    ("a.example.edu", "/low"): (
        "<html><head><title>مسابقة</title></head><body>"
        "<h1>فتح باب التقديم في مسابقة البرمجة للطلاب</h1>"
        "<p>مسابقة وطنية في البرمجة للطلاب المتميزين في مصر.</p>"
        "</body></html>"
    ),
    ("b.example.edu", "/"): (
        '<html><body><a href="/high">'
        "فتح باب التقديم في مسابقة الروبوتات لطلاب الجامعات</a>"
        "</body></html>"
    ),
    ("b.example.edu", "/high"): (
        "<html><head><title>مسابقة</title></head><body>"
        "<h1>فتح باب التقديم في مسابقة الروبوتات لطلاب الجامعات</h1>"
        "<p>مسابقة مجانية لطلاب الجامعات في الروبوتات. "
        "آخر موعد للتقديم 25 ديسمبر 2026.</p></body></html>"
    ),
}


def test_gemini_global_priority_beats_source_order():
    calls: list[str] = []

    async def enrich(draft):
        calls.append(draft.title)
        draft.grades = ["year_1"]
        draft.evidence["gemini_accepted_fields"] = ["grades"]
        return draft

    store = MemoryDiscoveryStore(sources=[
        _source("a-low", "a.example.edu"),
        _source("b-high", "b.example.edu"),
    ])
    settings = _settings(
        discovery_gemini_max_candidates=1,
        discovery_gemini_daily_limit=50,
    )
    summary = asyncio.run(run_discovery(
        settings=settings, store=store,
        fetcher=_fetcher(_two_source_handler(LOW_PAGES), settings),
        dry_run=False, trigger_type="scheduled", enricher=enrich,
    ))
    # The single budget slot goes to the higher-priority candidate
    # from the second source, not the first source to finish.
    assert len(calls) == 1 and "الروبوتات" in calls[0]
    assert summary.gemini_used == 1
    assert summary.gemini_skipped_budget == 1
    assert summary.limits["gemini_order"][0]["source"] == "b-high"
    by_source = {
        row["evidence"]["source_slug"]: row
        for row in store.candidates.values()
    }
    assert by_source["b-high"]["evidence"]["gemini_rank"] == 1
    assert by_source["a-low"]["evidence"]["gemini_rank"] == 2
    assert by_source["a-low"]["evidence"]["gemini_skipped_reason"] == \
        "run_budget_exhausted"
    assert len(store.gemini_usage) == 1  # usage recorded once


def test_gemini_daily_budget_exhaustion_never_calls():
    calls: list[str] = []

    async def enrich(draft):
        calls.append(draft.title)
        return draft

    store = MemoryDiscoveryStore(sources=[
        _source("a-low", "a.example.edu"),
    ])
    store.gemini_usage = [
        {"kind": "discovery_gemini_enrichment", "quantity": 1,
         "created_at": utcnow()}
        for _ in range(50)
    ]
    settings = _settings(
        discovery_gemini_max_candidates=10,
        discovery_gemini_daily_limit=50,
    )
    summary = asyncio.run(run_discovery(
        settings=settings, store=store,
        fetcher=_fetcher(_two_source_handler(LOW_PAGES), settings),
        dry_run=False, trigger_type="scheduled", enricher=enrich,
    ))
    assert calls == []
    assert summary.gemini_used == 0
    assert summary.gemini_skipped_daily_cap >= 1
    assert len(store.gemini_usage) == 50  # nothing new recorded


def test_gemini_cache_reuse_across_sources_global():
    pages = {
        ("a.example.edu", "/"): (
            '<html><body><a href="/x">'
            "فتح باب التقديم في مسابقة البرمجة للطلاب</a></body></html>"
        ),
        ("b.example.edu", "/"): (
            '<html><body><a href="/y">'
            "فتح باب التقديم في مسابقة البرمجة للطلاب</a></body></html>"
        ),
    }
    detail = (
        "<html><head><title>مسابقة</title></head><body>"
        "<h1>فتح باب التقديم في مسابقة البرمجة للطلاب</h1>"
        "<p>مسابقة وطنية في البرمجة للطلاب المتميزين في مصر.</p>"
        "</body></html>"
    )
    pages[("a.example.edu", "/x")] = detail
    pages[("b.example.edu", "/y")] = detail
    calls: list[str] = []

    async def enrich(draft):
        calls.append(draft.source_url)
        draft.stage = "university"
        draft.grades = ["year_1"]
        draft.evidence["gemini_accepted_fields"] = ["stage", "grades"]
        return draft

    store = MemoryDiscoveryStore(sources=[
        _source("a-low", "a.example.edu"),
        _source("b-high", "b.example.edu"),
    ])
    settings = _settings(
        discovery_gemini_max_candidates=10,
        discovery_gemini_daily_limit=50,
    )
    summary = asyncio.run(run_discovery(
        settings=settings, store=store,
        fetcher=_fetcher(_two_source_handler(pages), settings),
        dry_run=False, trigger_type="scheduled", enricher=enrich,
    ))
    # Identical content syndicated across sources: one paid call,
    # the second candidate reuses the cache for free.
    assert len(calls) == 1
    assert summary.gemini_used == 1
    assert summary.gemini_skipped_cache == 1
    stages = {row["stage"] for row in store.candidates.values()}
    assert stages == {"university"}


# ----------------------------------------------------------- SRC-2

def test_alternate_listing_urls_order_and_domain_guard():
    source = _source("iti", "iti.gov.eg")
    urls = alternate_listing_urls(
        source,
        declared_feed_urls=[
            "https://iti.gov.eg/feed.xml",
            "https://evil.example/feed",
            "https://iti.gov.eg/",
        ],
        robots_sitemap_urls=["https://iti.gov.eg/sitemap.xml"],
    )
    assert urls[0] == "https://iti.gov.eg/feed.xml"
    assert urls[1] == "https://iti.gov.eg/sitemap.xml"
    assert all("evil.example" not in u for u in urls)
    assert "https://iti.gov.eg/sitemap_index.xml" in urls


def test_js_shell_declared_feed_fallback():
    shell = (
        '<html><head><link rel="alternate" '
        'type="application/rss+xml" href="/feed.xml"></head>'
        '<body><div id="root"></div>'
        '<script src="/app.js"></script></body></html>'
    )
    feed = """<rss><channel><item>
    <title>فتح باب التقديم في منحة التميز لطلاب الجامعات</title>
    <link>https://iti.gov.eg/grant-2027</link>
    <description>منحة مجانية لطلاب الفرقة الأولى بكلية الهندسة في
    جميع الجامعات المصرية. آخر موعد للتقديم 1 مارس 2027 ويشترط أن
    يكون المتقدم مقيدا بالفرقة الأولى.</description>
    <pubDate>Wed, 17 Dec 2026 10:00:00 GMT</pubDate>
    </item></channel></rss>"""
    fetched_paths: list[str] = []

    def handler(request):
        fetched_paths.append(request.url.path)
        if request.url.path == "/robots.txt":
            return httpx.Response(404)
        if request.url.path == "/feed.xml":
            return httpx.Response(200, text=feed)
        return httpx.Response(200, text=shell)

    store = MemoryDiscoveryStore(sources=[_source("iti", "iti.gov.eg")])
    summary = asyncio.run(run_discovery(
        settings=_settings(), store=store, fetcher=_fetcher(handler),
        dry_run=True,
    ))
    assert summary.candidates_found == 1
    candidate = summary.candidates[0]
    assert candidate["evidence"]["discovery_via"] == "feed"
    assert candidate["stage"] == "university"
    assert summary.alternate_listings[0]["kind"] == "feed"
    # Full feed excerpt: no detail fetch burned.
    assert "/grant-2027" not in fetched_paths


def test_js_shell_robots_sitemap_index_fallback():
    shell = (
        '<html><body><div id="app"></div>'
        '<script src="/main.js"></script></body></html>'
    )
    robots = (
        "User-agent: *\nAllow: /\n"
        "Sitemap: https://debi.gov.eg/sitemap_index.xml\n"
    )
    index = (
        '<sitemapindex xmlns="http://www.sitemaps.org/schemas/'
        'sitemap/0.9"><sitemap><loc>https://debi.gov.eg/'
        "sitemap-pages.xml</loc></sitemap></sitemapindex>"
    )
    child = (
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
        "<url><loc>https://debi.gov.eg/programming-competition</loc>"
        "<lastmod>2026-12-17</lastmod></url></urlset>"
    )
    detail = (
        "<html><head><title>مسابقة البرمجة</title></head><body>"
        "<h1>فتح باب التقديم في مسابقة البرمجة لطلاب الجامعات</h1>"
        "<p>مسابقة مجانية لطلاب الفرقة الأولى بكلية الهندسة. "
        "آخر موعد للتقديم 1 مارس 2027.</p></body></html>"
    )
    pages = {
        "/robots.txt": robots, "/": shell,
        "/sitemap_index.xml": index, "/sitemap-pages.xml": child,
        "/programming-competition": detail,
    }

    def handler(request):
        return httpx.Response(200, text=pages[request.url.path])

    store = MemoryDiscoveryStore(sources=[_source("debi", "debi.gov.eg")])
    summary = asyncio.run(run_discovery(
        settings=_settings(), store=store, fetcher=_fetcher(handler),
        dry_run=True,
    ))
    assert summary.candidates_found == 1
    assert summary.candidates[0]["evidence"]["discovery_via"] == "sitemap"
    assert summary.alternate_listings[0]["kind"] == "sitemap"
    assert summary.pages_fetched == 4  # listing+index+child+detail


def test_js_shell_alternate_failures_bounded_and_offdomain_safe():
    shell = (
        '<html><head><link rel="alternate" '
        'type="application/rss+xml" '
        'href="https://evil.example/feed"></head>'
        '<body><div id="root"></div><script src="/a.js"></script>'
        "</body></html>"
    )
    hosts: list[str] = []

    def handler(request):
        hosts.append(request.url.host)
        if request.url.path == "/robots.txt":
            return httpx.Response(404)
        if request.url.path == "/":
            return httpx.Response(200, text=shell)
        return httpx.Response(404)

    store = MemoryDiscoveryStore(sources=[_source("pvtd", "pvtd.gov.eg")])
    summary = asyncio.run(run_discovery(
        settings=_settings(), store=store, fetcher=_fetcher(handler),
        dry_run=True,
    ))
    assert summary.candidates_found == 0
    assert "evil.example" not in hosts  # declared off-domain rejected
    assert len(summary.alternate_listings) == 3  # bounded attempts
    assert all("error" in entry for entry in summary.alternate_listings)
    # Fallback failure does not turn a checked source into an error.
    assert summary.source_results[0]["status"] == "checked"


def test_relevant_html_listing_skips_alternate_fallback():
    listing = ('<html><body><a href="/news/5">'
               "فتح باب التقديم في مسابقة البرمجة للطلاب</a></body></html>")
    detail = ("<html><head><title>مسابقة</title></head><body>"
              "<h1>فتح باب التقديم في مسابقة البرمجة للطلاب</h1>"
              "<p>مسابقة مجانية لطلاب الجامعات.</p></body></html>")
    paths: list[str] = []

    def handler(request):
        paths.append(request.url.path)
        if request.url.path == "/robots.txt":
            return httpx.Response(404)
        return httpx.Response(
            200, text=listing if request.url.path == "/" else detail
        )

    store = MemoryDiscoveryStore(sources=[SOURCE])
    summary = asyncio.run(run_discovery(
        settings=_settings(), store=store, fetcher=_fetcher(handler),
        dry_run=True,
    ))
    assert summary.candidates_found == 1
    assert summary.alternate_listings == []
    assert "/sitemap.xml" not in paths


def test_gemini_provider_error_never_loses_candidates():
    async def enrich(draft):
        raise RuntimeError("provider down")

    store = MemoryDiscoveryStore(sources=[
        _source("a-low", "a.example.edu"),
    ])
    settings = _settings(
        discovery_gemini_max_candidates=5,
        discovery_gemini_daily_limit=50,
    )
    summary = asyncio.run(run_discovery(
        settings=settings, store=store,
        fetcher=_fetcher(_two_source_handler(LOW_PAGES), settings),
        dry_run=False, trigger_type="scheduled", enricher=enrich,
    ))
    assert summary.candidates_created == 1
    row = next(iter(store.candidates.values()))
    assert row["evidence"]["gemini_unavailable_reason"] == "provider_error"
    assert summary.gemini_used == 1  # attempted call still counted


def test_full_irrelevant_listing_is_not_a_js_shell():
    anchors = "".join(
        f'<a href="/news/{i}">خبر وزاري عام رقم {i} عن اجتماعات</a>'
        for i in range(8)
    )
    listing = f"<html><body>{anchors}</body></html>"
    paths: list[str] = []

    def handler(request):
        paths.append(request.url.path)
        if request.url.path == "/robots.txt":
            return httpx.Response(404)
        return httpx.Response(200, text=listing)

    store = MemoryDiscoveryStore(sources=[SOURCE])
    summary = asyncio.run(run_discovery(
        settings=_settings(), store=store, fetcher=_fetcher(handler),
        dry_run=True,
    ))
    assert summary.alternate_listings == []
    assert "/sitemap.xml" not in paths


def test_long_single_sentence_deadline_still_scoped():
    body = (
        "تدريب مجاني لطلاب الفرقة الثانية بكلية الهندسة "
        + "ويتناول موضوعات متنوعة في مجالات مختلفة " * 60
        + "وآخر موعد للتقديم 1 مارس 2027"
    )
    draft = build_candidate(
        source=SOURCE,
        item=RawItem("فتح باب التقديم في التدريب الصيفي",
                     "https://mcit.gov.eg/news/7", body),
        today=TODAY,
    )
    assert draft.deadline == date(2027, 3, 1)
    assert draft.stage == "university"
