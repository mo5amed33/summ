"""Regression tests for discovery rejection reasons (2026-12-19).

Evidence: live queue was 10/10 candidates stuck on missing deadline;
earlier batches stuck on missing stage/grades/application_url and
unconfirmed free status. Each test is a phrasing that previously
landed in needs_review (or wrongly expired) despite stating the fact.
Controls assert event-end dates and paid offers are NOT upgraded.
"""
from datetime import date

from app.services.discovery import (
    DiscoverySource, HTMLPage, RawItem, build_candidate,
    closed_registration_hits, extract_deadline, parse_html_page,
)

TODAY = date(2026, 12, 19)
SOURCE = DiscoverySource(
    slug="test", name_ar="اختبار", name_en="Test",
    url="https://example.org/news", provider="Example",
    allowed_domains=["example.org"],
)


def candidate(title, body, anchors=(), html=None):
    page = (
        parse_html_page(html, "https://example.org/news/1")
        if html else HTMLPage(title=title, description="", text=body,
                              anchors=list(anchors))
    )
    item = RawItem(title=title, url="https://example.org/news/1",
                   description=body)
    return build_candidate(source=SOURCE, item=item, page=page, today=TODAY)


def test_deadline_phrasings_previously_missed():
    cases = [
        "Submit your application no later than 15 February 2027.",
        "Last date to register: 15 February 2027.",
        "Registration ends 15 February 2027.",
        "Deadline: 2027/02/15.",
        "Applications close on the 15th of February 2027.",
        "آخر أجل للتقديم 15 فبراير 2027.",
        "التقديم في موعد أقصاه 15 فبراير 2027.",
        "يغلق باب التسجيل يوم 15 فبراير 2027.",
    ]
    for text in cases:
        assert extract_deadline(text, today=TODAY)[0] == date(2027, 2, 15), text


def test_future_closes_on_is_not_closed_announcement():
    assert closed_registration_hits(
        "مسابقة", "يغلق باب التسجيل يوم 12 يناير 2027") == []
    draft = candidate(
        "مسابقة لطلاب المدارس",
        "مسابقة مجانية لتلاميذ المرحلة الإعدادية الصف الأول الإعدادي. "
        "يغلق باب التسجيل يوم 12 يناير 2027.")
    assert draft.status == "pending"
    assert draft.deadline == date(2027, 1, 12)


def test_past_closed_still_closed():
    assert closed_registration_hits("انتهى التسجيل في الدورة", "")


def test_stage_phrasings_previously_missed():
    for body, stage in [
        ("Free training for college students. Deadline: 15 February 2027.",
         "university"),
        ("Fully funded scholarship for bachelor's degree students. "
         "Deadline: 15 February 2027.", "university"),
        ("برنامج مجاني لطلاب الكليات. آخر موعد 15 فبراير 2027.",
         "university"),
        ("Free competition for secondary students. "
         "Deadline: 15 February 2027.", "secondary"),
        # "high school students" must not also hit youth via the old
        # bare "school students" keyword (ambiguous_stage data loss).
        ("Free training for high school students, grade 10. "
         "Deadline: 15 February 2027.", "secondary"),
    ]:
        assert candidate("Opportunity", body).stage == stage, body


def test_grade_ranges_and_contextual_numbers():
    draft = candidate(
        "تدريب صيفي مجاني",
        "تدريب مجاني لطلاب الفرقة الأولى حتى الفرقة الرابعة بالجامعة. "
        "آخر موعد 15 فبراير 2027.")
    assert set(draft.grades) == {"year_1", "year_2", "year_3", "year_4"}

    draft = candidate(
        "Summer internship",
        "Free internship for university students in years 1-4. "
        "Deadline: 15 February 2027.")
    assert set(draft.grades) == {"year_1", "year_2", "year_3", "year_4"}

    draft = candidate(
        "Science competition",
        "Free competition for high school students in grades 10-12. "
        "Deadline: 15 February 2027.")
    assert set(draft.grades) == {"secondary_1", "secondary_2", "secondary_3"}

    draft = candidate(
        "Scholarship",
        "Fully funded scholarship for undergraduate students in year 2. "
        "Deadline: 15 February 2027.")
    assert draft.grades == ["year_2"]


def test_postgraduate_is_graduate_grade():
    draft = candidate(
        "Research grant",
        "Fully funded grant for postgraduate students. "
        "Deadline: 15 February 2027.")
    assert draft.stage == "university"
    assert draft.grades == ["graduate"]
    assert draft.status == "pending"


def test_application_url_forms_and_arabic_cues():
    base = ("منحة مجانية لطلاب الفرقة الأولى بالجامعة. "
            "آخر موعد 15 فبراير 2027.")
    draft = candidate("منحة", base,
                      anchors=[("https://form.typeform.com/to/abc",
                                "سجل بياناتك")])
    assert draft.application_url == "https://form.typeform.com/to/abc"

    draft = candidate("منحة", base,
                      anchors=[("https://example.org/join", "احجز مكانك")])
    assert draft.application_url == "https://example.org/join"


def test_free_phrasings_previously_unconfirmed():
    draft = candidate(
        "منحة دراسية",
        "منحة ممولة بالكامل لطلاب الفرقة الأولى بالجامعة. "
        "آخر موعد 15 فبراير 2027.")
    assert draft.is_free is True

    draft = candidate(
        "Training program",
        "Training for year 2 university students at no charge. "
        "Deadline: 15 February 2027.")
    assert draft.is_free is True


def test_json_ld_and_time_deadlines():
    body = "Fully funded scholarship for year 1 undergraduate students."
    html = (
        '<html><head><script type="application/ld+json">'
        '{"@type":"JobPosting","validThrough":"2027-02-15T23:59"}'
        f"</script></head><body><p>{body}</p></body></html>"
    )
    draft = candidate("Scholarship", body, html=html)
    assert draft.deadline == date(2027, 2, 15)
    assert "json-ld" in (draft.evidence["deadline_evidence"] or "")

    body_ar = "منحة مجانية لطلاب الفرقة الأولى بالجامعة."
    html = (
        f"<html><body><p>{body_ar}</p>"
        '<p>آخر موعد للتقديم: <time datetime="2027-02-15">15 فبراير</time></p>'
        "</body></html>"
    )
    draft = candidate("منحة", body_ar, html=html)
    assert draft.deadline == date(2027, 2, 15)


def test_bare_time_date_is_not_deadline():
    body = "منحة مجانية لطلاب الفرقة الأولى بالجامعة."
    html = (
        f"<html><body><p>{body}</p>"
        '<p>نشر في <time datetime="2026-12-01">1 ديسمبر</time></p>'
        "</body></html>"
    )
    assert candidate("منحة", body, html=html).deadline is None


def test_fellowship_and_workshop_categories():
    draft = candidate(
        "Fellowship for graduates",
        "Fully funded fellowship for graduates. "
        "Deadline: 15 February 2027.")
    assert draft.category == "scholarship"
    draft = candidate(
        "ورشة لطلاب الجامعات",
        "ورشة مجانية لطلاب الفرقة الأولى بالجامعة. "
        "آخر موعد 15 فبراير 2027.")
    assert draft.category == "training"


def test_controls_not_upgraded():
    # Event end date is not an application deadline.
    draft = candidate(
        "مؤتمر لطلاب الجامعات",
        "مؤتمر مجاني لطلاب الفرقة الأولى بالجامعة ينتهي يوم 15 فبراير 2027.")
    assert draft.deadline is None
    assert draft.status == "needs_review"

    # Paid stays paid / needs review.
    draft = candidate(
        "دورة لطلاب الجامعات",
        "دورة لطلاب الفرقة الأولى بالجامعة رسومها 500 جنيه. "
        "آخر موعد 15 فبراير 2027.")
    assert draft.is_free is False
    assert draft.status == "needs_review"

    # No grade stated -> still needs review, never guessed.
    draft = candidate(
        "Free training program",
        "Free training for college students. Deadline: 15 February 2027.")
    assert draft.grades == []
    assert draft.status == "needs_review"
