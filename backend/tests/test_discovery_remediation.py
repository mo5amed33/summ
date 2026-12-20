"""Remediation regressions (audit B remaining): lifecycle pre-filter,
annual editions, dedupe confidence, category precedence, evidence
scoping, snapshot caps, parser edges, Gemini cost controls."""

from __future__ import annotations

import asyncio
from datetime import date

import httpx

from app.core.config import Settings
from app.services.discovery import (
    CandidateDraft,
    DiscoveryFetcher,
    DiscoverySource,
    HTMLPage,
    MemoryDiscoveryStore,
    RawItem,
    SupabaseDiscoveryStore,
    build_candidate,
    classify,
    dedupe_raw_items,
    explicit_grades,
    extract_constraints,
    extract_deadline,
    find_application_url,
    find_duplicate,
    find_tombstone,
    gemini_priority,
    is_generic_title,
    is_relevant,
    listing_lifecycle_block,
    merge_gemini_payload,
    normalize_url,
    parse_gemini_json,
    post_gemini_filter,
    pre_gemini_gate,
    stable_dedupe_keys,
    parse_rss_atom,
    parse_sitemap,
    run_discovery,
    structured_excerpt,
    utcnow,
)

SOURCE = DiscoverySource(
    id="11111111-1111-1111-1111-111111111111",
    slug="mcit-news", name_ar="وزارة الاتصالات", name_en="MCIT",
    provider="MCIT", url="https://mcit.gov.eg/",
    allowed_domains=["mcit.gov.eg"], enabled=True, frequency_hours=12,
)
TODAY = date(2026, 12, 19)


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


# ---------------------------------------------------------- lifecycle

def test_lifecycle_prefilter_blocks_expired_and_closed_before_detail():
    assert listing_lifecycle_block(
        RawItem("منحة للطلاب", "https://mcit.gov.eg/a",
                "آخر موعد للتقديم 1 فبراير 2026"), today=TODAY,
    ) == "deadline_passed"
    assert listing_lifecycle_block(
        RawItem("انتهى التسجيل في الدورة التدريبية", "https://mcit.gov.eg/b"),
        today=TODAY,
    ) == "closed_announcement"
    # Reopened annual edition survives.
    assert listing_lifecycle_block(
        RawItem("فتح باب التقديم في منحة التميز 2027",
                "https://mcit.gov.eg/c",
                "آخر موعد للتقديم 1 فبراير 2027"), today=TODAY,
    ) is None

    fetched: list[str] = []
    listing = """
    <html><body>
    <a href="/old">منحة قديمة للطلاب آخر موعد للتقديم 1 فبراير 2026</a>
    <a href="/closed">انتهى التسجيل في مسابقة البرمجة للطلاب</a>
    <a href="/open">فتح باب التقديم في مسابقة البرمجة للطلاب</a>
    </body></html>"""

    def handler(request):
        fetched.append(request.url.path)
        if request.url.path == "/robots.txt":
            return httpx.Response(404)
        if request.url.path == "/":
            return httpx.Response(200, text=listing)
        return httpx.Response(200, text=(
            "<html><head><title>مسابقة</title></head><body>"
            "<h1>فتح باب التقديم في مسابقة البرمجة للطلاب</h1>"
            "<p>مسابقة مجانية للطلاب.</p></body></html>"
        ))

    store = MemoryDiscoveryStore(sources=[SOURCE])
    summary = asyncio.run(run_discovery(
        settings=_settings(), store=store, fetcher=_fetcher(handler),
        dry_run=True,
    ))
    assert "/old" not in fetched and "/closed" not in fetched
    assert "/open" in fetched
    assert summary.filtered_closed == 2
    assert summary.candidates_found == 1


# ------------------------------------------------- editions / dedupe

def test_annual_edition_not_duplicate_or_tombstoned():
    draft = CandidateDraft(
        title="منحة التميز 2027", provider="MCIT",
        source_url="https://mcit.gov.eg/grant",
        deadline=date(2027, 2, 1), fingerprint="new",
    )
    old_opp = {
        "id": "1", "title": "منحة التميز 2026", "provider": "MCIT",
        "source_url": "https://mcit.gov.eg/grant",
        "deadline": "2026-02-01", "status": "published",
    }
    assert find_duplicate(
        draft, candidates=[], opportunities=[old_opp], today=TODAY
    ) is None
    # Same edition still duplicates.
    same = CandidateDraft(
        title="منحة التميز 2026", provider="MCIT",
        source_url="https://mcit.gov.eg/grant",
        deadline=date(2026, 2, 1), fingerprint="same",
    )
    assert find_duplicate(
        same, candidates=[], opportunities=[old_opp],
        today=date(2026, 1, 1),
    )["match"] == "stable_dedupe_key"
    # Tombstone from a previous cycle does not block the new edition,
    # but a recent rejection does.
    tomb = [{
        "fingerprint": "old", "title": "منحة التميز", "provider": "MCIT",
        "source_url": "https://mcit.gov.eg/grant",
        "created_at": "2025-12-01T00:00:00Z",
    }]
    plain = CandidateDraft(
        title="منحة التميز", provider="MCIT",
        source_url="https://mcit.gov.eg/grant",
        deadline=date(2027, 2, 1), fingerprint="new2",
    )
    assert find_tombstone(plain, tomb, today=TODAY) is None
    recent = [{**tomb[0], "created_at": "2026-12-01T00:00:00Z"}]
    assert find_tombstone(plain, recent, today=TODAY)["match"] == "stable_dedupe_key"


def test_distinct_same_title_courses_and_url_normalization():
    items = [
        RawItem("الحوسبة الكمية",
                "https://www.maharatech.gov.eg/course/view.php?id=1&sessionid=x"),
        RawItem("الحوسبة الكمية",
                "https://maharatech.gov.eg/course/view.php?id=2"),
        RawItem("الحوسبة الكمية",
                "https://maharatech.gov.eg/course/view.php?id=1&utm_source=y"),
    ]
    assert len(dedupe_raw_items(items)) == 2
    assert normalize_url(
        "https://www.example.edu/index.html?phpsessid=9&a=1"
    ) == "https://example.edu/?a=1"
    draft = CandidateDraft(
        title="الحوسبة الكمية", provider="ITI",
        source_url="https://maharatech.gov.eg/course/view.php?id=2",
        fingerprint="b",
    )
    row = {
        "id": "1", "title": "الحوسبة الكمية", "provider": "ITI",
        "source_url": "https://maharatech.gov.eg/course/view.php?id=1",
        "deadline": None, "status": "pending", "fingerprint": "a",
    }
    assert find_duplicate(
        draft, candidates=[row], opportunities=[], today=TODAY
    ) is None


# ------------------------------------------- category / contamination

def test_category_precedence_training_over_topic():
    assert classify("دورة لغة إنجليزية مجانية", "").category == "training"
    assert classify("تدريب رياضي للطلاب", "").category == "training"
    assert classify("مسابقة رسم للطلاب", "").category == "competition"
    assert classify("منحة تدريبية", "").category == "scholarship"
    assert classify("تدريب على كتابة المنح", "").category == "training"


def test_whole_body_contamination_scoped_out():
    body = (
        "تدريب صيفي مجاني للطلاب. "
        + "نص عام عن تاريخ المؤسسة وأنشطتها المختلفة. " * 60
        + "يشترط أن يكون المتقدم من طلاب الفرقة الثانية بكلية الهندسة. "
          "آخر موعد للتقديم 1 مارس 2027. "
          "فرص ذات صلة: منحة لطلاب الصف الأول الثانوي رسوم التقديم "
          "500 جنيه والسن من 10 إلى 12 سنة وآخر موعد 1 يناير 2026."
    )
    item = RawItem(
        title="فتح باب التقديم في التدريب الصيفي",
        url="https://mcit.gov.eg/news/9", description=body,
    )
    draft = build_candidate(source=SOURCE, item=item, today=TODAY)
    assert draft.stage == "university"
    assert draft.grades == ["year_2"]
    assert draft.tracks == ["engineering"]
    assert draft.deadline == date(2027, 3, 1)
    assert draft.is_free is True
    assert draft.price_amount is None
    assert draft.age_min is None
    excerpt = structured_excerpt(item.title, None, body, cap=4000)
    assert len(excerpt) <= 4000
    assert "1 مارس 2027" in excerpt
    assert "500 جنيه" not in excerpt


# ------------------------------------------------------ snapshot caps

def test_supabase_snapshot_paginates_past_old_caps():
    requests: list[httpx.Request] = []

    def handler(request):
        requests.append(request)
        offset = int(request.url.params.get("offset", "0"))
        limit = int(request.url.params.get("limit", "1000"))
        total = 2500
        rows = [
            {"id": str(i), "title": "t", "fingerprint": f"fp{i}"}
            for i in range(offset, min(offset + limit, total))
        ]
        return httpx.Response(200, json=rows)

    settings = _settings()
    settings.supabase_url = "https://example.supabase.co"
    settings.supabase_service_role_key = "service-key"
    store = SupabaseDiscoveryStore(
        settings, transport=httpx.MockTransport(handler)
    )
    rows = store.list_candidates_for_dedupe(limit=5000)
    assert len(rows) == 2500
    # The final short page (500) is ambiguous — end of data or a
    # server page-size cap — so one probe at offset 2500 confirms
    # completion instead of silently truncating (P-6).
    assert [r.url.params["offset"] for r in requests] == [
        "0", "1000", "2000", "2500",
    ]
    assert "content_hash" in requests[0].url.params["select"]


# --------------------------------------------------------- parser edges

def test_parser_regressions_deadline_free_age_academic_generic():
    assert extract_deadline("يغلق التسجيل في 1 مارس 2027")[0] == date(2027, 3, 1)
    assert extract_deadline(
        "Applications must be submitted by March 1, 2027"
    )[0] == date(2027, 3, 1)
    assert is_relevant("فرص تدريبية للطلاب")
    assert extract_constraints("Free admission, no cost")["is_free"] is True
    assert extract_constraints("إعفاء من الرسوم للطلاب")["is_free"] is True
    age = extract_constraints("الفئة العمرية 18-25")
    assert (age["age_min"], age["age_max"]) == (18, 25)
    assert extract_constraints("لمن هم فوق 18 عامًا")["age_min"] == 18
    assert explicit_grades("لطلاب أولى جامعة")[0] == ["year_1"]
    assert is_generic_title("اضغط هنا")
    assert is_generic_title("Click here")
    page = HTMLPage(title="", description="", text="", anchors=[
        ("https://docs.google.com/document/d/x", "استمارة التقديم"),
        ("https://docs.google.com/forms/d/e/x/viewform", "اضغط هنا"),
    ])
    assert find_application_url(page, ["example.edu"]) == \
        "https://docs.google.com/forms/d/e/x/viewform"


def test_feed_and_sitemap_dates_and_opaque_guid():
    rss = """<rss><channel>
    <item><title>منحة للطلاب</title><guid isPermaLink="false">abc</guid>
    <description>وصف</description></item>
    <item><title>تدريب مجاني للطلاب</title>
    <link>https://mcit.gov.eg/t</link><description>وصف طويل للتدريب</description>
    <pubDate>Wed, 17 Dec 2026 10:00:00 GMT</pubDate></item>
    </channel></rss>"""
    items = parse_rss_atom(rss, "https://mcit.gov.eg/feed")
    assert len(items) == 1
    assert items[0].published_at == date(2026, 12, 17)
    sitemap = """<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
    <url><loc>https://mcit.gov.eg/grant-2027</loc>
    <lastmod>2026-12-01</lastmod></url></urlset>"""
    items = parse_sitemap(sitemap, "https://mcit.gov.eg/sitemap.xml")
    assert items[0].published_at == date(2026, 12, 1)


def test_sitemap_thin_item_fetches_detail():
    source = DiscoverySource(
        slug="sitemap-src", name_ar="مصدر", name_en="S", provider="MCIT",
        url="https://mcit.gov.eg/sitemap.xml",
        allowed_domains=["mcit.gov.eg"], enabled=True,
        parser_type="sitemap",
    )

    def handler(request):
        if request.url.path == "/robots.txt":
            return httpx.Response(404)
        if request.url.path == "/sitemap.xml":
            return httpx.Response(200, text=(
                '<urlset xmlns="http://www.sitemaps.org/schemas/'
                'sitemap/0.9"><url><loc>https://mcit.gov.eg/'
                "programming-competition</loc></url></urlset>"
            ))
        return httpx.Response(200, text=(
            "<html><head><title>مسابقة البرمجة</title></head><body>"
            "<h1>فتح باب التقديم في مسابقة البرمجة للطلاب</h1>"
            "<p>مسابقة مجانية لطلاب الجامعات الفرقة الأولى. "
            "آخر موعد للتقديم 1 مارس 2027.</p></body></html>"
        ))

    store = MemoryDiscoveryStore(sources=[source])
    summary = asyncio.run(run_discovery(
        settings=_settings(), store=store, fetcher=_fetcher(handler),
        dry_run=True,
    ))
    assert summary.candidates_found == 1
    assert "مسابقة البرمجة" in summary.candidates[0]["title"]
    assert summary.pages_fetched == 2


# ------------------------------------------------------------ Gemini

def test_gemini_payload_validation_and_priority():
    # Strict JSON: unknown keys, wrong types, or impossible dates
    # reject the whole payload instead of salvaging model fields.
    assert parse_gemini_json(
        '{"category":"training","title":"x","url":"https://evil",'
        '"grades":["year_1",3],"deadline":"2027-13-01","stage":5}'
    ) is None
    assert parse_gemini_json(
        'Here is JSON: {"category":"training"}'
    ) is None
    assert parse_gemini_json(
        '{"stage":"university","grades":["secondary_1","secondary_1"]}'
    ) is None
    assert parse_gemini_json(
        '{"category":"training","grades":["year_1"],'
        '"deadline":"2027-03-01"}'
    ) == {
        "category": "training", "grades": ["year_1"],
        "deadline": "2027-03-01",
    }
    weak = CandidateDraft(
        title="دورة", source_url="https://mcit.gov.eg/x",
        status="needs_review", confidence=10,
        missing_fields=["stage", "grades", "deadline"],
        warnings=["low_relevance"],
    )
    assert gemini_priority(weak, today=TODAY)[1] == "pre_gemini_keyword"
    assert weak.evidence["pre_gemini_gate"]["reason"] == "keyword"
    deterministic_only = CandidateDraft(
        title="مسابقة البرمجة للطلاب", source_url="https://mcit.gov.eg/y",
        status="needs_review", confidence=80, category="competition",
        stage="university", grades=["year_1"], deadline=date(2027, 3, 1),
        missing_fields=["free_confirmation"],
        warnings=["free_not_confirmed"],
    )
    assert gemini_priority(deterministic_only, today=TODAY)[1] == \
        "deterministic_only_gap"


def test_gemini_never_called_on_dry_run():
    listing = ('<html><body><a href="/news/5">'
               "فتح باب التقديم في مسابقة البرمجة للطلاب</a></body></html>")
    detail = ("<html><head><title>مسابقة</title></head><body>"
              "<h1>فتح باب التقديم في مسابقة البرمجة للطلاب</h1>"
              "<p>مسابقة وطنية في البرمجة.</p></body></html>")

    def handler(request):
        if request.url.path == "/robots.txt":
            return httpx.Response(404)
        return httpx.Response(
            200, text=listing if request.url.path == "/" else detail
        )

    calls: list = []

    async def enrich(draft):
        calls.append(draft.title)
        return draft

    store = MemoryDiscoveryStore(sources=[SOURCE])
    summary = asyncio.run(run_discovery(
        settings=_settings(), store=store, fetcher=_fetcher(handler),
        dry_run=True, enricher=enrich,
    ))
    assert calls == []
    assert summary.gemini_used == 0
    assert store.gemini_usage == []
    assert summary.candidates[0]["evidence"]["gemini_skipped_reason"] == \
        "dry_run"


def test_gemini_unchanged_skipped_changed_reenriched():
    listing = ('<html><body><a href="/news/5">'
               "فتح باب التقديم في مسابقة البرمجة للطلاب</a></body></html>")
    state = {"detail": (
        "<html><head><title>مسابقة</title></head><body>"
        "<h1>فتح باب التقديم في مسابقة البرمجة للطلاب</h1>"
        "<p>مسابقة وطنية في البرمجة للطلاب المتميزين في مصر.</p>"
        "</body></html>"
    )}

    def handler(request):
        if request.url.path == "/robots.txt":
            return httpx.Response(404)
        return httpx.Response(
            200,
            text=listing if request.url.path == "/" else state["detail"],
        )

    calls: list = []

    async def enrich(draft):
        calls.append(draft.content_hash)
        return draft

    store = MemoryDiscoveryStore(sources=[SOURCE])
    settings = _settings()
    for _ in range(2):
        asyncio.run(run_discovery(
            settings=settings, store=store,
            fetcher=_fetcher(handler, settings),
            dry_run=False, enricher=enrich,
        ))
    assert len(calls) == 1  # unchanged rediscovery: no second spend
    state["detail"] = state["detail"].replace(
        "المتميزين في مصر", "المتميزين في جميع المحافظات المصرية"
    )
    asyncio.run(run_discovery(
        settings=settings, store=store,
        fetcher=_fetcher(handler, settings),
        dry_run=False, enricher=enrich,
    ))
    assert len(calls) == 2  # changed content may re-enrich once
    assert len(store.candidates) == 1


def test_gemini_json_mode_and_output_cap():
    from app.services.gemini import generate_grounded_answer

    captured: dict = {}

    def handler(request):
        import json as _json
        captured.update(_json.loads(request.content))
        return httpx.Response(200, json={
            "candidates": [{"content": {"parts": [{"text": "{}"}]}}],
            "usageMetadata": {"totalTokenCount": 3},
        })

    settings = _settings()
    settings.gemini_max_output_tokens = 700
    result = asyncio.run(generate_grounded_answer(
        settings, "classify",
        transport=httpx.MockTransport(handler),
        json_response=True, max_output_tokens=512, temperature=0.0,
    ))
    assert result.answer == "{}"
    config = captured["generationConfig"]
    assert config["responseMimeType"] == "application/json"
    assert config["maxOutputTokens"] == 512
    assert config["temperature"] == 0.0


def test_pre_gemini_date_gate_and_post_gemini_filter():
    stale = CandidateDraft(
        title="فتح باب التقديم في مسابقة البرمجة للطلاب",
        source_url="https://mcit.gov.eg/old-call",
        status="needs_review", confidence=60,
        missing_fields=["stage", "grades", "deadline"],
        evidence={
            "relevance_score": 12,
            "published_at": "2023-01-01",
            "open_call_hits": [],
        },
    )
    gate = pre_gemini_gate(stale, today=TODAY)
    assert gate["eligible"] is False and gate["reason"] == "date"
    assert gemini_priority(stale, today=TODAY)[1] == "pre_gemini_date"

    inconsistent = CandidateDraft(
        title="مسابقة البرمجة للطلاب",
        source_url="https://mcit.gov.eg/call",
        status="pending", category="competition",
        stage="university", grades=["secondary_1"],
        tracks=["engineering"], deadline=date(2026, 1, 1),
        is_free=True,
    )
    filtered = post_gemini_filter(inconsistent, today=TODAY)
    assert filtered.grades == []  # year must belong to stage
    assert filtered.status == "expired"  # past deadline always wins
    assert filtered.evidence["post_gemini_filter"]["auto_published"] is False

    merged = merge_gemini_payload(
        CandidateDraft(
            title="مسابقة البرمجة لطلاب كلية الهندسة الفرقة الأولى",
            source_url="https://mcit.gov.eg/call-2",
            status="approved",
            raw_excerpt=(
                "مسابقة البرمجة لطلاب كلية الهندسة الفرقة الأولى، "
                "آخر موعد للتقديم 2027-03-01، مجانًا"
            ),
            is_free=True,
        ),
        {
            "stage": "university", "grades": ["year_1"],
            "tracks": ["engineering"], "category": "competition",
            "deadline": "2027-03-01",
            "evidence_quotes": {
                "stage": "لطلاب كلية الهندسة الفرقة الأولى"
            },
        },
    )
    # Even a (hypothetical) approved input is clamped to admin queue.
    assert merged.status in {"pending", "needs_review"}
    assert merged.evidence["post_gemini_filter"][
        "admin_review_required"] is True


def test_stable_dedupe_key_survives_deadline_and_application_edits():
    before = stable_dedupe_keys(
        title="مسابقة البرمجة الوطنية للطلاب",
        provider="MCIT",
        source_url="https://mcit.gov.eg/news/42?utm_source=x",
        application_url=None,
    )
    after = stable_dedupe_keys(
        title="مسابقة البرمجة الوطنية للطلاب",
        provider="MCIT",
        source_url="https://mcit.gov.eg/news/42",
        application_url="https://mcit.gov.eg/apply/42",
    )
    assert set(before) & set(after)

    draft = CandidateDraft(
        title="مسابقة البرمجة الوطنية للطلاب",
        provider="MCIT",
        source_url="https://mcit.gov.eg/news/42",
        application_url="https://mcit.gov.eg/apply/42",
        deadline=date(2027, 3, 1),
        fingerprint="new-fingerprint-after-deadline",
    )
    existing = [{
        "id": "candidate-1", "status": "needs_review",
        "title": draft.title, "provider": "MCIT",
        "source_url": "https://mcit.gov.eg/news/42?utm_campaign=y",
        "application_url": None, "deadline": None,
        "fingerprint": "old-fingerprint-before-deadline",
        "evidence": {},
    }]
    duplicate = find_duplicate(
        draft, candidates=existing, opportunities=[], today=TODAY
    )
    assert duplicate["match"] == "stable_dedupe_key"
    tombstone = find_tombstone(draft, existing, today=TODAY)
    assert tombstone["match"] == "stable_dedupe_key"
