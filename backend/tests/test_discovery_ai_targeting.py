"""AI discovery layer: query expansion, exact targeting first,
inferred targeting with confidence/evidence, source prioritization,
Gemini quote verification. No publishing anywhere."""
from datetime import date, datetime, timezone

from app.services.discovery import (
    CandidateDraft, DiscoverySource, RawItem, build_candidate,
    build_gemini_prompt, candidate_quality, candidate_rank,
    expand_query_terms, gemini_priority, infer_targeting,
    merge_gemini_payload, parse_gemini_json, relevance_score,
    source_priority_score, source_selection_key, targeting_label,
    targeting_score,
)

TODAY = date(2026, 12, 19)


def test_query_expansion_matches_morphology_and_english():
    found = expand_query_terms("دورات تأهيلية مجانية للخريجين")
    assert "training" in found and "free" in found
    assert "student_audience" in found
    assert "scholarship" in expand_query_terms("Fully funded fellowship call")
    # Expansion lifts relevance of a phrasing exact keywords missed.
    score, hits = relevance_score("برنامج تأهيلي للخريجين، التسجيل متاح")
    assert score >= 2 and "query_expansion" in hits


def test_targeting_score_exact_segment_dominates():
    exact, parts = targeting_score(
        stage="university", grades=["year_1"],
        education_systems=["public_university"], tracks=["engineering"],
        governorates=["الدقهلية"])
    assert exact == 100 and parts["stage"] == 30
    generic, _ = targeting_score(stage="university")
    assert generic == 30
    # Narrow grades beat "all years".
    narrow, _ = targeting_score(stage="university", grades=["year_2"])
    broad, _ = targeting_score(
        stage="university",
        grades=["year_1", "year_2", "year_3", "year_4", "year_5", "year_6"])
    assert narrow > broad
    assert targeting_label(90) == "استهداف دقيق جدًا"


def test_infer_teacher_scholarship_means_education_graduates():
    inferred = infer_targeting("منحة المعلمين 2027")
    assert inferred["stage"] == "university"
    assert inferred["grades"] == ["graduate"]
    assert inferred["tracks"] == ["education"]
    assert inferred["confidence"] >= 80
    assert inferred["evidence"][0]["cue"] == "منحة المعلمين"
    assert "تربية" in inferred["evidence"][0]["reason_ar"]


def test_inference_from_provider_and_context():
    by_provider = infer_targeting("برنامج تدريبي", "كلية الهندسة")
    assert by_provider["tracks"] == ["engineering"]
    fresh = infer_targeting("فرص عمل", None, "مطلوب حديثي التخرج")
    assert fresh["grades"] == ["graduate"]
    assert infer_targeting("وزير يتفقد مشروعا") == {}


def test_inference_never_writes_explicit_targeting():
    source = DiscoverySource(
        slug="news", name_ar="أخبار", name_en="News", provider="News",
        url="https://example.com/", enabled=True)
    item = RawItem(
        title="منحة المعلمين 2027 فتح باب التقديم",
        url="https://example.com/a",
        description="أعلنت الجهة فتح باب التقديم للمنحة مجانا "
                    "حتى آخر موعد للتقديم 31 يناير 2027.")
    draft = build_candidate(source=source, item=item, today=TODAY)
    # Isolation fields stay explicit-only: inference is evidence.
    assert draft.evidence["inferred_targeting"]["tracks"] == ["education"]
    if draft.stage is None:
        assert "targeting_inferred_unverified" in draft.warnings
    assert draft.status in {"needs_review", "pending", "expired"}


def test_candidate_rank_targeting_beats_generic_news():
    targeted = RawItem(
        title="تدريب طلاب كلية الهندسة الفرقة الأولى فتح باب التقديم",
        url="https://mcit.gov.eg/a")
    news = RawItem(title="وزير التعليم يتفقد المدارس",
                   url="https://youm7.com/a")
    assert candidate_rank(targeted, today=TODAY) > \
        candidate_rank(news, today=TODAY) + 10


def test_candidate_quality_exact_targeting_first():
    base = dict(title="تدريب", source_url="https://x.gov.eg/a",
                provider="X", description="وصف طويل " * 20,
                category="training", deadline=date(2027, 1, 31),
                is_free=True, confidence=70, status="pending")
    exact = CandidateDraft(**base, stage="university", grades=["year_1"],
                           tracks=["engineering"],
                           governorates=["الدقهلية"])
    generic = CandidateDraft(**base, stage="university",
                             grades=["year_1", "year_2", "year_3"])
    assert candidate_quality(exact, today=TODAY)[1] > \
        candidate_quality(generic, today=TODAY)[1]


def test_source_priority_official_over_news_and_failures_sink():
    official = DiscoverySource(
        slug="mcit", name_ar="", name_en="", provider="",
        url="https://mcit.gov.eg/x", parser_type="rss")
    news = DiscoverySource(
        slug="youm7-news", name_ar="اليوم السابع", name_en="", provider="",
        url="https://youm7.com/", consecutive_failures=3)
    assert source_priority_score(official)[0] > \
        source_priority_score(news)[0] + 40
    started = datetime(2026, 12, 19, tzinfo=timezone.utc)
    ordered = sorted([news, official],
                     key=lambda s: source_selection_key(s, started))
    assert ordered[0].slug == "mcit"


def _draft(**kw):
    base = dict(
        title="تدريب صيفي", source_url="https://x.gov.eg/a",
        provider="X", description="وصف " * 30, category="training",
        status="needs_review", confidence=60,
        raw_excerpt="تدريب صيفي لطلاب كلية الهندسة الفرقة الثانية "
                    "بمحافظة الدقهلية، آخر موعد للتقديم 31 يناير 2027",
        warnings=["stage_not_explicit"])
    base.update(kw)
    return CandidateDraft(**base)


def test_gemini_prompt_targeting_first_with_quotes():
    prompt = build_gemini_prompt(_draft())
    assert "TARGETING IS THE TOP PRIORITY" in prompt
    assert "evidence_quotes" in prompt
    assert "is_student_opportunity" in prompt


def test_gemini_verified_quote_rescues_targeting():
    draft = _draft()
    payload = parse_gemini_json(
        '{"stage":"university","grades":["year_2"],'
        '"tracks":["engineering"],"governorates":["الدقهلية"],'
        '"evidence_quotes":{"stage":"لطلاب كلية الهندسة الفرقة الثانية",'
        '"tracks":"كلية الهندسة"}}')
    merged = merge_gemini_payload(draft, payload)
    assert merged.stage == "university"
    assert "engineering" in merged.tracks
    assert merged.evidence["gemini_verified_quotes"]
    assert merged.evidence["targeting_score"] >= 65


def test_gemini_fabricated_quote_rejected():
    draft = _draft(raw_excerpt="إعلان عام عن فعالية ثقافية")
    payload = parse_gemini_json(
        '{"stage":"university","tracks":["medicine"],'
        '"evidence_quotes":{"stage":"لطلاب كلية الطب الفرقة الأولى"}}')
    merged = merge_gemini_payload(draft, payload)
    assert merged.stage is None
    assert merged.tracks == []
    assert not merged.evidence["gemini_verified_quotes"]


def test_gemini_not_opportunity_verdict_demotes_never_deletes():
    draft = _draft(status="pending", stage="university",
                   grades=["year_1"], deadline=date(2027, 1, 31),
                   is_free=True)
    merged = merge_gemini_payload(
        draft, {"is_student_opportunity": False})
    assert merged.status == "needs_review"
    assert "ai_not_student_opportunity" in merged.warnings


def test_gemini_priority_spends_on_targeting_gaps():
    missing = _draft(missing_fields=["stage", "grades", "deadline"],
                     evidence={"relevance_score": 8,
                               "inferred_targeting": {"confidence": 85}})
    complete = _draft(stage="university", grades=["year_1"],
                      tracks=["engineering"],
                      missing_fields=["deadline"],
                      evidence={"relevance_score": 8})
    assert gemini_priority(missing, today=TODAY)[0] > \
        gemini_priority(complete, today=TODAY)[0]


def test_deadline_search_thorough_routes():
    from app.services.discovery import search_deadline_thoroughly
    d, _e, m = search_deadline_thoroughly(
        "يستمر التقديم حتى يوم 15 فبراير 2027", today=TODAY)
    assert (str(d), m) == ("2027-02-15", "explicit_cued")
    d, _e, m = search_deadline_thoroughly(
        "آخر موعد للتقديم خلال أسبوعين من الآن", today=TODAY)
    assert (str(d), m) == ("2027-01-02", "relative_window")
    d, _e, m = search_deadline_thoroughly(
        "آخر موعد للتسجيل 15 فبراير", today=TODAY)
    assert (str(d), m) == ("2027-02-15", "cued_no_year")
    # Bare event date is never a deadline.
    assert search_deadline_thoroughly(
        "يقام المؤتمر يوم 15 فبراير 2027", today=TODAY)[0] is None


def test_no_deadline_stays_needs_review_unset_with_verified_link():
    source = DiscoverySource(
        slug="mcit", name_ar="", name_en="", provider="MCIT",
        url="https://mcit.gov.eg/", enabled=True,
        allowed_domains=["mcit.gov.eg"])
    item = RawItem(
        title="تدريب طلاب كلية الهندسة الفرقة الأولى",
        url="https://mcit.gov.eg/news/1",
        description="فتح باب التقديم لتدريب مجاني لطلاب كلية الهندسة "
                    "الفرقة الأولى بمحافظة الدقهلية بدون ذكر موعد.")
    draft = build_candidate(source=source, item=item, today=TODAY)
    assert draft.deadline is None
    assert draft.status == "needs_review"
    assert "deadline_unset_admin" in draft.warnings
    assert draft.evidence["deadline_status_ar"] == "موعد لم يحدد"
    assert draft.evidence["verified_application_url"] == \
        "https://mcit.gov.eg/news/1"
    assert candidate_quality(draft, today=TODAY)[0] == "موعد لم يحدد"
