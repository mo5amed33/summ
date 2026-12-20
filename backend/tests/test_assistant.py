from datetime import date, timedelta

from app.domain.models import Opportunity, Profile, Stage
from app.services.assistant import (
    clean_answer,
    deterministic_intent_answer,
    isolated_opportunities,
    validate_gemini_answer,
)
from app.services.repository import opportunity_matches_student

TODAY = date(2026, 12, 18)


def profile() -> Profile:
    return Profile(
        id="u1", stage=Stage.university, grade="year_1",
        education_system="national", track="engineering",
        interests=["programming"], onboarding_completed=True,
    )


def opp(id_: str, title: str, days: int, stage: Stage = Stage.university,
        grade: str = "year_1", governorates=None) -> Opportunity:
    return Opportunity(
        id=id_, title=title, provider="جهة رسمية", description="وصف",
        category="training", stage=stage, grades=[grade],
        governorates=governorates or [],
        deadline=TODAY + timedelta(days=days),
        application_url=f"https://example.test/{id_}",
        source_url=f"https://example.test/src-{id_}",
    )


def ask(message: str, visible=None, courses=None):
    return deterministic_intent_answer(
        profile=profile(), visible=visible or [], message=message,
        courses=courses, today=TODAY,
    )


def test_what_is_summ_identity():
    result = ask("عرفني على التطبيق")
    assert "أنا مساعد SUMM" in result["answer"]
    assert "بوصلة" not in result["answer"]


def test_closing_soon_sorted_within_14_days_only_visible():
    visible = [
        opp("far", "فرصة بعيدة", 40),
        opp("soon2", "فرصة بعد عشرة", 10),
        opp("soon1", "فرصة بعد يومين", 2),
        opp("hidden", "فرصة ثانوي مخفية", 1, Stage.secondary, "grade_1"),
    ]
    result = ask("إيه الفرص اللي قربت تقفل؟", visible)
    answer = result["answer"]
    assert answer.index("فرصة بعد يومين") < answer.index("فرصة بعد عشرة")
    assert "فرصة بعيدة" not in answer
    assert "مخفية" not in answer
    assert "فاضل 2 يوم" in answer
    assert [i.id for i in result["referenced"]] == ["soon1", "soon2"]


def test_closing_soon_none_states_nearest():
    result = ask("إيه اللي هيقفل قريب؟", [opp("far", "فرصة بعيدة", 40)])
    assert "مفيش فرصة ظاهرة لك هتقفل خلال 14 يوم" in result["answer"]
    assert "فاضل 40 يوم" in result["answer"]


def test_other_stage_mismatch_explained_not_leaked():
    result = ask("إيه فرص الثانوي؟", [opp("h", "سرية", 3, Stage.secondary, "grade_1")])
    assert "مرحلة الجامعة" in result["answer"]
    assert "سرية" not in result["answer"]


def test_save_reminder_interests_honest():
    assert "لسه مش متاح" in ask("إزاي احفظ فرصة؟")["answer"]
    assert "التذكيرات" in ask("إزاي أعمل تذكير؟")["answer"]
    assert "programming" in ask("إيه اهتماماتي؟")["answer"]


def test_courses_from_user_data():
    result = ask("إيه كورساتي؟", courses=[{"title": "Python", "provider": "IBM", "status": "active"}])
    assert "Python" in result["answer"] and "IBM" in result["answer"]
    assert "معندكش كورسات" in ask("كورساتي", courses=[])["answer"]


def test_open_question_goes_to_model_and_clean_answer():
    assert ask("رشحلي خطة مذاكرة") is None
    assert clean_answer("**أهلا**\n# عنوان\nأنا بوصلة") == "أهلا\nعنوان\nأنا مساعد SUMM"


def test_governorate_filtering_in_visibility_and_assistant():
    items = [
        opp("cairo", "تدريب القاهرة فقط", 30, governorates=["القاهرة"]),
        opp("dakahlia", "تدريب الدقهلية فقط", 30, governorates=["الدقهلية"]),
        opp("nationwide", "تدريب لكل المحافظات", 30),
    ]
    student = profile().model_copy(update={"governorate": "الدقهلية"})
    assert [i.id for i in isolated_opportunities(student, items)] == [
        "dakahlia", "nationwide",
    ]
    # Spelling variant of the same governorate still matches.
    variant = profile().model_copy(update={"governorate": "الدقهليه"})
    assert opportunity_matches_student(items[1], variant)
    # No governorate on the profile: restricted items stay hidden.
    assert [i.id for i in isolated_opportunities(profile(), items)] == [
        "nationwide",
    ]


def _visible_pair():
    return [
        opp("a", "تدريب البرمجة الصيفي", 10),
        opp("b", "مسابقة الروبوتات الوطنية", 20),
    ]


def test_validate_gemini_answer_keeps_grounded_reply():
    visible = _visible_pair()
    answer = (
        "أنصحك تبدأ بده:\n"
        f"- تدريب البرمجة الصيفي (جهة رسمية) — آخر موعد "
        f"{visible[0].deadline.isoformat()} — https://example.test/a"
    )
    result = validate_gemini_answer(answer, visible, today=TODAY)
    assert result is not None
    assert [i.id for i in result["referenced"]] == ["a"]
    assert result["stripped"] == []
    assert "https://example.test/a" in result["answer"]


def test_validate_gemini_answer_strips_invented_link_and_lines():
    visible = _visible_pair()
    answer = (
        f"- تدريب البرمجة الصيفي — آخر موعد {visible[0].deadline.isoformat()}"
        " — https://example.test/a\n"
        "- «منحة وهمية كبيرة للطلاب» — آخر موعد 2027-03-01"
        " — https://evil.test/apply\n"
        "للتفاصيل شوف https://evil.test/more"
    )
    result = validate_gemini_answer(answer, visible, today=TODAY)
    assert result is not None
    assert "وهمية" not in result["answer"]
    assert "evil.test" not in result["answer"]
    assert "2027-03-01" not in result["answer"]
    assert "تدريب البرمجة الصيفي" in result["answer"]
    assert "invented_link" in result["stripped"]


def test_validate_gemini_answer_rejects_fully_invented_reply():
    visible = _visible_pair()
    answer = (
        "دي الفرص المناسبة ليك:\n"
        "- «منحة وهمية كبيرة للطلاب» — آخر موعد 2027-03-01"
        " — https://evil.test/apply"
    )
    assert validate_gemini_answer(answer, visible, today=TODAY) is None


def test_validate_gemini_answer_allows_general_reply():
    visible = _visible_pair()
    answer = (
        "جرب تقرأ «العادات الذرية» وابدأ بعادة صغيرة كل يوم.\n"
        "حط لنفسك مراجعة أسبوعية يوم 2027-01-05 وراجع تقدمك بهدوء."
    )
    result = validate_gemini_answer(answer, visible, today=TODAY)
    assert result is not None
    assert result["answer"] == answer
    assert result["referenced"] == []
    assert result["stripped"] == []


def test_validate_gemini_answer_keeps_general_part_of_mixed_reply():
    visible = _visible_pair()
    answer = (
        "نظم وقتك على جلسات قصيرة وراجع أخطاءك أول بأول عشان تثبت المعلومة.\n"
        "- «منحة وهمية كبيرة للطلاب» — آخر موعد 2027-03-01"
        " — https://evil.test/apply"
    )
    result = validate_gemini_answer(answer, visible, today=TODAY)
    assert result is not None
    assert "نظم وقتك" in result["answer"]
    assert "وهمية" not in result["answer"]
    assert "evil.test" not in result["answer"]


def test_validate_gemini_answer_drops_mismatched_deadline():
    visible = _visible_pair()
    answer = (
        # Real title, but the other opportunity's deadline.
        f"- تدريب البرمجة الصيفي — آخر موعد {visible[1].deadline.isoformat()}\n"
        f"- مسابقة الروبوتات الوطنية — آخر موعد {visible[1].deadline.isoformat()}"
        " — https://example.test/b"
    )
    result = validate_gemini_answer(answer, visible, today=TODAY)
    assert result is not None
    assert "تدريب البرمجة" not in result["answer"]
    assert [i.id for i in result["referenced"]] == ["b"]
    assert "mismatched_date" in result["stripped"]


def test_validate_general_reply_strips_invented_link_but_keeps_answer():
    answer = (
        "اشرح لنفسك الدرس بصوت عالي وبعدين حل أسئلة من غير ما تبص على الحل.\n"
        "مصدر إضافي: https://invented.example/study"
    )
    result = validate_gemini_answer(answer, _visible_pair(), today=TODAY)
    assert result is not None
    assert "اشرح لنفسك" in result["answer"]
    assert "invented.example" not in result["answer"]


def test_validate_drops_unquoted_invented_opportunity_deadline():
    answer = (
        "ابدأ بتجهيز سيرتك الذاتية وراجع متطلبات أي فرصة من مصدرها الرسمي.\n"
        "- منحة وهمية للطلاب — آخر موعد 2027-03-01"
    )
    result = validate_gemini_answer(answer, _visible_pair(), today=TODAY)
    assert result is not None
    assert "سيرتك الذاتية" in result["answer"]
    assert "وهمية" not in result["answer"]
    assert "2027-03-01" not in result["answer"]
