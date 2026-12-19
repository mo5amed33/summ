"""2026-12-19: less filtering, more admin review; safety gates stay."""
from datetime import date
from app.core.config import Settings
from app.services.discovery import (
    DiscoverySource, RawItem, build_candidate, is_relevant,
    listing_lifecycle_block,
)
TODAY = date(2026, 12, 19)
SRC = DiscoverySource(slug="t", name_ar="مصدر", name_en="Source", provider="P",
                      url="https://example.gov.eg/news",
                      allowed_domains=["example.gov.eg"])

def test_borderline_relevance_now_passes():
    assert is_relevant("ملتقى الطلاب", "")          # was score 0
    assert is_relevant("فعالية للطلاب", "ندوة تعريفية")
    assert not is_relevant("وزير يلتقي وفدا", "اجتماع رسمي")

def test_incomplete_candidate_reaches_review_not_filtered():
    item = RawItem(title="ورشة تدريبية للطلاب",
                   url="https://example.gov.eg/a",
                   description="ورشة مجانية للطلاب، التفاصيل قريبا")
    draft = build_candidate(source=SRC, item=item, today=TODAY)
    assert draft.status == "needs_review"  # missing deadline/stage, kept

def test_expired_and_closed_still_blocked():
    assert listing_lifecycle_block(RawItem(
        "منحة للطلاب", "https://example.gov.eg/b",
        "آخر موعد للتقديم 1 فبراير 2026"), today=TODAY) == "deadline_passed"
    assert listing_lifecycle_block(RawItem(
        "انتهى التسجيل في الدورة", "https://example.gov.eg/c"),
        today=TODAY) == "closed_announcement"

def test_paid_never_pending():
    item = RawItem(title="دورة تدريبية مدفوعة للطلاب",
                   url="https://example.gov.eg/d",
                   description="دورة مدفوعة 1000 جنيه لطلاب الجامعات، "
                               "آخر موعد للتقديم 1 مارس 2027")
    draft = build_candidate(source=SRC, item=item, today=TODAY)
    assert draft.is_free is False and draft.status == "needs_review"

def test_previous_year_edition_not_old_blocked():
    assert listing_lifecycle_block(RawItem(
        "مسابقة الابتكار 2025 — فتح باب التقديم",
        "https://example.gov.eg/e",
        "آخر موعد للتقديم 1 مارس 2027"), today=TODAY) is None

def test_caps_raised():
    s = Settings()
    assert s.discovery_max_sources >= 40
    assert s.discovery_max_candidates_per_source >= 40
    assert s.discovery_interactive_max_sources >= 10
    assert s.discovery_interactive_max_candidates_per_source >= 12
