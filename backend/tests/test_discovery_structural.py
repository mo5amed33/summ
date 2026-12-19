"""Structural discovery regressions: source rotation/caps, duplicate
warnings, expired/course filtering, and source-alert persistence.

Each test pins a starvation or stale-state bug: a source/item that
could never be reached, a warning that vanished on rediscovery, an
expired candidate entering (or staying ready in) the review queue, or
a failure streak that never accumulated into an alert.
"""

from __future__ import annotations

import asyncio
import time
from datetime import date, datetime, timedelta, timezone

import httpx
import pytest

from app.core.config import Settings
from app.services.discovery import (
    CandidateDraft,
    DiscoveryError,
    DiscoveryFetcher,
    DiscoverySource,
    FetchedPage,
    MemoryDiscoveryStore,
    RawItem,
    SupabaseDiscoveryStore,
    course_identity,
    dedupe_raw_items,
    find_duplicate,
    merge_gemini_payload,
    run_discovery,
    upsert_candidate,
)

NOW = datetime(2026, 12, 19, 8, 0, tzinfo=timezone.utc)


def _settings(**overrides) -> Settings:
    settings = Settings()
    settings.discovery_gemini_enabled = False
    settings.gemini_api_key = ""
    for key, value in overrides.items():
        setattr(settings, key, value)
    return settings


def _source(slug: str, host: str, **kw) -> DiscoverySource:
    return DiscoverySource(
        slug=slug, name_ar=slug, name_en=slug, provider=slug.upper(),
        url=f"https://{host}/", allowed_domains=[host], enabled=True,
        frequency_hours=1, **kw,
    )


def _fetcher(handler, settings=None):
    return DiscoveryFetcher(
        settings or _settings(), transport=httpx.MockTransport(handler)
    )


LISTING = (
    '<html><body><a href="/news/1">'
    "Free training program for university graduates apply now"
    "</a></body></html>"
)
DETAIL = (
    "<html><head><title>Training</title></head><body>"
    "<h1>Free training program for university graduates</h1>"
    "<p>Free training for university graduates. "
    "The deadline for applications is December 25, 2099.</p>"
    "</body></html>"
)


def _site(request):
    if request.url.path == "/robots.txt":
        return httpx.Response(404)
    if request.url.path == "/":
        return httpx.Response(200, text=LISTING)
    return httpx.Response(200, text=DETAIL)


# ------------------------------------------------------- rotation / caps

def test_explicit_zero_caps_clamp_to_one_not_ceiling():
    store = MemoryDiscoveryStore(sources=[
        _source("a", "a.example.gov.eg"),
        _source("b", "b.example.gov.eg"),
    ])
    summary = asyncio.run(run_discovery(
        settings=_settings(), store=store, fetcher=_fetcher(_site),
        dry_run=True, max_sources=0, max_pages=0,
    ))
    # 0 must not silently mean "use the full ceiling".
    assert summary.limits["max_sources"] == 1
    assert summary.limits["max_pages"] == 1
    assert summary.sources_selected == 1
    assert summary.sources_checked == 1


def test_page_cap_bounds_selection_and_rotation_reaches_every_source():
    sources = [
        _source(f"s{i}", f"s{i}.example.gov.eg",
                last_checked_at=NOW - timedelta(hours=10 - i))
        for i in range(5)
    ]
    store = MemoryDiscoveryStore(sources=sources)
    checked: list[str] = []
    for _ in range(3):
        summary = asyncio.run(run_discovery(
            settings=_settings(), store=store, fetcher=_fetcher(_site),
            trigger_type="scheduled", dry_run=False,
            max_sources=5, max_pages=2, now=NOW,
        ))
        # Selected means "will get a listing page": never more than
        # the page cap, and the cut sources are reported, not hidden.
        # Third run: only the last source is still due (checked ones
        # are inside their frequency window), so 1 selected is right.
        assert summary.sources_selected == min(2, summary.sources_due)
        assert summary.sources_checked == summary.sources_selected
        checked.extend(
            r["source"] for r in summary.source_results
            if r["status"] == "checked"
        )
    # Oldest-first rotation: three capped runs cover all five sources
    # (the first source is due again only after the others had a turn
    # in this fixed-clock simulation, so coverage is what matters).
    assert set(checked) == {f"s{i}" for i in range(5)}


def test_known_items_do_not_starve_unseen_items_out_of_candidate_cap():
    links = "".join(
        f'<a href="/news/{n}">Free training program {n} for '
        f"university graduates apply now</a>"
        for n in range(4)
    )
    listing = f"<html><body>{links}</body></html>"

    def handler(request):
        if request.url.path == "/robots.txt":
            return httpx.Response(404)
        if request.url.path == "/":
            return httpx.Response(200, text=listing)
        return httpx.Response(200, text=DETAIL)

    source = _source("mcit", "mcit.gov.eg")
    store = MemoryDiscoveryStore(sources=[source])
    settings = _settings(discovery_max_candidates_per_source=2)
    seen_titles: set[str] = set()
    for _ in range(2):
        summary = asyncio.run(run_discovery(
            settings=settings, store=store, fetcher=_fetcher(handler),
            dry_run=False,
        ))
        seen_titles.update(
            c["source_url"] for c in summary.candidates
        )
    # With cap=2 and 4 listing items, two runs must surface all four:
    # already-known items are deprioritised, not re-selected forever.
    assert len(seen_titles) == 4
    assert len(store.candidates) == 4


def test_timed_out_source_check_is_persisted_so_rotation_advances():
    hang = _source("hang", "hang.example.gov.eg",
                   last_checked_at=NOW - timedelta(days=2),
                   last_error="فشل متكرر (2 مرات): انتهت مهلة جلب المصدر",
                   consecutive_failures=2)
    fast = _source("fast", "fast.example.gov.eg",
                   last_checked_at=NOW - timedelta(days=1))

    class Fetcher:
        def fetch(self, url, allowed_domains, timeout=None):
            if "hang.example.gov.eg" in url:
                time.sleep(3)
            html = DETAIL if url.endswith("/news/1") else LISTING
            return FetchedPage(url=url, content=html.encode())

    store = MemoryDiscoveryStore(sources=[hang, fast])
    summary = asyncio.run(run_discovery(
        settings=_settings(discovery_timeout_seconds=1),
        store=store, fetcher=Fetcher(), trigger_type="scheduled",
        dry_run=False, deadline_seconds=1.2, concurrency=1, now=NOW,
    ))
    stored = {s.slug: s for s in store.sources}
    # The hanging source was attempted: its check (and streak) must be
    # stamped even though the run deadline expired, otherwise it stays
    # oldest forever, blocks the single worker every run, and its
    # failure alert never accumulates.
    assert stored["hang"].last_checked_at is not None
    assert stored["hang"].last_checked_at > NOW - timedelta(days=2)
    assert stored["hang"].consecutive_failures == 3
    assert any(a["source"] == "hang" for a in summary.source_alerts)
    # The queued source was never attempted: it must NOT be stamped
    # checked, so it is first in line next run.
    assert stored["fast"].last_checked_at == NOW - timedelta(days=1)


# ------------------------------------------------------- duplicate warnings

def _draft(**kw) -> CandidateDraft:
    base = dict(
        title="منحة التميز للطلاب الجامعيين", provider="MCIT",
        source_url="https://mcit.gov.eg/grant",
        fingerprint="fp-1", status="needs_review",
    )
    base.update(kw)
    return CandidateDraft(**base)


def test_duplicate_warning_survives_rediscovery_of_duplicate_candidate():
    store = MemoryDiscoveryStore(sources=[])
    dup = {"kind": "opportunity", "id": "opp-1", "match": "url"}
    assert upsert_candidate(
        store, _draft(), run_id=None, now=NOW, duplicate_of=dup,
        tombstones=[],
    ) == "duplicate"
    row = store.get_candidate_by_fingerprint("fp-1")
    assert "possible_duplicate" in row["warnings"]
    # Rediscovery without a fresh duplicate verdict (e.g. snapshot
    # order changed) must not erase the warning while the candidate
    # is still marked duplicate.
    assert upsert_candidate(
        store, _draft(), run_id=None, now=NOW, duplicate_of=None,
        tombstones=[],
    ) == "duplicate"
    row = store.get_candidate_by_fingerprint("fp-1")
    assert row["status"] == "duplicate"
    assert "possible_duplicate" in row["warnings"]
    assert row["evidence"].get("duplicate_of") == dup


def test_duplicate_warning_added_when_known_candidate_now_duplicates():
    store = MemoryDiscoveryStore(sources=[])
    assert upsert_candidate(
        store, _draft(), run_id=None, now=NOW, tombstones=[],
    ) == "created"
    # The same announcement was later published as an opportunity;
    # rediscovery updates the known candidate and must flag it.
    draft = _draft()
    dup = {"kind": "opportunity", "id": "opp-9", "match": "url"}
    assert upsert_candidate(
        store, draft, run_id=None, now=NOW, duplicate_of=dup,
        tombstones=[],
    ) == "updated"
    row = store.get_candidate_by_fingerprint("fp-1")
    assert "possible_duplicate" in row["warnings"]
    assert row["evidence"].get("duplicate_of") == dup
    assert "possible_duplicate" in draft.warnings  # preview shows it


def test_distinct_id_items_same_title_are_not_merged():
    items = [
        RawItem("دورة البرمجة للطلاب",
                "https://example.edu/training/view.php?id=1"),
        RawItem("دورة البرمجة للطلاب",
                "https://example.edu/training/view.php?id=2"),
        RawItem("دورة البرمجة للطلاب",
                "https://example.edu/training/view.php?id=1&utm_source=x"),
    ]
    assert len(dedupe_raw_items(items)) == 2
    # Training/programme detail URLs carry a course-like identity, so
    # they pass the relevance gate like Moodle course URLs do.
    assert course_identity(items[0].url)
    draft = _draft(
        title="دورة البرمجة للطلاب",
        source_url="https://example.edu/training/view.php?id=2",
        fingerprint="fp-2",
    )
    row = {
        "id": "1", "title": "دورة البرمجة للطلاب", "provider": "MCIT",
        "source_url": "https://example.edu/training/view.php?id=1",
        "deadline": None, "status": "pending", "fingerprint": "fp-1",
    }
    assert find_duplicate(
        draft, candidates=[row], opportunities=[], today=date(2026, 12, 19),
    ) is None


# ------------------------------------------------------- expired / course

def test_detail_expired_candidate_is_filtered_not_created():
    listing = (
        '<html><body><a href="/news/1">'
        "Free training program for university graduates apply now"
        "</a></body></html>"
    )
    detail = (
        "<html><head><title>Training</title></head><body>"
        "<h1>Free training program for university graduates</h1>"
        "<p>Free training for university graduates. "
        "The deadline for applications is December 25, 2020.</p>"
        "</body></html>"
    )

    def handler(request):
        if request.url.path == "/robots.txt":
            return httpx.Response(404)
        return httpx.Response(
            200, text=listing if request.url.path == "/" else detail
        )

    store = MemoryDiscoveryStore(
        sources=[_source("mcit", "mcit.gov.eg")]
    )
    summary = asyncio.run(run_discovery(
        settings=_settings(), store=store, fetcher=_fetcher(handler),
        dry_run=False,
    ))
    # The listing looked open but the detail page proves it expired:
    # no expired row is created for the admin queue.
    assert summary.candidates_found == 0
    assert summary.filtered_closed == 1
    assert store.candidates == {}


def test_known_candidate_rediscovered_expired_is_marked_expired():
    store = MemoryDiscoveryStore(sources=[])
    assert upsert_candidate(
        store, _draft(status="pending", deadline=date(2027, 1, 1)),
        run_id=None, now=NOW, tombstones=[],
    ) == "created"
    # Fresh extraction no longer states a deadline; the merged row
    # keeps the known deadline, which has since passed. It must
    # become expired, never bounce back to pending/ready.
    later = datetime(2027, 2, 1, tzinfo=timezone.utc)
    assert upsert_candidate(
        store, _draft(status="needs_review", deadline=None,
                      warnings=["deadline_not_explicit"]),
        run_id=None, now=later, tombstones=[],
    ) == "updated"
    row = store.get_candidate_by_fingerprint("fp-1")
    assert row["status"] == "expired"
    assert "deadline_passed" in row["warnings"]
    assert row["evidence"]["quality_label_ar"] != "جاهزة"


def test_gemini_past_deadline_never_upgrades_to_pending():
    draft = _draft(
        status="needs_review", category="training",
        stage="university", grades=["year_1"], is_free=True,
        raw_excerpt=(
            "تدريب مجاني لطلاب الجامعات الفرقة الأولى. "
            "آخر موعد للتقديم 1 فبراير 2020."
        ),
    )
    merged = merge_gemini_payload(draft, {"deadline": "2020-02-01"})
    assert merged.deadline == date(2020, 2, 1)
    assert merged.status == "expired"
    assert "deadline_passed" in merged.warnings


# ------------------------------------------------------- source alerts

def test_alert_surfaces_for_alerting_source_skipped_by_cap():
    alerting = _source(
        "alerting", "alerting.example.gov.eg",
        last_checked_at=NOW - timedelta(hours=5),
        last_error="فشل متكرر (4 مرات): رفض الموقع الطلب (403)",
        consecutive_failures=4,
    )
    older = _source(
        "older", "older.example.gov.eg",
        last_checked_at=NOW - timedelta(days=3),
    )
    store = MemoryDiscoveryStore(sources=[alerting, older])
    summary = asyncio.run(run_discovery(
        settings=_settings(), store=store, fetcher=_fetcher(_site),
        trigger_type="scheduled", dry_run=True, max_sources=1, now=NOW,
    ))
    # The alerting source was cut by the cap this run; its repeated
    # failure must still surface instead of going quiet.
    assert [a["source"] for a in summary.source_alerts] == ["alerting"]
    result = next(
        r for r in summary.source_results if r["source"] == "alerting"
    )
    assert result["status"] == "skipped"
    assert result["alert"] is True


def test_source_check_persistence_failure_is_reported_and_alerts():
    failing = _source(
        "mcit", "mcit.gov.eg",
        last_checked_at=NOW - timedelta(hours=5),
        last_error="فشل متكرر (2 مرات): رفض الموقع الطلب (403)",
        consecutive_failures=2,
    )

    class BrokenStore(MemoryDiscoveryStore):
        def update_source_check(self, source, *, success, error, now):
            raise DiscoveryError("store unavailable")

    def handler(request):
        if request.url.path == "/robots.txt":
            return httpx.Response(404)
        return httpx.Response(403, text="blocked")

    store = BrokenStore(sources=[failing])
    summary = asyncio.run(run_discovery(
        settings=_settings(), store=store, fetcher=_fetcher(handler),
        trigger_type="scheduled", dry_run=False, now=NOW,
    ))
    # The streak could not be persisted, so the run must say so (and
    # still alert at the attempted streak) instead of reporting a
    # clean source result whose alert state silently never updates.
    assert any(
        e["error_code"] == "store_error" for e in summary.source_errors
    )
    assert any(a["source"] == "mcit" for a in summary.source_alerts)
    result = next(r for r in summary.source_results if r["source"] == "mcit")
    assert result["alert"] is True


def test_update_source_check_missing_identity_raises_not_silent():
    store = MemoryDiscoveryStore(sources=[_source("a", "a.example.gov.eg")])
    ghost = _source("ghost", "ghost.example.gov.eg")
    with pytest.raises(DiscoveryError):
        store.update_source_check(
            ghost, success=True, error=None, now=NOW
        )
    settings = _settings()
    settings.supabase_url = "https://example.supabase.co"
    settings.supabase_service_role_key = "service-key"
    supabase = SupabaseDiscoveryStore(
        settings,
        transport=httpx.MockTransport(
            lambda request: httpx.Response(200, json=[])
        ),
    )
    with pytest.raises(DiscoveryError):
        supabase.update_source_check(
            ghost, success=True, error=None, now=NOW
        )


def test_named_dry_run_unknown_source_fails_closed():
    store = MemoryDiscoveryStore(sources=[_source("a", "a.example.gov.eg")])
    with pytest.raises(DiscoveryError, match="Unknown discovery source"):
        asyncio.run(run_discovery(
            settings=_settings(), store=store, fetcher=_fetcher(_site),
            dry_run=True, source_slugs=["youm7-news-typo"],
        ))


def test_news_sources_seeded_disabled_in_default_mirror():
    from app.services.discovery import DEFAULT_SOURCES

    news = {s.slug: s for s in DEFAULT_SOURCES if s.slug.endswith("-news")
            and s.provider in {"Youm7", "Cairo24", "Masrawy",
                               "Al-Masry Al-Youm", "El Watan",
                               "Shorouk", "Al-Ahram"}}
    assert set(news) == {
        "youm7-news", "cairo24-news", "masrawy-news",
        "almasryalyoum-news", "elwatan-news", "shorouk-news",
        "ahram-news",
    }
    assert all(not s.enabled for s in news.values())
