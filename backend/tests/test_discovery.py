"""Discovery tests: parsers, extraction honesty, dedupe, robots/domains,
no-auto-publish, review-state preservation, and admin authorization."""

from __future__ import annotations

import asyncio
import threading
import time
from datetime import date, datetime, timedelta, timezone

import httpx
import pytest

from app.core.config import Settings
from app.main import (
    app,
    discovery_fetcher_dependency,
    discovery_store_dependency,
)
from app.services.discovery import (
    CandidateDraft,
    DiscoveryError,
    DiscoveryFetcher,
    DiscoverySource,
    FetchedPage,
    MemoryDiscoveryStore,
    RawItem,
    build_candidate,
    candidate_admin_edited,
    candidate_rank,
    classify,
    classify_source_error,
    clean_candidate_title,
    clean_navigation_text,
    dedupe_raw_items,
    extract_deadline,
    find_duplicate,
    find_tombstone,
    host_allowed,
    is_closed_event_announcement,
    is_generic_title,
    make_fingerprint,
    merge_gemini_payload,
    normalize_url,
    parse_html_listing,
    parse_html_page,
    parse_rss_atom,
    parse_sitemap,
    run_discovery,
    score_confidence,
    source_is_due,
    upsert_candidate,
    validate_taxonomy,
)

SOURCE = DiscoverySource(
    id="11111111-1111-1111-1111-111111111111",
    slug="mcit-news",
    name_ar="وزارة الاتصالات",
    name_en="MCIT",
    provider="MCIT",
    url="https://mcit.gov.eg/",
    allowed_domains=["mcit.gov.eg"],
    enabled=True,
    frequency_hours=12,
)

LISTING_HTML = """
<html><head><title>MCIT</title></head><body>
<nav><a href="/about">About the ministry page</a></nav>
<a href="/en/news/1">NTI opens applications for free training program for university graduates</a>
<a href="/en/news/2">Minister attends a meeting about digital infrastructure</a>
<a href="https://evil.example.com/x">Free scholarship competition apply now</a>
</body></html>
"""

DETAIL_HTML = """
<html><head><title>NTI training</title>
<meta name="description" content="Free four-month training for university graduates in AI and cybersecurity tracks.">
</head><body>
<h1>NTI opens applications for free training program for university graduates</h1>
<p>The program targets university graduates. The deadline for applications
is December 25, 2099. شروط التقديم: أن يكون المتقدم من خريجي الجامعات المصرية.</p>
<a href="https://mcit.gov.eg/apply/nti">Apply now</a>
</body></html>
"""


def make_settings(**overrides) -> Settings:
    settings = Settings()
    settings.discovery_gemini_enabled = False
    settings.gemini_api_key = ""
    for key, value in overrides.items():
        setattr(settings, key, value)
    return settings


def mock_fetcher(handler, **settings_overrides) -> DiscoveryFetcher:
    return DiscoveryFetcher(
        make_settings(**settings_overrides),
        transport=httpx.MockTransport(handler),
    )


def site_handler(request: httpx.Request) -> httpx.Response:
    path = request.url.path
    if path == "/robots.txt":
        return httpx.Response(404, text="not found")
    if path == "/":
        return httpx.Response(200, text=LISTING_HTML)
    if path == "/en/news/1":
        return httpx.Response(200, text=DETAIL_HTML)
    return httpx.Response(404, text="nope")


# ---------------------------------------------------------------- parsers

def test_parse_rss_and_atom():
    rss = """<?xml version="1.0"?><rss><channel>
      <item><title>منحة تدريبية للطلاب</title>
      <link>https://mcit.gov.eg/news/9</link>
      <description>Free training &lt;b&gt;program&lt;/b&gt;</description></item>
      <item><title>No link item</title></item>
    </channel></rss>"""
    items = parse_rss_atom(rss, "https://mcit.gov.eg/feed")
    assert len(items) == 1
    assert items[0].url == "https://mcit.gov.eg/news/9"
    assert "program" in items[0].description

    atom = """<feed xmlns="http://www.w3.org/2005/Atom">
      <entry><title>Scholarship call</title>
      <link href="https://mcit.gov.eg/news/10"/>
      <summary>Apply now</summary></entry></feed>"""
    items = parse_rss_atom(atom, "https://mcit.gov.eg/feed")
    assert [i.url for i in items] == ["https://mcit.gov.eg/news/10"]
    with pytest.raises(DiscoveryError):
        parse_rss_atom("<rss><broken", "https://mcit.gov.eg/feed")


def test_parse_sitemap_and_html_listing():
    sitemap = """<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
      <url><loc>https://mcit.gov.eg/news/training-program</loc></url>
      <url><loc>http://mcit.gov.eg/insecure</loc></url></urlset>"""
    items = parse_sitemap(sitemap, "https://mcit.gov.eg/sitemap.xml")
    assert len(items) == 1  # http URL dropped
    assert items[0].title == "training program"

    items = parse_html_listing(LISTING_HTML, "https://mcit.gov.eg/")
    titles = [i.title for i in items]
    assert any("training program" in t for t in titles)
    page = parse_html_page(DETAIL_HTML, "https://mcit.gov.eg/en/news/1")
    assert page.description.startswith("Free four-month")
    assert ("https://mcit.gov.eg/apply/nti", "Apply now") in page.anchors


# ------------------------------------------------------------- extraction

def test_deadline_only_when_explicit_with_cue():
    assert extract_deadline("Published on December 1, 2026 by the ministry.")[0] is None
    assert extract_deadline("The event starts 25/12/2026 in Cairo.")[0] is None
    deadline, evidence = extract_deadline(
        "The deadline for applications is December 25, 2026."
    )
    assert deadline == date(2026, 12, 25)
    assert "December 25, 2026" in evidence
    deadline, _ = extract_deadline("آخر موعد للتقديم ٢٥ ديسمبر ٢٠٢٦")
    assert deadline == date(2026, 12, 25)
    deadline, _ = extract_deadline("التقديم حتى يوم 2027-01-15")
    assert deadline == date(2027, 1, 15)
    # Invalid calendar dates are never accepted.
    assert extract_deadline("deadline 31/02/2027")[0] is None


def test_candidate_without_explicit_facts_needs_review():
    item = RawItem(
        title="فتح باب التقديم في مسابقة البرمجة",
        url="https://mcit.gov.eg/news/5",
        description="مسابقة وطنية في البرمجة والذكاء الاصطناعي.",
    )
    draft = build_candidate(source=SOURCE, item=item, today=date(2026, 12, 18))
    assert draft.deadline is None  # never invented
    assert draft.stage is None
    assert draft.grades == []
    assert draft.category == "competition"
    assert "programming" in draft.interests
    assert draft.status == "needs_review"
    assert "deadline_not_explicit" in draft.warnings
    assert "stage_not_explicit" in draft.warnings


def test_candidate_with_explicit_facts_is_pending():
    item = RawItem(
        title="NTI opens applications for free training program for university graduates",
        url="https://mcit.gov.eg/en/news/1",
    )
    page = parse_html_page(DETAIL_HTML, item.url)
    draft = build_candidate(
        source=SOURCE, item=item, page=page, today=date(2026, 12, 18)
    )
    assert draft.stage == "university"
    assert draft.grades == ["graduate"]
    assert draft.deadline == date(2099, 12, 25)
    assert draft.application_url == "https://mcit.gov.eg/apply/nti"
    assert draft.requirements and "شروط" in draft.requirements
    assert draft.status == "pending"
    assert 0 < draft.confidence <= 95
    assert draft.evidence["confidence_parts"]["deadline_explicit"] == 20


def test_classification_ambiguous_stage_and_exact_grades():
    result = classify(
        "مسابقة لطلاب المدارس والجامعات",
        "يشارك طلاب الثانوية العامة وطلاب الجامعات في المسابقة",
    )
    assert result.stage is None
    assert "ambiguous_stage" in result.warnings

    result = classify(
        "منحة للصف الثالث الثانوي",
        "منحة دراسية لطلاب الصف الثالث الثانوي علمي علوم",
    )
    assert result.stage == "secondary"
    assert result.grades == ["secondary_3"]
    assert result.tracks == ["general_science"]


def test_confidence_is_transparent_and_capped():
    score, parts = score_confidence(
        relevance=99, has_deadline=True, has_stage=True, has_grades=True,
        has_category=True, has_application_url=True,
        description="x" * 200, official_domain=True,
    )
    assert score == 95
    assert sum(parts.values()) >= score
    low, _ = score_confidence(
        relevance=1, has_deadline=False, has_stage=False, has_grades=False,
        has_category=False, has_application_url=False, description=None,
        official_domain=False,
    )
    assert low < 20


def test_fingerprint_normalizes_tracking_and_text():
    a = make_fingerprint(
        source_url="https://mcit.gov.eg/news/1?utm_source=x#top",
        application_url=None, title="منحة  تدريبية!", provider="MCIT",
        deadline=date(2027, 1, 1),
    )
    b = make_fingerprint(
        source_url="https://mcit.gov.eg/news/1/",
        application_url=None, title="منحه تدريبيه", provider="mcit",
        deadline=date(2027, 1, 1),
    )
    assert a == b
    assert normalize_url("http://mcit.gov.eg/news/1") is None


# ------------------------------------------------------- taxonomy / Gemini

def test_validate_taxonomy_strips_invalid_segment_values():
    draft = CandidateDraft(
        title="x", source_url="https://mcit.gov.eg/1",
        stage="university", category="not_a_category",
        grades=["year_1", "secondary_3", "bogus"],
        education_systems=["public_university", "general"],
        tracks=["engineering", "general_science"],
        interests=["ai", "nope"], governorates=["القاهرة", "Atlantis"],
        status="pending",
    )
    cleaned, warnings = validate_taxonomy(draft)
    assert cleaned.category is None
    assert cleaned.grades == ["year_1"]
    assert cleaned.education_systems == ["public_university"]
    assert cleaned.tracks == ["engineering"]
    assert cleaned.interests == ["ai"]
    assert cleaned.governorates == ["القاهرة"]
    assert cleaned.status == "needs_review"
    assert warnings

    no_stage = CandidateDraft(
        title="x", source_url="https://mcit.gov.eg/1",
        grades=["year_1"], tracks=["engineering"],
    )
    cleaned, _ = validate_taxonomy(no_stage)
    assert cleaned.grades == [] and cleaned.tracks == []


def test_gemini_merge_rejects_deadline_and_eligibility_not_in_evidence():
    item = RawItem(
        title="فتح باب التقديم في مسابقة البرمجة",
        url="https://mcit.gov.eg/news/5",
        description="مسابقة وطنية في البرمجة.",
    )
    draft = build_candidate(source=SOURCE, item=item, today=date(2026, 12, 18))
    merged = merge_gemini_payload(draft, {
        "category": "competition",
        "stage": "university",
        "grades": ["year_1"],
        "interests": ["programming", "invalid-interest"],
        "deadline": "2027-05-01",
    })
    assert merged.deadline is None
    assert merged.stage is None
    assert merged.grades == []
    assert "programming" in merged.interests
    assert "invalid-interest" not in merged.interests
    assert "deadline_not_in_evidence" in merged.evidence["gemini_rejected_fields"]
    assert merged.status == "needs_review"


# ------------------------------------------------------------ fetch safety

def test_domain_and_https_restrictions():
    assert host_allowed("https://www.mcit.gov.eg/x", ["mcit.gov.eg"])
    assert not host_allowed("https://mcit.gov.eg.evil.com/x", ["mcit.gov.eg"])
    assert not host_allowed("http://mcit.gov.eg/x", ["mcit.gov.eg"])
    fetcher = mock_fetcher(site_handler)
    with pytest.raises(DiscoveryError):
        fetcher.fetch("https://evil.example.com/x", ["mcit.gov.eg"])
    with pytest.raises(DiscoveryError):
        fetcher.fetch("http://mcit.gov.eg/", ["mcit.gov.eg"])


def test_robots_disallow_and_fail_closed():
    def disallow(request):
        if request.url.path == "/robots.txt":
            return httpx.Response(
                200, text="User-agent: *\nDisallow: /private/\n"
            )
        return httpx.Response(200, text="<html></html>")

    fetcher = mock_fetcher(disallow)
    assert fetcher.fetch("https://mcit.gov.eg/public", ["mcit.gov.eg"])
    with pytest.raises(DiscoveryError, match="robots"):
        fetcher.fetch("https://mcit.gov.eg/private/page", ["mcit.gov.eg"])

    def robots_down(request):
        if request.url.path == "/robots.txt":
            return httpx.Response(500, text="boom")
        return httpx.Response(200, text="<html></html>")

    with pytest.raises(DiscoveryError, match="robots"):
        mock_fetcher(robots_down).fetch(
            "https://mcit.gov.eg/public", ["mcit.gov.eg"]
        )


def test_redirect_to_disallowed_domain_and_size_cap():
    def redirect(request):
        if request.url.path == "/robots.txt":
            return httpx.Response(404)
        return httpx.Response(
            302, headers={"Location": "https://evil.example.com/landing"}
        )

    with pytest.raises(DiscoveryError):
        mock_fetcher(redirect).fetch("https://mcit.gov.eg/", ["mcit.gov.eg"])

    def big(request):
        if request.url.path == "/robots.txt":
            return httpx.Response(404)
        return httpx.Response(200, content=b"x" * 5000)

    fetcher = mock_fetcher(big, discovery_max_response_bytes=1000)
    with pytest.raises(DiscoveryError, match="cap"):
        fetcher.fetch("https://mcit.gov.eg/", ["mcit.gov.eg"])


# --------------------------------------------------------- dedupe / upsert

def _draft(**overrides) -> CandidateDraft:
    draft = CandidateDraft(
        title="Free training for graduates",
        provider="MCIT",
        source_url="https://mcit.gov.eg/news/1",
        status="pending",
        fingerprint="fp-1",
    )
    for key, value in overrides.items():
        setattr(draft, key, value)
    return draft


def test_duplicate_detection_vs_opportunities_and_candidates():
    draft = _draft()
    duplicate = find_duplicate(
        draft, candidates=[],
        opportunities=[{
            "id": "opp-1", "title": "Other", "provider": "MCIT",
            "source_url": "https://mcit.gov.eg/news/1?utm_source=x",
            "application_url": None, "status": "published",
        }],
    )
    assert duplicate["kind"] == "opportunity" and duplicate["match"] == "stable_dedupe_key"

    duplicate = find_duplicate(
        draft,
        candidates=[{
            "id": "cand-1", "title": "Free training for graduates",
            "provider": "MCIT", "source_url": "https://mcit.gov.eg/news/2",
            "application_url": None, "status": "pending",
            "fingerprint": "fp-other",
        }],
        opportunities=[],
    )
    assert duplicate["kind"] == "candidate"
    assert duplicate["match"] == "stable_dedupe_key"


def test_rejected_and_approved_candidates_are_not_resurrected():
    store = MemoryDiscoveryStore(sources=[SOURCE])
    now = datetime.now(timezone.utc)
    for status in ("rejected", "approved"):
        draft = _draft(fingerprint=f"fp-{status}", status="pending")
        row = draft.to_row(run_id=None, now=now)
        row["status"] = status
        row["review_notes"] = "admin decision"
        store.insert_candidate(row)
        action = upsert_candidate(store, draft, run_id=None, now=now)
        assert action == "preserved"
        stored = store.get_candidate_by_fingerprint(f"fp-{status}")
        assert stored["status"] == status
        assert stored["review_notes"] == "admin decision"
        assert stored["evidence"]["last_seen"]["at"] == now.isoformat()


def test_upsert_created_then_updated_and_duplicate_status():
    store = MemoryDiscoveryStore(sources=[SOURCE])
    now = datetime.now(timezone.utc)
    draft = _draft()
    assert upsert_candidate(store, draft, run_id=None, now=now) == "created"
    assert upsert_candidate(store, draft, run_id=None, now=now) == "updated"

    other = _draft(fingerprint="fp-2", source_url="https://mcit.gov.eg/news/2")
    action = upsert_candidate(
        store, other, run_id=None, now=now,
        duplicate_of={"kind": "opportunity", "id": "opp-1", "match": "url"},
    )
    assert action == "duplicate"
    assert store.get_candidate_by_fingerprint("fp-2")["status"] == "duplicate"


def test_deleted_candidate_tombstone_blocks_rediscovery():
    store = MemoryDiscoveryStore(sources=[SOURCE])
    now = datetime.now(timezone.utc)
    draft = _draft()
    assert upsert_candidate(store, draft, run_id=None, now=now) == "created"
    # Admin rejects by deleting the row; the tombstone must stop the
    # next run from reviving the same announcement as new.
    store.delete_candidate_by_fingerprint("fp-1")
    assert store.candidates == {}
    assert upsert_candidate(store, draft, run_id=None, now=now) == "preserved"
    assert store.candidates == {}
    # Even with a changed title/fingerprint, the same source URL matches.
    changed = _draft(
        fingerprint="fp-changed", title="Free training for graduates 2027",
    )
    assert find_tombstone(changed, store.list_tombstones_for_dedupe())["match"] == "stable_dedupe_key"
    assert upsert_candidate(store, changed, run_id=None, now=now) == "preserved"
    assert store.candidates == {}


def test_duplicate_of_rejected_candidate_is_not_revived():
    store = MemoryDiscoveryStore(sources=[SOURCE])
    now = datetime.now(timezone.utc)
    action = upsert_candidate(
        store, _draft(), run_id=None, now=now,
        duplicate_of={"kind": "candidate", "id": "cand-1",
                      "status": "rejected", "match": "url"},
    )
    assert action == "preserved"
    assert store.candidates == {}


def test_admin_edits_survive_rediscovery_and_empty_fields_fill():
    store = MemoryDiscoveryStore(sources=[SOURCE])
    now = datetime.now(timezone.utc)
    draft = _draft(deadline=date(2027, 1, 1))
    row = draft.to_row(run_id=None, now=now)
    # Admin corrected the title, cleared the deadline for checking,
    # and left a review note.
    row.update({
        "status": "needs_review",
        "title": "Admin corrected training title",
        "deadline": None,
        "warnings": ["missing_deadline"],
        "review_notes": "checked with provider",
        "reviewed_by": "admin-1",
    })
    store.insert_candidate(row)
    assert candidate_admin_edited(store.get_candidate_by_fingerprint("fp-1"))
    action = upsert_candidate(store, draft, run_id=None, now=now)
    assert action == "preserved"
    stored = store.get_candidate_by_fingerprint("fp-1")
    assert stored["title"] == "Admin corrected training title"
    assert stored["review_notes"] == "checked with provider"
    assert stored["status"] == "needs_review"
    # The field the admin left empty is filled from rediscovery, and
    # its missing_* warning is cleared.
    assert stored["deadline"] == "2027-01-01"
    assert "missing_deadline" not in stored["warnings"]


def test_admin_edited_detected_from_updated_after_last_seen():
    base = {"evidence": {}, "last_seen_at": "2026-12-19T00:00:00+00:00"}
    assert not candidate_admin_edited(
        {**base, "updated_at": "2026-12-19T00:00:01+00:00"})
    assert candidate_admin_edited(
        {**base, "updated_at": "2026-12-19T01:00:00+00:00"})


# -------------------------------------------------------------------- runs

def test_run_dry_run_writes_nothing_and_never_publishes():
    store = MemoryDiscoveryStore(sources=[SOURCE])
    summary = asyncio.run(run_discovery(
        settings=make_settings(), store=store,
        fetcher=mock_fetcher(site_handler), dry_run=True,
    ))
    assert summary.status == "completed"
    assert summary.sources_checked == 1
    assert summary.candidates_found == 1
    assert summary.candidates_created == 1  # would-be count
    assert summary.candidates[0]["status"] == "pending"
    # Dry run: zero writes anywhere.
    assert store.candidates == {}
    assert store.runs == []
    assert store.sources[0].last_checked_at is None
    assert store.opportunity_writes == 0


def test_run_write_persists_candidates_only():
    store = MemoryDiscoveryStore(
        sources=[SOURCE],
        opportunities=[{
            "id": "opp-1", "title": "Existing", "provider": "MCIT",
            "source_url": "https://mcit.gov.eg/old",
            "application_url": None, "status": "published",
        }],
    )
    summary = asyncio.run(run_discovery(
        settings=make_settings(), store=store,
        fetcher=mock_fetcher(site_handler), dry_run=False,
    ))
    assert summary.run_id
    assert len(store.candidates) == 1
    candidate = next(iter(store.candidates.values()))
    assert candidate["status"] in {"pending", "needs_review"}
    assert candidate["status"] != "published"
    assert store.runs[0]["status"] == "completed"
    assert store.sources[0].last_success_at is not None
    # No auto-publish: opportunities snapshot untouched, no writes recorded.
    assert store.opportunity_writes == 0
    assert len(store.opportunities_snapshot) == 1

    # Second run updates the same candidate instead of duplicating it.
    again = asyncio.run(run_discovery(
        settings=make_settings(), store=store,
        fetcher=mock_fetcher(site_handler), dry_run=False,
    ))
    assert again.candidates_updated == 1
    assert len(store.candidates) == 1


def test_scheduled_run_respects_frequency_and_enabled():
    recent = DiscoverySource(
        **{**SOURCE.__dict__,
           "last_checked_at": datetime.now(timezone.utc) - timedelta(hours=1)}
    )
    disabled = DiscoverySource(
        **{**SOURCE.__dict__, "slug": "isf", "enabled": False}
    )
    store = MemoryDiscoveryStore(sources=[recent, disabled])
    summary = asyncio.run(run_discovery(
        settings=make_settings(), store=store,
        fetcher=mock_fetcher(site_handler),
        trigger_type="scheduled", dry_run=True,
    ))
    assert summary.sources_checked == 0
    assert summary.sources_skipped == 2


def test_run_source_error_is_partial_not_fatal():
    def handler(request):
        if request.url.path == "/robots.txt":
            return httpx.Response(404)
        return httpx.Response(503, text="down")

    store = MemoryDiscoveryStore(sources=[SOURCE])
    summary = asyncio.run(run_discovery(
        settings=make_settings(), store=store,
        fetcher=mock_fetcher(handler), dry_run=True,
    ))
    assert summary.status == "failed"
    assert summary.errors == 1
    assert summary.source_errors[0]["source"] == "mcit-news"


def _source(slug: str, host: str) -> DiscoverySource:
    return DiscoverySource(
        slug=slug, name_ar=slug, name_en=slug, provider=slug.upper(),
        url=f"https://{host}/", allowed_domains=[host], enabled=True,
    )


def _listing(host: str) -> str:
    return f"""
    <html><body>
    <a href="https://{host}/news/1">Free training program for university graduates apply now</a>
    </body></html>
    """


def test_slow_source_times_out_but_fast_candidates_are_preserved():
    fast = _source("fast", "fast.example.gov.eg")
    slow = _source("slow", "slow.example.gov.eg")

    def handler(request):
        host = request.url.host
        if request.url.path == "/robots.txt":
            return httpx.Response(404)
        if host == "slow.example.gov.eg":
            time.sleep(2)
            return httpx.Response(200, text=_listing(host))
        if request.url.path == "/":
            return httpx.Response(200, text=_listing(host))
        return httpx.Response(200, text=DETAIL_HTML)

    store = MemoryDiscoveryStore(sources=[slow, fast])
    started = time.monotonic()
    summary = asyncio.run(run_discovery(
        settings=make_settings(discovery_timeout_seconds=0.25),
        store=store, fetcher=mock_fetcher(handler, discovery_timeout_seconds=0.25),
        dry_run=False, deadline_seconds=1.0, concurrency=2,
    ))
    elapsed = time.monotonic() - started
    assert elapsed < 1.8
    assert summary.status == "partial"
    assert summary.timed_out is True
    assert summary.sources_timed_out >= 1
    assert summary.candidates_created == 1
    assert len(store.candidates) == 1  # successful source was not lost
    assert any(e["source"] == "slow" for e in summary.source_errors)
    assert store.runs[0]["timed_out"] is True


def test_total_deadline_bounds_many_slow_sources():
    sources = [
        _source(f"slow-{index}", f"slow{index}.example.gov.eg")
        for index in range(6)
    ]

    def handler(request):
        if request.url.path == "/robots.txt":
            return httpx.Response(404)
        time.sleep(2)
        return httpx.Response(200, text=_listing(request.url.host))

    started = time.monotonic()
    summary = asyncio.run(run_discovery(
        settings=make_settings(discovery_timeout_seconds=5),
        store=MemoryDiscoveryStore(sources=sources),
        fetcher=mock_fetcher(handler, discovery_timeout_seconds=5),
        dry_run=True, deadline_seconds=0.6, concurrency=3,
    ))
    assert time.monotonic() - started < 1.6
    assert summary.timed_out is True
    assert summary.status in {"partial", "failed"}
    assert summary.sources_timed_out >= 1
    assert summary.elapsed_seconds is not None
    assert summary.elapsed_seconds < 1.6


def test_sources_run_with_bounded_concurrency():
    sources = [
        _source(f"source-{index}", f"source{index}.example.gov.eg")
        for index in range(4)
    ]
    lock = threading.Lock()
    active = 0
    max_active = 0

    def handler(request):
        nonlocal active, max_active
        if request.url.path == "/robots.txt":
            return httpx.Response(404)
        if request.url.path == "/":
            with lock:
                active += 1
                max_active = max(max_active, active)
            try:
                time.sleep(0.25)
                return httpx.Response(200, text=_listing(request.url.host))
            finally:
                with lock:
                    active -= 1
        return httpx.Response(200, text=DETAIL_HTML)

    started = time.monotonic()
    summary = asyncio.run(run_discovery(
        settings=make_settings(),
        store=MemoryDiscoveryStore(sources=sources),
        fetcher=mock_fetcher(handler), dry_run=True,
        deadline_seconds=5, concurrency=4,
    ))
    assert summary.candidates_found == 4
    assert max_active >= 3
    assert time.monotonic() - started < 0.9  # sequential listings alone: 1s


def test_per_host_concurrency_is_limited():
    lock = threading.Lock()
    active = 0
    max_active = 0

    def handler(request):
        nonlocal active, max_active
        if request.url.path == "/robots.txt":
            return httpx.Response(404)
        with lock:
            active += 1
            max_active = max(max_active, active)
        try:
            time.sleep(0.15)
            return httpx.Response(200, text=LISTING_HTML)
        finally:
            with lock:
                active -= 1

    fetcher = mock_fetcher(handler, discovery_per_host_concurrency=1)
    threads = [
        threading.Thread(
            target=fetcher.fetch,
            args=("https://mcit.gov.eg/", ["mcit.gov.eg"]),
        )
        for _ in range(3)
    ]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(timeout=3)
    assert max_active == 1


def test_interactive_caps_are_smaller_than_scheduled_caps():
    store = MemoryDiscoveryStore(sources=[SOURCE])
    manual = asyncio.run(run_discovery(
        settings=make_settings(), store=store,
        fetcher=mock_fetcher(site_handler), dry_run=True,
        max_sources=50, max_pages=500,
    ))
    assert manual.deadline_seconds == 75
    assert manual.limits["max_sources"] == 10
    assert manual.limits["max_pages"] == 36
    assert manual.limits["max_candidates_per_source"] == 12
    assert manual.limits["fetch_timeout_seconds"] == 8

    scheduled = asyncio.run(run_discovery(
        settings=make_settings(), store=store,
        fetcher=mock_fetcher(site_handler), dry_run=False,
        trigger_type="scheduled",
    ))
    assert scheduled.deadline_seconds == 600
    # Scheduled cap must cover every enabled source (13 today) in one
    # hourly pass; the old default of 10 cut the sweep short.
    assert scheduled.limits["max_sources"] == 40
    assert scheduled.limits["max_pages"] == 90
    assert scheduled.limits["max_candidates_per_source"] == 40

    # A scheduled dry run is not interactive: it sweeps with scheduled
    # caps/deadline instead of the 7-source/75s admin preview budget.
    scheduled_dry = asyncio.run(run_discovery(
        settings=make_settings(), store=MemoryDiscoveryStore(sources=[SOURCE]),
        fetcher=mock_fetcher(site_handler), dry_run=True,
        trigger_type="scheduled",
    ))
    assert scheduled_dry.deadline_seconds == 600
    assert scheduled_dry.limits["interactive"] is False
    assert scheduled_dry.limits["max_sources"] == 40



# ------------------------------------------------------------- quality gates

MAHARA_SOURCE = DiscoverySource(
    id="44444444-4444-4444-4444-444444444444",
    slug="mahara-tech-courses",
    name_ar="مهارة-تك",
    name_en="Mahara-Tech",
    provider="ITI Mahara-Tech",
    url="https://maharatech.gov.eg/course/index.php?categoryid=254&lang=ar",
    allowed_domains=["maharatech.gov.eg"],
    enabled=True,
    frequency_hours=72,
)

MAHARA_LISTING_HTML = """
<html><head><title>Mahara-Tech: كل المقررات الدراسية | Mahara-Tech</title></head>
<body>
  <div class="course-card">
    <a href="/course/view.php?id=1247">استعراض الدورة التدريبية</a>
    <h5><a href="/course/view.php?id=1247">الحوسبة الكمية</a></h5>
    <a href="/course/view.php?id=1247"><img alt="الحوسبة الكمية"></a>
  </div>
  <div class="course-card">
    <a href="/course/view.php?id=1246">استعراض الدورة التدريبية</a>
    <h5><a href="/course/view.php?id=1246">الذكاء الاصطناعي</a></h5>
  </div>
  <div class="course-card">
    <a href="/course/view.php?id=1246">استعراض الدورة التدريبية</a>
  </div>
</body></html>
"""

MAHARA_DETAIL_HTML = """
<html><head>
<title>Course: Quantum Computing | Mahara-Tech</title>
<meta property="og:title" content="Course: Quantum Computing | Mahara-Tech">
</head><body>
<nav class="breadcrumb"><a href="/">الرئيسية</a> &gt;
<a href="/course/index.php?categoryid=254">المقررات</a> &gt;
<span>الحوسبة الكمية</span></nav>
<h1 class="coursename">الحوسبة الكمية</h1>
<p>دورة تدريبية في الحوسبة الكمية وتطبيقاتها.</p>
</body></html>
"""


def test_mahara_listing_prefers_real_course_name_over_generic_button():
    items = parse_html_listing(
        MAHARA_LISTING_HTML,
        "https://maharatech.gov.eg/course/index.php?categoryid=254&lang=ar",
    )
    assert [(item.title, item.url) for item in items] == [
        ("الحوسبة الكمية", "https://maharatech.gov.eg/course/view.php?id=1247"),
        ("الذكاء الاصطناعي", "https://maharatech.gov.eg/course/view.php?id=1246"),
    ]


def test_mahara_detail_title_cleaning_and_generic_fallback():
    assert clean_candidate_title(
        "Course: Quantum Computing | Mahara-Tech", provider="ITI Mahara-Tech"
    ) == "Quantum Computing"
    assert is_generic_title("استعراض الدورة التدريبية")
    assert is_generic_title("View course")

    generic_item = RawItem(
        title="استعراض الدورة التدريبية",
        url="https://maharatech.gov.eg/course/view.php?id=1247",
    )
    page = parse_html_page(MAHARA_DETAIL_HTML, generic_item.url)
    draft = build_candidate(
        source=MAHARA_SOURCE, item=generic_item, page=page,
        today=date(2026, 12, 18),
    )
    assert draft.title == "الحوسبة الكمية"
    assert draft.evidence["title_source"] == "detail_course_name"
    assert "generic_title_unresolved" not in draft.warnings

    unresolved = build_candidate(
        source=MAHARA_SOURCE, item=generic_item, page=None,
        today=date(2026, 12, 18),
    )
    assert unresolved.status == "needs_review"
    assert "generic_title_unresolved" in unresolved.warnings
    assert unresolved.evidence["generic_title"] is True


def test_closed_event_news_excluded_unless_future_open_call():
    title = (
        "The National Telecommunication Institute (NTI) concludes the third "
        "and final phase of the Afro-Asian Forum competitions"
    )
    assert is_closed_event_announcement(
        title, "Winners were honoured at the closing ceremony.",
        today=date(2026, 12, 18),
    )
    assert is_closed_event_announcement(
        "اختتام مسابقة البرمجة وتكريم الفائزين", "",
        today=date(2026, 12, 18),
    )
    # A genuinely reopened call with a future explicit deadline survives.
    assert not is_closed_event_announcement(
        "After last year concludes, applications open for the new competition",
        "Apply now. The deadline for applications is December 25, 2099.",
        deadline=date(2099, 12, 25), today=date(2026, 12, 18),
    )


def test_within_run_dedupe_by_url_course_id_and_title():
    items = [
        RawItem("الحوسبة الكمية", "https://maharatech.gov.eg/course/view.php?id=1247&utm_source=x"),
        RawItem("استعراض الدورة التدريبية", "https://maharatech.gov.eg/course/view.php?id=1247"),
        RawItem("الحوسبة الكمية", "https://maharatech.gov.eg/course/view.php?id=9999"),
        RawItem("الذكاء الاصطناعي", "https://maharatech.gov.eg/course/view.php?id=1246"),
    ]
    unique = dedupe_raw_items(items)
    # Same URL/course id dedupes; a distinct course id with the same
    # title is a distinct course and must not be merged away.
    assert [item.title for item in unique] == [
        "الحوسبة الكمية", "الحوسبة الكمية", "الذكاء الاصطناعي",
    ]
    assert [item.url for item in unique][1].endswith("id=9999")


def test_run_filters_closed_and_generic_without_counting_duplicates():
    listing = """
    <html><body>
      <a href="https://maharatech.gov.eg/course/view.php?id=1247">استعراض الدورة التدريبية</a>
      <h5><a href="https://maharatech.gov.eg/course/view.php?id=1247">الحوسبة الكمية</a></h5>
      <a href="https://maharatech.gov.eg/course/view.php?id=1247">استعراض الدورة التدريبية</a>
      <a href="https://maharatech.gov.eg/course/view.php?id=1246">استعراض الدورة التدريبية</a>
      <a href="https://maharatech.gov.eg/news/closing">NTI concludes the final phase of competitions and announces winners</a>
    </body></html>
    """

    def handler(request):
        if request.url.path == "/robots.txt":
            return httpx.Response(404)
        if request.url.path == "/course/index.php":
            return httpx.Response(200, text=listing)
        if request.url.path == "/course/view.php" and request.url.params.get("id") == "1247":
            return httpx.Response(200, text=MAHARA_DETAIL_HTML)
        if request.url.path == "/course/view.php":
            return httpx.Response(
                200,
                text="<html><head><title>View course | Mahara-Tech</title></head>"
                     "<body><h1>View course</h1></body></html>",
            )
        return httpx.Response(404)

    store = MemoryDiscoveryStore(sources=[MAHARA_SOURCE])
    summary = asyncio.run(run_discovery(
        settings=make_settings(), store=store,
        fetcher=mock_fetcher(handler), dry_run=True,
    ))
    assert summary.candidates_found == 1
    assert summary.candidates_created == 1
    assert summary.duplicates == 0
    assert summary.filtered_closed == 1
    assert summary.filtered_generic_title == 1
    assert [c["title"] for c in summary.candidates] == ["الحوسبة الكمية"]
    assert store.candidates == {}


def test_candidate_rank_prefers_open_course_over_general_news():
    course = RawItem(
        title="دورة الذكاء الاصطناعي — التسجيل مفتوح",
        url="https://maharatech.gov.eg/course/view.php?id=1246",
        description="آخر موعد للتقديم 25 ديسمبر 2099",
    )
    news = RawItem(
        title="وزير الاتصالات يلتقي قيادات المعهد لبحث التعاون",
        url="https://maharatech.gov.eg/news/meeting",
        description="اجتماع رسمي عن التدريب",
    )
    assert candidate_rank(course, today=date(2026, 12, 18)) > candidate_rank(
        news, today=date(2026, 12, 18)
    )


# ---------------------------------------------------------------- endpoint

@pytest.fixture()
def discovery_overrides():
    store = MemoryDiscoveryStore(sources=[SOURCE])
    app.dependency_overrides[discovery_store_dependency] = lambda: store
    app.dependency_overrides[discovery_fetcher_dependency] = (
        lambda: mock_fetcher(site_handler)
    )
    yield store
    app.dependency_overrides.pop(discovery_store_dependency, None)
    app.dependency_overrides.pop(discovery_fetcher_dependency, None)


def test_discovery_endpoint_requires_admin(
    client, student_headers, discovery_overrides
):
    response = client.post(
        "/api/v1/admin/discovery/run", json={}, headers=student_headers
    )
    assert response.status_code == 403
    response = client.post("/api/v1/admin/discovery/run", json={})
    assert response.status_code == 401


def test_discovery_endpoint_admin_dry_run_default(
    client, admin_headers, discovery_overrides
):
    store = discovery_overrides
    response = client.post(
        "/api/v1/admin/discovery/run", json={}, headers=admin_headers
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["dry_run"] is True
    assert body["status"] == "completed"
    assert body["candidates_created"] == 1
    assert store.candidates == {}  # dry run wrote nothing
    assert store.opportunity_writes == 0

    response = client.post(
        "/api/v1/admin/discovery/run",
        json={"dry_run": False, "source_slugs": ["mcit-news"]},
        headers=admin_headers,
    )
    assert response.status_code == 200, response.text
    assert len(store.candidates) == 1
    assert store.opportunity_writes == 0


def test_never_responding_fetch_returns_partial_with_fast_candidate():
    fast = DiscoverySource(
        id="22222222-2222-2222-2222-222222222222", slug="fast",
        name_ar="سريع", name_en="Fast", provider="Fast",
        url="https://fast.gov.eg/", allowed_domains=["fast.gov.eg"],
        enabled=True, frequency_hours=12,
    )
    never = DiscoverySource(
        id="33333333-3333-3333-3333-333333333333", slug="never",
        name_ar="معلق", name_en="Never", provider="Never",
        url="https://never.gov.eg/", allowed_domains=["never.gov.eg"],
        enabled=True, frequency_hours=12,
    )

    class NeverFetcher:
        def fetch(self, url, allowed_domains, timeout=None):
            if "never.gov.eg" in url:
                time.sleep(5)  # never responds within the test deadline
            html = (
                DETAIL_HTML if url.endswith("/en/news/1") else LISTING_HTML
            ).replace("mcit.gov.eg", "fast.gov.eg")
            return FetchedPage(url=url, content=html.encode())

    started = time.monotonic()
    summary = asyncio.run(run_discovery(
        settings=make_settings(discovery_timeout_seconds=1),
        store=MemoryDiscoveryStore(sources=[fast, never]),
        fetcher=NeverFetcher(), dry_run=True, deadline_seconds=1,
    ))
    elapsed = time.monotonic() - started
    assert elapsed < 2.5
    assert summary.status == "partial"
    assert summary.timed_out is True
    assert summary.candidates
    assert summary.candidates[0]["title"]
    assert summary.candidates[0]["source_url"].startswith("https://fast.gov.eg/")
    assert any(e["source"] == "never" for e in summary.source_errors)


def test_endpoint_hanging_audit_cannot_extend_hard_deadline(
    client, admin_headers, monkeypatch
):
    from app.core.config import get_settings
    from app.services.repository import get_repository

    store = MemoryDiscoveryStore(sources=[SOURCE])
    app.dependency_overrides[discovery_store_dependency] = lambda: store
    app.dependency_overrides[discovery_fetcher_dependency] = (
        lambda: mock_fetcher(site_handler)
    )
    app.dependency_overrides[get_settings] = lambda: make_settings(
        discovery_interactive_deadline_seconds=1,
        discovery_timeout_seconds=1,
    )
    repository = get_repository(make_settings())
    monkeypatch.setattr(
        repository, "audit", lambda *args, **kwargs: time.sleep(5)
    )
    try:
        started = time.monotonic()
        response = client.post(
            "/api/v1/admin/discovery/run", json={}, headers=admin_headers
        )
        elapsed = time.monotonic() - started
    finally:
        app.dependency_overrides.pop(discovery_store_dependency, None)
        app.dependency_overrides.pop(discovery_fetcher_dependency, None)
        app.dependency_overrides.pop(get_settings, None)
    assert response.status_code == 200, response.text
    assert elapsed < 4
    assert response.json()["audit_warning"]
    assert response.json()["candidates"][0]["title"]


# ------------------------------------------- scheduled sweep completeness

def test_scheduled_run_checks_all_13_due_sources_with_fair_pages():
    sources = [
        _source(f"source-{index}", f"source{index}.example.gov.eg")
        for index in range(13)
    ]
    for source in sources:
        source.frequency_hours = 1

    def handler(request):
        host = request.url.host
        if request.url.path == "/robots.txt":
            return httpx.Response(404)
        if request.url.path == "/":
            links = "".join(
                f'<a href="https://{host}/news/{n}">'
                f"Free training program {n} for university graduates "
                f"apply now</a>"
                for n in range(10)
            )
            return httpx.Response(200, text=f"<html><body>{links}</body></html>")
        return httpx.Response(200, text=DETAIL_HTML)

    summary = asyncio.run(run_discovery(
        settings=make_settings(),
        store=MemoryDiscoveryStore(sources=sources),
        fetcher=mock_fetcher(handler),
        trigger_type="scheduled", dry_run=True,
    ))
    # Every enabled, due source is checked: listing pages are reserved
    # first and detail pages are split fairly, so early sources cannot
    # starve later ones out of the shared page budget.
    assert summary.sources_enabled == 13
    assert summary.sources_due == 13
    assert summary.sources_selected == 13
    assert summary.sources_checked == 13
    assert summary.pages_fetched <= summary.limits["max_pages"]
    assert {r["status"] for r in summary.source_results} == {"checked"}


def test_failed_source_retries_next_hour_not_after_full_frequency():
    now = datetime.now(timezone.utc)
    failed = DiscoverySource(
        **{**SOURCE.__dict__, "frequency_hours": 72,
           "last_checked_at": now - timedelta(hours=2),
           "last_error": "رفض الموقع الطلب (403)",
           "consecutive_failures": 1}
    )
    assert source_is_due(failed, now) is True
    succeeded = DiscoverySource(
        **{**SOURCE.__dict__, "frequency_hours": 72,
           "last_checked_at": now - timedelta(hours=2),
           "last_error": None, "consecutive_failures": 0}
    )
    assert source_is_due(succeeded, now) is False


def test_repeated_failure_alert_and_arabic_error():
    failing = DiscoverySource(
        **{**SOURCE.__dict__,
           "last_checked_at": datetime.now(timezone.utc) - timedelta(hours=2),
           "last_error": "فشل متكرر (2 مرات): رفض الموقع الطلب (403)",
           "consecutive_failures": 2}
    )

    def handler(request):
        if request.url.path == "/robots.txt":
            return httpx.Response(404)
        return httpx.Response(403, text="blocked")

    store = MemoryDiscoveryStore(sources=[failing])
    summary = asyncio.run(run_discovery(
        settings=make_settings(), store=store,
        fetcher=mock_fetcher(handler),
        trigger_type="scheduled", dry_run=False,
    ))
    assert summary.sources_checked == 1
    entry = summary.source_errors[0]
    assert entry["error_code"] == "http_403"
    assert "403" in entry["error_ar"]
    assert entry["consecutive_failures"] == 3
    assert entry["alert"] is True
    assert summary.source_alerts[0]["source"] == "mcit-news"
    assert "تنبيه" in summary.source_alerts[0]["error_ar"]
    assert "403" in summary.error_summary
    # Streak is carried in the existing last_error column (no schema
    # change) and parsed back for the next run.
    assert store.sources[0].consecutive_failures == 3
    assert "فشل متكرر (3 مرات)" in store.sources[0].last_error
    assert classify_source_error("Blocked by robots.txt for x")[0] == "robots_blocked"


# ------------------------------------------------------- candidate quality

def test_quantum_computing_is_science_not_languages_or_ai():
    result = classify(
        "الحوسبة الكمية",
        "دورة تدريبية في الحوسبة الكمية. لغات English الذكاء الاصطناعي "
        "دورات ذات صلة: لغة إنجليزية وذكاء اصطناعي",
    )
    assert result.interests == ["science"]
    assert result.category in {"training", "science_technology"}
    assert "languages" not in result.interests
    assert "ai" not in result.interests


def test_grant_announcements_is_scholarship_not_sports_or_culture():
    result = classify(
        "Grant announcements",
        "Sports and culture sections. Ministry of Youth and Sports. "
        "Arts and culture programs are listed elsewhere on this site.",
    )
    assert result.category == "scholarship"


def test_navigation_text_cleaned_from_description_and_requirements():
    html = """
    <html><head><title>منحة</title>
    <meta name="description" content="الرئيسية | من نحن | منحة تدريبية مجانية لطلاب الجامعات في البرمجة">
    </head><body>
    <header><nav><a href="/">الرئيسية</a><a href="/sports">رياضة</a>
    <a href="/culture">ثقافة</a><a href="/login">تسجيل الدخول</a></nav></header>
    <main><h1>فتح باب التقديم في منحة البرمجة</h1>
    <p>منحة تدريبية مجانية لطلاب الجامعات.</p>
    <p>شروط التقديم: أن يكون المتقدم طالبًا جامعيًا وأن يجتاز اختبار القبول.</p>
    </main>
    <footer><a href="/terms">الشروط والأحكام</a>
    <a href="/privacy">سياسة الخصوصية</a> جميع الحقوق محفوظة</footer>
    </body></html>
    """
    page = parse_html_page(html, "https://mcit.gov.eg/news/grant")
    assert "تسجيل الدخول" not in page.text
    assert "سياسة الخصوصية" not in page.text
    assert "منحة تدريبية مجانية" in page.description
    assert "الرئيسية" not in page.description
    assert all("رياضة" != text for _, text in page.anchors)

    item = RawItem(
        title="فتح باب التقديم في منحة البرمجة",
        url="https://mcit.gov.eg/news/grant",
    )
    draft = build_candidate(
        source=SOURCE, item=item, page=page, today=date(2026, 12, 18)
    )
    assert draft.requirements and "شروط التقديم" in draft.requirements
    assert "الشروط والأحكام" not in draft.requirements
    assert "تسجيل الدخول" not in (draft.description or "")
    assert clean_navigation_text("الرئيسية | اتصل بنا | English") == ""


def test_missing_core_fields_are_highlighted():
    item = RawItem(
        title="فتح باب التقديم في مسابقة البرمجة",
        url="https://mcit.gov.eg/news/5",
        description="مسابقة وطنية في البرمجة.",
    )
    draft = build_candidate(source=SOURCE, item=item, today=date(2026, 12, 18))
    assert "deadline" in draft.missing_fields
    assert "stage" in draft.missing_fields
    assert "grades" in draft.missing_fields
    assert "application_url" in draft.missing_fields
    assert "missing_deadline" in draft.warnings
    assert "الموعد النهائي" in draft.evidence["missing_fields_ar"]
    preview = draft.preview()
    assert preview["missing_fields"] == draft.missing_fields
    assert "المرحلة" in preview["missing_fields_ar"]
    row = draft.to_row(run_id=None, now=datetime.now(timezone.utc))
    assert row["evidence"]["missing_fields"] == draft.missing_fields


def test_old_report_content_filtered():
    from app.services.discovery import is_old_or_report_content, candidate_quality
    assert is_old_or_report_content("الإنجازات التدريبية 2020/2021", "تدريب", today=date(2026,12,19))
    item = RawItem(title="الإنجازات التدريبية 2020/2021", url="https://eehc.gov.eg/x.pdf", description="تقرير تدريب")
    draft = build_candidate(source=SOURCE, item=item, today=date(2026,12,19))
    assert "old_or_report_content" in draft.warnings
    assert draft.status == "expired"
    assert candidate_quality(draft, today=date(2026,12,19))[0] == "قديمة محتملة"


def test_audit_20261219_age_paid_and_faculty_balance():
    from app.services.discovery import classify, extract_constraints

    age = extract_constraints("مسابقة للأطفال من 10 إلى 14 سنة")
    assert (age["age_min"], age["age_max"]) == (10, 14)
    paid = extract_constraints("دورة تدريبية مدفوعة 1000 جنيه، التسجيل مفتوح")
    assert paid["is_free"] is False
    assert paid["price_amount"] == 1000
    eng = classify("تدريب", "لطلاب الفرقة الرابعة هندسة")
    assert eng.tracks == ["engineering"]
    for text, track in (
        ("كلية الطب البيطري", "veterinary_medicine"),
        ("كلية الاقتصاد والعلوم السياسية", "economics_political_science"),
        ("كلية الآداب", "arts"),
        ("كلية التربية", "education"),
        ("كلية الألسن", "languages_translation"),
        ("الفنون التطبيقية", "fine_applied_arts"),
        ("السياحة والفنادق", "tourism_hotels"),
        ("التربية الرياضية", "physical_education"),
    ):
        assert track in classify("منحة جامعية", text).tracks, text


def test_audit_b_deadline_free_age_classify():
    from app.services.discovery import classify, extract_constraints, extract_deadline
    from datetime import date as _d
    assert extract_deadline("تم تمديد آخر موعد للتقديم من 1 فبراير 2027 إلى 1 مارس 2027")[0] == _d(2027, 3, 1)
    assert extract_deadline("التقديم من 1 يناير 2027 حتى 15 فبراير 2027")[0] == _d(2027, 2, 15)
    assert extract_deadline("يستمر المعرض حتى يوم 15 فبراير 2027")[0] is None
    assert extract_deadline("Deadline: 02/15/2027")[0] == _d(2027, 2, 15)
    assert extract_deadline("آخر موعد للتقديم 15 شباط 2027")[0] == _d(2027, 2, 15)
    assert extract_constraints("ليست الدورة مجانية")["is_free"] is False
    assert extract_constraints("Application fee: $50")["price_amount"] == 50
    assert extract_constraints("جائزة قدرها 10000 جنيه ورسوم التسجيل مجانية")["is_free"] is True
    age = extract_constraints("ألا يقل السن عن 18 عاما وألا يزيد السن عن 35 عاما")
    assert (age["age_min"], age["age_max"]) == (18, 35)
    c = classify("منحة", "لطلاب أولى ثانوي وتانية ثانوي")
    assert c.stage == "secondary" and c.grades == ["secondary_1", "secondary_2"]
    assert classify("تحديث بيانات", "طلاب الجامعات").category is None
    assert classify("منحة", "بمحافظة قناة السويس لطلاب الجامعات الفرقة الأولى").governorates == []


def test_audit_b2_stage_appurl_atom_gemini_guards():
    from app.services.discovery import (
        HTMLPage, classify, find_application_url, is_generic_title,
        merge_gemini_payload, parse_rss_atom,
    )
    c = classify("مسابقة", "تنظم الجامعة مسابقة لطلاب الصف الأول الثانوي")
    assert c.stage == "secondary" and c.grades == ["secondary_1"]
    assert is_generic_title("سجل الآن")
    page = HTMLPage(title="", description="", text="", anchors=[
        ("https://example.edu/intro", "مقدمة الدورة"),
        ("https://example.edu/login", "تسجيل الدخول"),
        ("https://forms.gle/abc", "استمارة التقديم"),
    ])
    assert find_application_url(page, ["example.edu"]) == "https://forms.gle/abc"
    feed = """<feed xmlns="http://www.w3.org/2005/Atom"><entry>
    <title>منحة للطلاب</title><link rel="self" href="https://example.edu/feed.xml"/>
    <link rel="alternate" href="https://example.edu/grant"/>
    <summary>قصير</summary></entry></feed>"""
    assert parse_rss_atom(feed, "https://example.edu/")[0].url == "https://example.edu/grant"
