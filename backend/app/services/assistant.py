"""Deterministic SUMM assistant fallback.

Used when Gemini is not configured (no server key yet) or unavailable.
The reply is built *only* from opportunities already isolated for the
student's exact stage/grade/system/track: callers pass the visible list
and this module re-checks every item with
``opportunity_matches_student`` before quoting a title, deadline, or
link, so a repository mistake cannot leak another segment's
opportunities into the answer. The fallback never claims to be AI; the
structured status fields let the UI say plainly that AI is not enabled
yet while still showing the student useful, real data.
"""

from __future__ import annotations

import re
import unicodedata
from datetime import date, timedelta
from typing import Any

from app.core.time import cairo_today
from app.domain.models import Opportunity, Profile, Role
from app.services.repository import opportunity_matches_student

_MAX_REFERENCED = 5

# Words that carry no topical signal in either UI language; a question
# made only of these is a generic "what fits me?" request.
_GENERIC_TOKENS = {
    "ايه", "إيه", "ما", "هي", "هو", "في", "من", "على", "الى", "إلى", "عن",
    "فرص", "فرصة", "الفرص", "مناسبة", "المناسبة", "ليا", "لي", "عندي",
    "متاح", "متاحة", "المتاحة", "جديد", "جديدة", "دلوقتي", "حاليا",
    "حاليا", "اعرض", "عرض", "وريني", "قولي", "عايز", "عاوز", "محتاج",
    "what", "which", "are", "the", "for", "me", "my", "opportunities",
    "opportunity", "available", "suitable", "right", "show", "list",
    "please", "any", "new", "now", "give", "tell",
}

_DIACRITICS = re.compile(r"[\u064b-\u0652\u0640]")


def _normalize(value: str | None) -> str:
    text = unicodedata.normalize("NFKC", value or "")
    text = _DIACRITICS.sub("", text)
    text = (
        text.replace("إ", "ا").replace("أ", "ا").replace("آ", "ا")
        .replace("ى", "ي").replace("ة", "ه")
    )
    return text.casefold()


def _tokens(value: str | None) -> list[str]:
    return [
        token
        for token in re.findall(r"[\w\u0600-\u06ff]+", _normalize(value))
        if len(token) >= 3 and token not in _GENERIC_TOKENS
    ]


def isolated_opportunities(
    profile: Profile, visible: list[Opportunity]
) -> list[Opportunity]:
    """Defense-in-depth exact-segment filter for student-facing replies.

    Student/admin profiles only ever see items matching their exact
    stage+grade (+system/track/governorate when the opportunity
    restricts them), published and not past deadline. Other roles keep
    the repository's organization-scoped list, still dropping
    expired/unpublished rows.
    """
    if profile.role in {Role.student, Role.admin}:
        items = [
            item for item in visible
            if opportunity_matches_student(item, profile)
        ]
    else:
        items = [
            item for item in visible
            if item.status == "published" and item.deadline >= cairo_today()
        ]
    return sorted(items, key=lambda item: (item.deadline, item.title))


def _rank(
    items: list[Opportunity], message: str, interests: list[str]
) -> tuple[list[Opportunity], bool]:
    """Rank by question/interest keyword hits, then nearest deadline.

    Returns (referenced, topical_match). ``topical_match`` is False when
    the question asked about something specific that none of the visible
    opportunities mention; the caller then says so honestly instead of
    presenting unrelated items as the answer.
    """
    query_tokens = _tokens(message)
    interest_tokens = [token for interest in interests for token in _tokens(interest)]

    def score(item: Opportunity) -> int:
        haystack = _normalize(
            f"{item.title} {item.provider} {item.category} {item.description}"
        )
        title = _normalize(item.title)
        total = 0
        for token in query_tokens:
            if token in title:
                total += 3
            elif token in haystack:
                total += 1
        for token in interest_tokens:
            if token in haystack:
                total += 1
        return total

    scored = [(score(item), item) for item in items]
    topical = [item for value, item in scored if value > 0]
    if query_tokens and not any(
        any(
            token in _normalize(
                f"{item.title} {item.provider} {item.category} {item.description}"
            )
            for token in query_tokens
        )
        for item in items
    ):
        # Specific question, no visible opportunity mentions it: still
        # show the nearest-deadline visible items, clearly labelled as
        # "what is visible to you", not as an answer to the question.
        return items[:_MAX_REFERENCED], False
    ranked = sorted(
        scored, key=lambda pair: (-pair[0], pair[1].deadline, pair[1].title)
    )
    chosen = [item for _, item in ranked[:_MAX_REFERENCED]]
    return chosen, bool(topical) or not query_tokens


def _opportunity_line(item: Opportunity, language: str) -> str:
    deadline = item.deadline.isoformat()
    link = item.application_url or item.source_url
    if language == "en":
        line = f"- {item.title} ({item.provider}) — deadline {deadline}"
        if link:
            line += f" — apply/source: {link}"
        if item.source_url and item.source_url != link:
            line += f" — source: {item.source_url}"
        return line
    line = f"- {item.title} ({item.provider}) — آخر موعد {deadline}"
    if link:
        line += f" — رابط التقديم/المصدر: {link}"
    if item.source_url and item.source_url != link:
        line += f" — المصدر: {item.source_url}"
    return line


def ai_status_fields(
    *,
    configured: bool,
    unavailable_reason: str | None,
    used_fallback: bool,
    language: str = "ar",
) -> dict[str, Any]:
    """Structured AI state so the UI can be honest without parsing text.

    ``ai_status`` is ``enabled`` (Gemini answered), ``not_configured``
    (no server key yet — the state until Mohamed adds one), or
    ``unavailable`` (key present but the provider failed/timed out).
    """
    if not used_fallback:
        status = "enabled"
    elif not configured or unavailable_reason == "not_configured":
        status = "not_configured"
    else:
        status = "unavailable"
    if status == "not_configured":
        notice = (
            "AI is not enabled yet; this reply comes only from the "
            "opportunities visible to your exact stage and grade."
            if language == "en"
            else "الذكاء الاصطناعي غير مفعّل حاليًا؛ الرد ده من بيانات "
                 "الفرص الظاهرة لمرحلتك وصفّك بالضبط فقط."
        )
    elif status == "unavailable":
        notice = (
            "AI is temporarily unavailable; this reply comes only from "
            "the opportunities visible to your exact stage and grade."
            if language == "en"
            else "الذكاء الاصطناعي غير متاح مؤقتًا؛ الرد ده من بيانات "
                 "الفرص الظاهرة لمرحلتك وصفّك بالضبط فقط."
        )
    else:
        notice = None
    return {
        "ai_configured": configured,
        # True only when this reply actually came from Gemini; the UI
        # distinguishes not_configured vs unavailable via ai_status.
        "ai_enabled": not used_fallback,
        "ai_status": status,
        "fallback_used": used_fallback,
        "unavailable_reason": unavailable_reason if used_fallback else None,
        "notice": notice,
    }


def deterministic_fallback_answer(
    *,
    profile: Profile,
    visible: list[Opportunity],
    message: str,
    language: str = "ar",
    configured: bool = False,
    unavailable_reason: str | None = "not_configured",
) -> dict[str, Any]:
    """Build the fallback reply from isolated opportunities only.

    Returns answer text plus the referenced opportunities (structured)
    and the AI-status fields. No title/deadline/link from outside the
    student's exact segment can appear, and an empty segment gets an
    honest "nothing matches right now" instead of invented content.
    """
    isolated = isolated_opportunities(profile, visible)
    fields = ai_status_fields(
        configured=configured,
        unavailable_reason=unavailable_reason,
        used_fallback=True,
        language=language,
    )
    notice = fields["notice"] or ""
    if not isolated:
        answer = (
            f"{notice}\n"
            + (
                "There are currently no published opportunities matching "
                "your exact stage and grade. Nothing from other stages is "
                "shown to you. Check back later or contact support."
                if language == "en"
                else "حاليًا مفيش فرص منشورة مطابقة لمرحلتك وصفّك بالضبط، "
                     "ومش بنعرض لك فرص مراحل تانية. جرّب تاني بعدين أو "
                     "تواصل مع الدعم."
            )
        )
        return {
            "answer": answer,
            "referenced": [],
            "isolated": isolated,
            **fields,
        }

    referenced, topical = _rank(isolated, message, profile.interests)
    lines = [_opportunity_line(item, language) for item in referenced]
    if language == "en":
        intro = (
            "These published opportunities match your exact stage and "
            "grade, nearest deadline first:"
            if topical
            else "No visible opportunity mentions that specifically. "
                 "These are the published opportunities matching your "
                 "exact stage and grade, nearest deadline first:"
        )
        outro = (
            "Open the link to verify details and eligibility on the "
            "official source before applying."
        )
    else:
        intro = (
            "دي الفرص المنشورة المطابقة لمرحلتك وصفّك بالضبط، "
            "الأقرب في الموعد النهائي الأول:"
            if topical
            else "مفيش فرصة ظاهرة لك بتذكر ده تحديدًا. دي الفرص المنشورة "
                 "المطابقة لمرحلتك وصفّك بالضبط، الأقرب في الموعد النهائي الأول:"
        )
        outro = "افتح الرابط وراجع التفاصيل وشروط الأهلية من المصدر الرسمي قبل التقديم."
    answer = "\n".join([notice, intro, *lines, outro])
    return {
        "answer": answer,
        "referenced": referenced,
        "isolated": isolated,
        **fields,
    }


def referenced_payload(items: list[Opportunity]) -> list[dict[str, Any]]:
    return [
        {
            "id": item.id,
            "title": item.title,
            "provider": item.provider,
            "category": item.category,
            "deadline": item.deadline.isoformat(),
            "application_url": item.application_url,
            "source_url": item.source_url,
        }
        for item in items
    ]


# ---------------------------------------------------------------------------
# Deterministic intent answers.
#
# Factual questions (what SUMM is, what closes within 14 days, how saving /
# reminders / interests work, the student's own courses, other-stage asks)
# are answered from real data and fixed product knowledge BEFORE any model
# call, so the reply can never invent an opportunity, mis-sort deadlines,
# or claim a feature that does not exist. Everything else goes to Gemini
# with the grounded prompt built in main.py.
# ---------------------------------------------------------------------------

SUMM_KNOWLEDGE_AR = """SUMM منصة عربية مجانية للطلاب المصريين (نشء، ثانوي، جامعة وخريجين) بتجمع منح وتدريبات ومسابقات مجانية من مصادر رسمية موثقة.
كل طالب بيشوف بس الفرص المطابقة لمرحلته وصفه أو سنته ونظام تعليمه ومساره أو كليته بالضبط، ومفيش فرص من مراحل تانية بتظهر له.
فيه «فرصي» للفرص المناسبة، و«مواعيدي» لمهامك ومواعيدك وتقويم إغلاق الفرص، و«كورساتي» لكورساتك وتدريباتك، و«تطبيقات هتساعدك» و«تطبيقات الوزارات»، و«مساعد SUMM» للإجابة من فرصك الظاهرة وبياناتك.
بيانات المرحلة والصف والمسار مقفولة بعد التسجيل وتغييرها بطلب تغيير مرحلة وموافقة الإدارة، والاهتمامات تقدر تتغير.
حفظ الفرص بزر حفظ لسه مش متاح في الواجهة؛ البديل تضيف موعد الفرصة في «مواعيدي» وتتابع مواعيدك من هناك ومن «فرصي».
التذكيرات: تقدر تظبط تفضيل توقيت التذكير بالبريد من الإعدادات قسم «التذكيرات»، لكن إرسال التذكيرات بالبريد لسه ما بدأش، فمفيش رسائل تذكير هتوصلك دلوقتي. واتساب مش متاح في SUMM ومفيش تذكيرات واتساب."""

SUMM_KNOWLEDGE_EN = """SUMM is a free Arabic platform for Egyptian students (youth, secondary, university and graduates) collecting free scholarships, trainings and competitions from verified official sources.
Each student only sees opportunities matching their exact stage, grade/year, education system and track/faculty; other stages never appear.
Sections: My Opportunities, My Deadlines (tasks + opportunity closing calendar), My Courses, Helpful Apps, Ministry Apps, and SUMM Assistant answering from your visible opportunities and your own data.
Stage/grade/track data is locked after signup and changes only via an admin-approved stage-change request; interests can be changed.
Saving opportunities with a save button is not available in the UI yet; add the opportunity deadline in My Deadlines instead and follow your deadlines there and in My Opportunities.
Reminders: you can set your preferred email-reminder timing in Settings under Reminders, but email reminder sending has not started yet, so no reminder messages will arrive for now. WhatsApp is not available in SUMM and there are no WhatsApp reminders."""

# Phrases that name a stage as an audience, not topical mentions:
# "تدريب في كلية الهندسة" (at the faculty of engineering) or "للخريجين"
# in a course description must not hijack the question into the
# other-stage isolation reply.
_STAGE_WORDS = {
    "youth": ("للنشء", "فرص النشء", "طلاب ابتدائي", "طلاب اعدادي",
              "طلاب إعدادي", "youth students", "primary school students",
              "preparatory students"),
    "secondary": ("للثانوي", "فرص الثانوي", "طلاب الثانوي", "الثانوية العامة",
                  "secondary students", "high school students",
                  "secondary school"),
    "university": ("للجامعة", "فرص الجامعة", "طلاب الجامعة", "طلاب جامعة",
                   "university students", "college students",
                   "for graduates", "للخريجين"),
}
_STAGE_LABEL_AR = {"youth": "النشء", "secondary": "الثانوي", "university": "الجامعة"}
_STAGE_LABEL_EN = {"youth": "youth", "secondary": "secondary", "university": "university"}


def _has(text: str, *words: str) -> bool:
    return any(_normalize(word) in text for word in words)


def clean_answer(text: str) -> str:
    """Strip model markdown/old identity so the UI renders plain clean text."""
    cleaned = re.sub(r"\*\*(.+?)\*\*", r"\1", text or "")
    cleaned = re.sub(r"(?m)^#{1,6}\s*", "", cleaned)
    cleaned = re.sub(r"(?i)\bbousala\b", "SUMM Assistant", cleaned)
    cleaned = cleaned.replace("بوصلة", "مساعد SUMM")
    return cleaned.strip()


# ---------------------------------------------------------------------------
# Open-reply (Gemini) validation against the visible opportunities.
#
# The prompt already forbids inventing opportunities, but a model reply is
# untrusted output: before it reaches the student, every quoted title,
# date, and link is checked against the exact visible list the model was
# given. Lines carrying an invented title/date (or a listing-style line
# with an invented link) are dropped, invented links are stripped, and a
# reply that is mostly invention is rejected outright (None) so the
# caller falls back to the deterministic answer.
# ---------------------------------------------------------------------------

_ARABIC_DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩۰۱۲۳٤٥٦٧٨٩", "01234567890123456789")
_URL_RE = re.compile(r"https?://[^\s<>()\[\]{}«»\"']+|www\.[^\s<>()\[\]{}«»\"']+")
_QUOTED_RE = re.compile(r"«([^»]{3,160})»|\"([^\"]{3,160})\"")
_MONTH_NAMES = {
    "يناير": 1, "فبراير": 2, "مارس": 3, "ابريل": 4, "أبريل": 4,
    "مايو": 5, "يونيو": 6, "يوليو": 7, "اغسطس": 8, "أغسطس": 8,
    "سبتمبر": 9, "اكتوبر": 10, "أكتوبر": 10, "نوفمبر": 11, "ديسمبر": 12,
    "january": 1, "february": 2, "march": 3, "april": 4, "may": 5,
    "june": 6, "july": 7, "august": 8, "september": 9, "october": 10,
    "november": 11, "december": 12,
}
_MONTH_ALT = "|".join(sorted((re.escape(m) for m in _MONTH_NAMES), key=len, reverse=True))
# Quoted SUMM section/product names are not opportunity titles.
_KNOWN_QUOTES = {
    "فرصي", "مواعيدي", "كورساتي", "مساعد summ", "summ", "حكايات summ",
    "مسار summ", "تطبيقات هتساعدك", "تطبيقات الوزارات", "التذكيرات",
    "الاعدادات", "الإعدادات", "طلب تغيير مرحلة", "my opportunities",
    "my deadlines", "my courses", "summ assistant",
}
_DEADLINE_CUES = (
    "اخر موعد", "آخر موعد", "الموعد النهائي", "موعد نهائي", "ينتهي التقديم",
    "موعد التقديم", "يقفل التقديم", "يغلق التقديم",
    "deadline", "apply by", "closing", "submission deadline",
)
# A quoted phrase or a date is only treated as an invented opportunity
# claim when the line actually talks about an opportunity/application.
# General replies (study advice, quoted book titles, ordinary dates)
# must pass through untouched.
_OPPORTUNITY_CUES = (
    "فرصه", "فرص", "منحه", "منح", "تدريب", "مسابق", "زماله",
    "برنامج تدريبي", "التقديم", "تقديم",
    "scholarship", "fellowship", "internship", "training",
    "competition", "opportunity", "opportunities", "grant",
)
_APPLICATION_CUES = (
    "رابط التقديم", "قدم من", "سجل من", "للتقديم",
    "apply", "application link", "register at",
)
_ALLOWED_LINK_HOSTS = {"summ-rose.vercel.app"}

# Spelled-out day numbers (Arabic + English ordinals) so a deadline
# written in words ("خمسة عشر فبراير", "February fifteenth") is checked
# exactly like a numeric one instead of slipping past the validator.
_ARABIC_DAYS_RAW = {
    "واحد": 1, "واحدة": 1, "أول": 1, "اثنين": 2, "اتنين": 2, "اثنان": 2,
    "ثلاثة": 3, "ثلاث": 3, "أربعة": 4, "أربع": 4, "خمسة": 5, "خمس": 5,
    "ستة": 6, "ست": 6, "سبعة": 7, "سبع": 7, "ثمانية": 8, "ثماني": 8,
    "تسعة": 9, "تسع": 9, "عشرة": 10, "عشر": 10,
    "أحد عشر": 11, "إحدى عشرة": 11, "اثنا عشر": 12, "اثني عشر": 12,
    "ثلاثة عشر": 13, "أربعة عشر": 14, "خمسة عشر": 15, "ستة عشر": 16,
    "سبعة عشر": 17, "ثمانية عشر": 18, "تسعة عشر": 19,
    "عشرين": 20, "عشرون": 20, "واحد وعشرين": 21, "اثنين وعشرين": 22,
    "ثلاثة وعشرين": 23, "أربعة وعشرين": 24, "خمسة وعشرين": 25,
    "ستة وعشرين": 26, "سبعة وعشرين": 27, "ثمانية وعشرين": 28,
    "تسعة وعشرين": 29, "ثلاثين": 30, "ثلاثون": 30,
    "واحد وثلاثين": 31,
}
_ENGLISH_DAYS = {
    "first": 1, "second": 2, "third": 3, "fourth": 4, "fifth": 5,
    "sixth": 6, "seventh": 7, "eighth": 8, "ninth": 9, "tenth": 10,
    "eleventh": 11, "twelfth": 12, "thirteenth": 13, "fourteenth": 14,
    "fifteenth": 15, "sixteenth": 16, "seventeenth": 17,
    "eighteenth": 18, "nineteenth": 19, "twentieth": 20,
    "twenty-first": 21, "twenty-second": 22, "twenty-third": 23,
    "twenty-fourth": 24, "twenty-fifth": 25, "twenty-sixth": 26,
    "twenty-seventh": 27, "twenty-eighth": 28, "twenty-ninth": 29,
    "thirtieth": 30, "thirty-first": 31,
    "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6,
    "seven": 7, "eight": 8, "nine": 9, "ten": 10, "eleven": 11,
    "twelve": 12, "thirteen": 13, "fourteen": 14, "fifteen": 15,
    "sixteen": 16, "seventeen": 17, "eighteen": 18, "nineteen": 19,
    "twenty": 20, "thirty": 30,
}
# Bare domains (harvard.edu, apply.example.com/x) carry the same
# invented-link risk as full URLs, so they are extracted and checked
# against the visible links' hosts too. The lookbehind keeps the host
# part of an https:// URL or an email address from double-matching.
_BARE_DOMAIN_RE = re.compile(
    r"(?<![\w@./-])((?:[a-z0-9-]+\.)+"
    r"(?:com|net|org|edu|gov|io|co|me|info|biz|app|dev|site|online|"
    r"xyz|top|club|live|world|academy|school|university|test|eg|sa|"
    r"ae|qa|kw|jo|lb|uk|de|fr|ca|au|us)"
    r"(?:\.[a-z]{2})?)(/[^\s<>()\[\]{}«»\"']*)?",
    re.IGNORECASE,
)
_ARABIC_DAYS = {_normalize(word): value for word, value in _ARABIC_DAYS_RAW.items()}
_ARABIC_DAY_ALT = "|".join(
    sorted((re.escape(w) for w in _ARABIC_DAYS), key=len, reverse=True)
)
_MONTH_NAMES_NORM = {_normalize(name): value for name, value in _MONTH_NAMES.items()}
_MONTH_ALT_NORM = "|".join(
    sorted((re.escape(m) for m in _MONTH_NAMES_NORM), key=len, reverse=True)
)
_ENGLISH_DAY_ALT = "|".join(
    sorted((re.escape(w) for w in _ENGLISH_DAYS), key=len, reverse=True)
)


def _is_allowed_platform_link(url: str) -> bool:
    """Exact-host check: a prefix match would also accept
    ``summ-rose.vercel.app.evil.example`` as a SUMM link."""
    from urllib.parse import urlsplit

    parts = urlsplit(url)
    return (
        parts.scheme.casefold() == "https"
        and (parts.hostname or "").casefold() in _ALLOWED_LINK_HOSTS
        and parts.username is None
        and parts.password is None
    )


def _norm_loose(value: str | None) -> str:
    text = re.sub(r"[^\w\s\u0600-\u06ff]+", " ", _normalize(value))
    return re.sub(r"\s+", " ", text).strip()


def _extract_dates(line: str) -> list[date]:
    text = line.translate(_ARABIC_DIGITS)
    found: list[date] = []

    def add(year: str, month: str, day: str) -> None:
        try:
            found.append(date(int(year), int(month), int(day)))
        except ValueError:
            pass

    for match in re.finditer(r"\b(20\d{2})-(\d{1,2})-(\d{1,2})\b", text):
        add(*match.groups())
    for match in re.finditer(r"\b(20\d{2})/(\d{1,2})/(\d{1,2})\b", text):
        add(*match.groups())
    for match in re.finditer(r"\b(\d{1,2})/(\d{1,2})/(20\d{2})\b", text):
        day, month, year = match.groups()
        add(year, month, day)
    # 15-02-2027 / 15.02.2027 / 2027.02.15 spellings of the same date.
    for match in re.finditer(r"\b(\d{1,2})[-.](\d{1,2})[-.](20\d{2})\b", text):
        day, month, year = match.groups()
        add(year, month, day)
    for match in re.finditer(r"\b(20\d{2})\.(\d{1,2})\.(\d{1,2})\b", text):
        add(*match.groups())
    for match in re.finditer(
        rf"\b(\d{{1,2}})\s+({_MONTH_ALT})\s+(20\d{{2}})\b", text, re.IGNORECASE
    ):
        day, month_name, year = match.groups()
        add(year, str(_MONTH_NAMES[month_name.casefold()]), day)
    # English order: February 15, 2027 / February 15th 2027.
    for match in re.finditer(
        rf"\b({_MONTH_ALT})\s+(\d{{1,2}})(?:st|nd|rd|th)?,?\s+(20\d{{2}})\b",
        text, re.IGNORECASE,
    ):
        month_name, day, year = match.groups()
        add(year, str(_MONTH_NAMES[month_name.casefold()]), day)
    # Spelled-out Arabic day: خمسة عشر فبراير 2027.
    normalized = _normalize(text)
    for match in re.finditer(
        rf"({_ARABIC_DAY_ALT})\s+({_MONTH_ALT_NORM})\s+(20\d{{2}})\b",
        normalized,
    ):
        day_word, month_name, year = match.groups()
        add(year, str(_MONTH_NAMES_NORM[month_name]), str(_ARABIC_DAYS[day_word]))
    return found


def _extract_urls(line: str) -> list[str]:
    return [
        match.group(0).rstrip(".,;:!?؟،")
        for match in _URL_RE.finditer(line)
    ]


def _extract_bare_domains(line: str) -> list[str]:
    return [
        match.group(0).rstrip(".,;:!?؟،")
        for match in _BARE_DOMAIN_RE.finditer(line)
    ]


def _extract_partial_dates(line: str) -> list[tuple[int, int]]:
    """(day, month) deadline mentions with no year: 15 فبراير,
    February 15, خمسة عشر فبراير, 15/2. The caller only treats these
    as deadline claims in an opportunity/deadline context."""
    text = _normalize(line.translate(_ARABIC_DIGITS))
    found: list[tuple[int, int]] = []

    def add(day: int, month: int) -> None:
        if 1 <= day <= 31 and 1 <= month <= 12 and (day, month) not in found:
            found.append((day, month))

    for match in re.finditer(
        rf"\b(\d{{1,2}})\s+({_MONTH_ALT_NORM})\b(?!\s+20\d{{2}})", text
    ):
        add(int(match.group(1)), _MONTH_NAMES_NORM[match.group(2)])
    for match in re.finditer(
        rf"\b({_MONTH_ALT_NORM})\s+(\d{{1,2}})(?:st|nd|rd|th)?\b"
        rf"(?!\s*,?\s*20\d{{2}})",
        text,
    ):
        add(int(match.group(2)), _MONTH_NAMES_NORM[match.group(1)])
    for match in re.finditer(
        rf"({_ARABIC_DAY_ALT})\s+({_MONTH_ALT_NORM})\b(?!\s+20\d{{2}})", text
    ):
        add(_ARABIC_DAYS[match.group(1)], _MONTH_NAMES_NORM[match.group(2)])
    for match in re.finditer(
        rf"\b({_MONTH_ALT_NORM})\s+({_ENGLISH_DAY_ALT})\b(?!\s*,?\s*20\d{{2}})",
        text,
    ):
        add(_ENGLISH_DAYS[match.group(2)], _MONTH_NAMES_NORM[match.group(1)])
    for match in re.finditer(r"\b(\d{1,2})/(\d{1,2})\b(?!/\d)", text):
        add(int(match.group(1)), int(match.group(2)))
    return found


_AMOUNT_ALT = (
    rf"(?:\d{{1,3}}|{_ARABIC_DAY_ALT}|يومين|اسبوعين|اسبوع|"
    rf"{_ENGLISH_DAY_ALT}|two weeks|a week)"
)


def _amount_days(raw: str, unit: str) -> int | None:
    raw = raw.strip()
    unit = (unit or "").strip()
    if raw == "يومين":
        return 2
    if raw in {"اسبوعين", "two weeks"}:
        return 14
    if raw in {"اسبوع", "a week"}:
        return 7
    if raw.isdigit():
        value = int(raw)
    elif raw in _ARABIC_DAYS:
        value = _ARABIC_DAYS[raw]
    elif raw in _ENGLISH_DAYS:
        value = _ENGLISH_DAYS[raw]
    else:
        return None
    if unit.startswith(("اسبوع", "اسابيع")) or unit.startswith("week"):
        return value * 7
    return value


def _extract_days_left_claims(line: str) -> list[int]:
    """Relative deadline claims: فاضل 3 أيام / باقي أسبوع / يقفل بعد
    خمسة أيام / 3 days left / closes in 5 days / يقفل بكرة."""
    text = _normalize(line.translate(_ARABIC_DIGITS))
    claims: list[int] = []

    def add(value: int | None) -> None:
        if value is not None and 0 <= value <= 366 and value not in claims:
            claims.append(value)

    day_unit = r"(يوم|ايام|اسبوع|اسابيع|days?|weeks?)?"
    for match in re.finditer(
        rf"(?:فاضل|باقي|متبقي|تبقي|يبقي|left|remaining)\s+"
        rf"({_AMOUNT_ALT})\s*{day_unit}",
        text,
    ):
        add(_amount_days(match.group(1), match.group(2) or ""))
    for match in re.finditer(
        rf"(?:يقفل|يغلق|ينتهي|اخر موعد|الموعد النهائي|deadline|closes?|"
        rf"closing|apply by)[^0-9a-z\u0600-\u06ff]{{0,30}}?"
        rf"(?:بعد|خلال|in|within)\s+({_AMOUNT_ALT})\s*{day_unit}",
        text,
    ):
        add(_amount_days(match.group(1), match.group(2) or ""))
    for match in re.finditer(
        rf"({_AMOUNT_ALT})\s+(days?|weeks?)\s+(?:left|remaining|until)\b", text
    ):
        add(_amount_days(match.group(1), match.group(2)))
    for match in re.finditer(
        rf"({_AMOUNT_ALT})\s*(يوم|ايام)\s+(?:علي|قبل|لحد|حتي)\s+"
        rf"(?:الاغلاق|الموعد|التقديم|الانتهاء)",
        text,
    ):
        add(_amount_days(match.group(1), match.group(2)))
    deadline_cue = any(cue in text for cue in _DEADLINE_CUES) or any(
        word in text for word in ("يقفل", "يغلق", "closes", "closing")
    )
    if deadline_cue:
        if any(word in text for word in ("بكره", "غدا", "tomorrow")):
            add(1)
        if any(word in text for word in ("النهارده", "اليوم", "today")):
            add(0)
    return claims


# Coverage / eligibility / provider claim vocabulary. A claim is only
# grounded when the same fact appears in the referenced opportunity's
# own title/provider/category/description (the exact text the model
# was given); anything else is invented prose, however plausible.
_COVERAGE_GROUPS: tuple[tuple[str, ...], ...] = (
    ("سفر", "تذاكر", "طيران", "travel", "flight", "airfare"),
    ("اقامه", "سكن", "accommodation", "housing"),
    ("مصاريف", "رسوم الدراسه", "tuition", "study fees"),
    ("راتب", "بدل شهري", "مكافاه شهريه", "stipend", "allowance", "salary"),
    ("تمويل كامل", "مموله بالكامل", "ممول بالكامل", "منحه كامله",
     "fully funded", "full funding", "تغطي كل", "تشمل كل"),
    ("تغطي", "تشمل", "covers", "covering", "coverage"),
)
_ELIGIBILITY_CUES = (
    "متاح ل", "متاحه ل", "مخصص ل", "مخصصه ل", "يشترط", "شرط", "اهليه",
    "eligible", "open to", "only for", "لطلاب", "لخريجي", "لحمله",
    "للبنات", "للولاد", "للذكور", "للاناث",
)
_ELIGIBILITY_SPECIFICS = (
    "طب", "صيدله", "هندسه", "تمريض", "اسنان", "حقوق", "تجاره", "علوم",
    "اداب", "تربيه", "زراعه", "بيطري", "ماجستير", "دكتوراه", "بكالوريوس",
    "ثانوي", "اعدادي", "ابتدائي", "medicine", "medical", "engineering",
    "pharmacy", "nursing", "dentistry", "law students", "masters",
    "master's", "phd", "doctoral", "undergraduate", "postgraduate",
    "high school", "بنات فقط", "ذكور فقط",
)
_INSTITUTION_RE = re.compile(
    r"(جامعه|وزاره|شركه|مؤسسه|معهد|اكاديميه|منظمه|هيئه)\s+"
    r"([\w\u0600-\u06ff]+)"
)
_PROVIDER_CUE_RE = re.compile(
    r"(?:تقدمها|تنظمها|برعايه|من تنظيم|الجهه المنظمه|الجهه المقدمه|"
    r"offered by|organized by|provided by|hosted by)\s+"
    r"([^\n،,.؛;:]{2,60})"
)
_CAPITALIZED_RE = re.compile(
    r"\b([A-Z][a-zA-Z]+(?:\s+(?:of|the|and)\s+[A-Z][a-zA-Z]+|"
    r"\s+[A-Z][a-zA-Z]+)+)\b"
)
_GENERIC_CAPITALIZED = {
    "summ assistant", "my opportunities", "my deadlines", "apply now",
    "closing soon", "my courses", "helpful apps", "ministry apps",
}
_EXISTENCE_RE = re.compile(
    r"(?:في|يوجد|متاح|متاحه|متوفر|متوفره|تقدر تقدم علي|يمكنك التقديم علي|"
    r"قدم علي|سجل في|there is|there are|available|apply for|apply to)"
    r"\s+(?:\S+\s+){0,3}?"
    r"(منحه|تدريب|مسابقه|زماله|برنامج|فرصه|scholarship|fellowship|"
    r"internship|training|competition|grant|program)"
)
_GENERIC_EXISTENCE_MARKERS = (
    "عاده", "عموما", "ممكن", "دور علي", "ابحث", "فرصي", "ظاهره لك",
    "الظاهره", "القائمه", "اللي فوق", "دي الفرص", "الفرص المناسبه",
    "usually", "generally", "search for", "look for", "visible to you",
    "my opportunities",
)
_WHATSAPP_CLAIM_RE = re.compile(
    r"(واتساب|whatsapp).{0,40}(تذكير|تنبيه|اشعار|reminder|notification|"
    r"message|رساله|رسائل)|"
    r"(تذكير|تنبيه|reminder).{0,40}(واتساب|whatsapp)"
)
_NEGATION_MARKERS = (
    "مش متاح", "غير متاح", "مفيش", "لا يوجد", "مش هيوصلك", "لن يصلك",
    "not available", "no whatsapp", "not started", "لسه ما بداش",
    "لسه مش متاح",
)
_SAVE_BUTTON_CLAIM_RE = re.compile(
    r"(زرار|زر|ايقونه|علامه)\s*(الحفظ|حفظ)|اضغط\s+(علي\s+)?حفظ|"
    r"save button|bookmark icon|tap save|click save"
)


def _grounded_text(items: list[Opportunity]) -> str:
    return _normalize(" ".join(
        f"{item.title} {item.provider} {item.category} {item.description}"
        for item in items
    ))


def _invented_claim_reason(
    line: str,
    normalized: str,
    context_items: list[Opportunity],
    opportunity_claim: bool,
) -> str | None:
    """Invented prose claim code for one line, or None when grounded.

    Covers the audit's prose inventions: a named provider, eligibility
    or coverage asserted for an opportunity that does not state it, an
    unattributed specific opportunity presented as existing, and stale
    product claims (WhatsApp reminders / a save button)."""
    if _WHATSAPP_CLAIM_RE.search(normalized) and not any(
        marker in normalized for marker in _NEGATION_MARKERS
    ):
        return "invented_product_claim"
    if _SAVE_BUTTON_CLAIM_RE.search(normalized) and not any(
        marker in normalized for marker in _NEGATION_MARKERS
    ):
        return "invented_product_claim"
    if not opportunity_claim:
        return None
    grounded = _grounded_text(context_items)
    # Provider named in prose must appear in the referenced item.
    # Generic adjectives ("شركة كبيرة", "جامعة حكومية") name nobody.
    generic_adjectives = {
        "كبيره", "صغيره", "محترمه", "معروفه", "عالميه", "محليه", "خاصه",
        "حكوميه", "رسميه", "موثوقه", "مناسبه", "جيده", "ممتازه",
        "الرسمي", "الخاص", "الحكومي", "الكبيره", "المحليه", "العالميه",
    }
    # Naming an institution as a source to check ("راجع موقع جامعة
    # القاهرة") is general advice, not a claim that it offers this
    # opportunity; the prompt explicitly allows naming sources.
    source_advice = any(
        marker in normalized
        for marker in (
            "راجع موقع", "شوف موقع", "اتاكد من موقع", "تحقق من موقع",
            "check the", "visit the",
        )
    )
    if not source_advice:
        for match in _INSTITUTION_RE.finditer(normalized):
            name = match.group(2)
            if name in generic_adjectives:
                continue
            if name not in grounded:
                return "invented_provider"
        known_providers = (
            "هارفارد", "ستانفورد", "اكسفورد", "كامبريدج", "جوجل",
            "مايكروسوفت", "امازون", "harvard", "stanford", "oxford",
            "cambridge", "yale", "princeton", "google", "microsoft",
            "amazon", "cisco", "siemens", "vodafone",
        )
        for name in known_providers:
            if name in normalized and name not in grounded:
                return "invented_provider"
    provider_cue = None if source_advice else _PROVIDER_CUE_RE.search(normalized)
    if provider_cue:
        phrase = provider_cue.group(1).strip()
        words = [w for w in re.findall(r"[\w\u0600-\u06ff]+", phrase)
                 if len(w) >= 3]
        if words and not any(word in grounded for word in words):
            return "invented_provider"
    for match in ([] if source_advice else _CAPITALIZED_RE.finditer(line)):
        phrase = _normalize(match.group(1))
        if phrase in _GENERIC_CAPITALIZED or phrase in grounded:
            continue
        if any(word in grounded for word in phrase.split()
               if len(word) >= 4):
            continue
        return "invented_provider"
    # Coverage asserted but not stated by the referenced item (or by
    # no item at all). "مجانية/free" is platform truth, not coverage.
    for group in _COVERAGE_GROUPS:
        if any(token in normalized for token in group) and not any(
            token in grounded for token in group
        ):
            return "invented_coverage"
    # Eligibility for a specific field/degree/group not stated by the
    # referenced item.
    if any(cue in normalized for cue in _ELIGIBILITY_CUES):
        for token in _ELIGIBILITY_SPECIFICS:
            if token in normalized and token not in grounded:
                return "invented_eligibility"
    # A specific opportunity presented as existing, naming no visible
    # item. Generic advice ("دور على تدريب", "المنح عادة...") and
    # platform references ("الفرص الظاهرة لك") are not claims.
    if not context_items and _EXISTENCE_RE.search(normalized) and not any(
        marker in normalized for marker in _GENERIC_EXISTENCE_MARKERS
    ):
        return "invented_opportunity"
    return None


def validate_gemini_answer(
    answer: str,
    visible: list[Opportunity],
    *,
    today: date | None = None,
    extra_allowed_dates: list[date | str | None] | None = None,
) -> dict[str, Any] | None:
    """Validate an open Gemini reply against the visible opportunities.

    ``visible`` must be the exact list quoted in the prompt. Returns
    ``{answer, referenced, stripped, dropped_lines}`` with invented
    links stripped and invented title/date lines dropped, or None when
    the reply cannot be trusted (caller uses the deterministic
    fallback instead).
    """
    today = today or cairo_today()
    allowed_dates = {item.deadline for item in visible} | {today}
    for value in extra_allowed_dates or []:
        if isinstance(value, date):
            allowed_dates.add(value)
        elif value:
            try:
                allowed_dates.add(date.fromisoformat(str(value)[:10]))
            except ValueError:
                pass
    allowed_links = {
        link.rstrip("/").casefold()
        for item in visible
        for link in (item.application_url, item.source_url)
        if link
    }
    known_quotes = {_norm_loose(q) for q in _KNOWN_QUOTES}
    known_quotes |= {_norm_loose(item.provider) for item in visible}
    known_quotes |= {_norm_loose(item.category) for item in visible}

    def titles_in(line: str) -> list[Opportunity]:
        loose = _norm_loose(line)
        return [
            item for item in visible
            if len(_norm_loose(item.title)) >= 4
            and _norm_loose(item.title) in loose
        ]

    def partial_title_items(line: str) -> list[Opportunity]:
        quoted = [
            _norm_loose(match.group(1) or match.group(2))
            for match in _QUOTED_RE.finditer(line)
        ]
        return [
            item for item in visible
            if any(
                len(quote) >= 10 and quote in _norm_loose(item.title)
                and sum(
                    1 for other in visible
                    if quote in _norm_loose(other.title)
                ) == 1
                for quote in quoted
            )
        ]

    allowed_link_hosts = set()
    allowed_bare_links = set()
    for link in allowed_links:
        host = link.split("://", 1)[-1].split("/", 1)[0]
        allowed_link_hosts.add(host)
        allowed_bare_links.add(link.split("://", 1)[-1])
    allowed_link_hosts |= _ALLOWED_LINK_HOSTS

    def invented_bare_domains(line: str) -> list[str]:
        invented = []
        for bare in _extract_bare_domains(line):
            normalized_bare = bare.rstrip("/").casefold()
            host = normalized_bare.split("/", 1)[0]
            if normalized_bare in allowed_bare_links:
                continue
            if "/" not in normalized_bare and host in allowed_link_hosts:
                continue
            invented.append(bare)
        return invented

    def invented_quote(line: str) -> bool:
        for match in _QUOTED_RE.finditer(line):
            quote = _norm_loose(match.group(1) or match.group(2))
            if len(quote) < 10 or quote in known_quotes:
                continue
            if any(
                quote in _norm_loose(item.title)
                or _norm_loose(item.title) in quote
                for item in visible
            ):
                continue
            if any(known and (known in quote or quote in known)
                   for known in known_quotes):
                continue
            return True
        return False

    kept: list[str] = []
    dropped = 0
    dropped_invented_opportunity = False
    stripped: set[str] = set()
    last_item: Opportunity | None = None
    for raw_line in (answer or "").splitlines():
        line = raw_line.strip()
        if not line:
            continue
        dates = _extract_dates(line)
        partial_dates = _extract_partial_dates(line)
        days_claims = _extract_days_left_claims(line)
        urls = _extract_urls(line)
        invented_urls = [
            url for url in urls
            if url.rstrip("/").casefold() not in allowed_links
            and not _is_allowed_platform_link(url)
        ]
        invented_bare = invented_bare_domains(line)
        here = titles_in(line) or partial_title_items(line)
        # A deadline/link line may belong to the title on the line above.
        context_items = here or ([last_item] if last_item else [])
        normalized = _normalize(line)
        deadline_claim = any(cue in normalized for cue in _DEADLINE_CUES)
        opportunity_claim = deadline_claim or any(
            cue in normalized
            for cue in (*_OPPORTUNITY_CUES, *_APPLICATION_CUES)
        )

        if any(d not in allowed_dates for d in dates) and (
            context_items or opportunity_claim
        ):
            # An unknown date is only an invented deadline when the line
            # presents it as an opportunity/application date. Ordinary
            # dates in a general reply are not the validator's business.
            dropped += 1
            dropped_invented_opportunity = True
            stripped.add("invented_date")
            continue
        if len(context_items) == 1 and dates and any(
            d not in {context_items[0].deadline, today}
            for d in dates
        ):
            # Real deadline, but attached to the wrong opportunity.
            dropped += 1
            dropped_invented_opportunity = True
            stripped.add("mismatched_date")
            continue
        if partial_dates and (context_items or opportunity_claim):
            # No-year deadline ("15 فبراير", "February 15", spelled
            # out): the day/month must be a real visible deadline
            # (the referenced item's, when one is named).
            pool = context_items or visible
            allowed_partial = {
                (item.deadline.day, item.deadline.month) for item in pool
            } | {(today.day, today.month)}
            if any(partial not in allowed_partial for partial in partial_dates):
                dropped += 1
                dropped_invented_opportunity = True
                stripped.add("invented_date")
                continue
        if days_claims and (context_items or opportunity_claim):
            # "فاضل 3 أيام" must equal the referenced item's real
            # days_left (or some visible item's when unattributed,
            # which the unattributed-listing rule below still drops).
            pool = context_items or visible
            allowed_days = {(item.deadline - today).days for item in pool}
            if any(claim not in allowed_days for claim in days_claims):
                dropped += 1
                dropped_invented_opportunity = True
                stripped.add("invented_days_left")
                continue
        claim_reason = _invented_claim_reason(
            line, normalized, context_items, opportunity_claim
        )
        if claim_reason:
            dropped += 1
            dropped_invented_opportunity = True
            stripped.add(claim_reason)
            continue
        if invented_quote(line) and (context_items or opportunity_claim):
            # Quoted phrases in general replies (a book, a saying) are
            # fine; a quoted title presented as an opportunity that is
            # not in the visible list is an invented opportunity.
            dropped += 1
            dropped_invented_opportunity = True
            stripped.add("invented_title")
            continue
        if (
            (dates or partial_dates or days_claims or urls or invented_bare)
            and opportunity_claim and not context_items
        ):
            # Listing claim (date/days/link) naming no visible
            # opportunity.
            dropped += 1
            dropped_invented_opportunity = True
            stripped.add("unattributed_listing")
            continue
        if invented_urls or invented_bare:
            stripped.add("invented_link")
            for url in (*invented_urls, *invented_bare):
                line = line.replace(url, "")
            line = re.sub(r"\s{2,}", " ", line).strip(" -–—:،")
            # Remove a dangling application pointer left by the
            # stripped link ("قدم على X من <stripped>").
            line = re.sub(
                r"\s*(?:قدم|سجل|apply|register)?\s*"
                r"(?:من|على|في|from|at)\s*$",
                "", line, flags=re.IGNORECASE,
            ).strip(" -–—:،")
            if len(line) < 4 or (
                not context_items
                and any(cue in _normalize(line) for cue in _APPLICATION_CUES)
                and len(line) < 25
            ):
                # Nothing but an application pointer to an invented
                # link remains ("قدم من <stripped>").
                dropped += 1
                dropped_invented_opportunity = True
                continue
        if here:
            last_item = here[-1]
        kept.append(line)

    cleaned = "\n".join(kept).strip()
    referenced = titles_in(cleaned)
    if len(referenced) < len(visible):
        # The model often quotes a shortened title («تدريب البرمجة» for
        # «تدريب البرمجة الصيفي للطلاب»). A quoted phrase that is a
        # substantial substring of exactly one visible title still
        # references that opportunity — and only that one.
        quoted = [
            _norm_loose(match.group(1) or match.group(2))
            for match in _QUOTED_RE.finditer(cleaned)
        ]
        for item in visible:
            if item in referenced:
                continue
            title = _norm_loose(item.title)
            if any(
                len(quote) >= 10 and quote in title
                and sum(
                    1 for other in visible
                    if quote in _norm_loose(other.title)
                ) == 1
                for quote in quoted
            ):
                referenced.append(item)
        referenced.sort(key=lambda item: (item.deadline, item.title))
    if not cleaned:
        return None
    if dropped_invented_opportunity and not referenced:
        # Invented opportunity lines were removed. Keep the reply only
        # when substantive general content survives; a bare intro such
        # as "دي الفرص المناسبة ليك:" must not be presented on its own
        # after its (invented) listing was stripped.
        def _intro_only(line: str) -> bool:
            normalized = _normalize(line).strip(" -–—:：")
            return len(normalized) < 40 and any(
                cue in normalized
                for cue in (*_OPPORTUNITY_CUES, *_DEADLINE_CUES)
            )

        if not any(not _intro_only(line) for line in kept):
            return None
    return {
        "answer": cleaned,
        "referenced": referenced,
        "stripped": sorted(stripped),
        "dropped_lines": dropped,
    }


def _days_left(item: Opportunity, today: date) -> int:
    return (item.deadline - today).days


def _closing_line(item: Opportunity, today: date, language: str) -> str:
    days = _days_left(item, today)
    link = item.application_url or item.source_url
    if language == "en":
        when = "today" if days == 0 else f"in {days} day(s)"
        line = f"- {item.title} ({item.provider}) — deadline {item.deadline.isoformat()} ({when})"
    else:
        when = "النهارده" if days == 0 else f"فاضل {days} يوم"
        line = f"- {item.title} ({item.provider}) — آخر موعد {item.deadline.isoformat()} ({when})"
    if link:
        line += f" — {link}"
    return line


def deterministic_intent_answer(
    *,
    profile: Profile,
    visible: list[Opportunity],
    message: str,
    language: str = "ar",
    courses: list[dict[str, Any]] | None = None,
    today: date | None = None,
) -> dict[str, Any] | None:
    """Answer factual intents from real data; None means ask the model."""
    today = today or cairo_today()
    text = _normalize(message)
    isolated = isolated_opportunities(profile, visible)
    en = language == "en"

    def result(answer: str, referenced: list[Opportunity] | None = None) -> dict[str, Any]:
        return {"answer": answer, "referenced": referenced or [], "isolated": isolated}

    # Other-stage ask: explain isolation, never quote that stage's items.
    if profile.stage is not None and _has(text, "فرص", "منح", "تدريب", "مسابق", "opportunit", "scholarship", "training", "competition"):
        for stage, words in _STAGE_WORDS.items():
            if stage != profile.stage.value and _has(text, *words):
                mine = _STAGE_LABEL_EN[profile.stage.value] if en else _STAGE_LABEL_AR[profile.stage.value]
                theirs = _STAGE_LABEL_EN[stage] if en else _STAGE_LABEL_AR[stage]
                return result(
                    f"You are registered in the {mine} stage, so SUMM only shows you {mine} opportunities matching your exact grade/year and track. {theirs} opportunities are not shown to you. If your stage changed, submit a stage-change request for admin approval."
                    if en else
                    f"إنت مسجل في مرحلة {mine}، فـSUMM بيعرض لك بس فرص {mine} المطابقة لصفك أو سنتك ومسارك بالضبط، وفرص {theirs} مش بتظهر لك. لو مرحلتك اتغيرت، قدم طلب تغيير مرحلة وموافقة الإدارة."
                )

    # What is SUMM / who are you.
    if _has(text, "عرفني على التطبيق", "ايه التطبيق", "ما هو summ", "ايه summ", "مين انت", "انت مين",
            "what is summ", "tell me about the app", "who are you", "about summ"):
        intro = (
            "I am SUMM Assistant. " if en else "أنا مساعد SUMM. "
        )
        return result(intro + (SUMM_KNOWLEDGE_EN if en else SUMM_KNOWLEDGE_AR))

    # Closing soon / deadlines: visible only, sorted, 14-day window.
    if _has(text, "قربت تقفل", "هيقفل قريب", "هتقفل قريب", "يقفل قريب",
            "تقفل قريب", "اللي هيقفل", "اللي هتقفل", "مواعيد اغلاق الفرص",
            "مواعيد إغلاق الفرص", "اقرب مواعيد", "أقرب مواعيد",
            "closing soon", "close soon", "deadlines coming up",
            "upcoming deadlines", "nearest deadline"):
        soon = [item for item in isolated if 0 <= _days_left(item, today) <= 14]
        if soon:
            head = ("Closing within 14 days, nearest first:" if en
                    else "اللي هيقفل خلال 14 يوم، الأقرب الأول:")
            return result("\n".join([head, *[_closing_line(i, today, language) for i in soon]]), soon)
        if isolated:
            nearest = isolated[0]
            return result(
                f"Nothing visible to you closes within the next 14 days. The nearest deadline is {nearest.title} on {nearest.deadline.isoformat()} (in {_days_left(nearest, today)} day(s))."
                if en else
                f"مفيش فرصة ظاهرة لك هتقفل خلال 14 يوم. أقرب موعد هو «{nearest.title}» يوم {nearest.deadline.isoformat()} (فاضل {_days_left(nearest, today)} يوم).",
                [nearest],
            )
        return result(
            "No published opportunities match your exact stage and grade right now."
            if en else "حاليًا مفيش فرص منشورة مطابقة لمرحلتك وصفك بالضبط."
        )

    # Save / reminder / interests how-to, honest about current UI.
    if _has(text, "احفظ فرصة", "احفظ الفرصة", "احفظ الفرص", "حفظ الفرص",
            "حفظ فرصة", "save opportunit", "bookmark opportunit",
            "save this opportunit"):
        return result(
            "Saving opportunities with a save button is not available in the UI yet. For now, add the opportunity deadline in My Deadlines and keep its application link there, then follow it in My Deadlines and My Opportunities. Reminder sending has not started yet, so no reminder message will arrive for now."
            if en else
            "حفظ الفرص بزر حفظ لسه مش متاح في الواجهة. دلوقتي ضيف موعد الفرصة في «مواعيدي» وحط رابط التقديم مع الموعد، وتابعه من «مواعيدي» و«فرصي». إرسال التذكيرات لسه ما بدأش، فمفيش رسالة تذكير هتوصلك دلوقتي."
        )
    if _has(text, "تذكير بالفرص", "تذكيرات الفرص", "اعدادات التذكير",
            "إعدادات التذكير", "ازاي اعمل تذكير", "إزاي أعمل تذكير",
            "كيف اضبط التذكير", "reminder settings", "set a reminder",
            "set reminders", "deadline reminder"):
        return result(
            "You can set your preferred email-reminder timing in Settings under Reminders, but email reminder sending has not started yet, so no reminder messages will arrive for now. WhatsApp is not available in SUMM. Follow your tasks and deadlines in My Deadlines and My Opportunities."
            if en else
            "تقدر تظبط تفضيل توقيت التذكير بالبريد من الإعدادات قسم «التذكيرات»، لكن إرسال التذكيرات بالبريد لسه ما بدأش فمفيش رسائل تذكير هتوصلك دلوقتي. واتساب مش متاح في SUMM. تابع مهامك ومواعيدك من «مواعيدي» و«فرصي»."
        )
    if _has(text, "اهتماماتي", "اهتمامي", "اغير اهتماماتي", "أغير اهتماماتي",
            "تغيير الاهتمامات", "my interests", "change my interests",
            "edit my interests"):
        current = ", ".join(profile.interests) if profile.interests else ("not set" if en else "مش متحددة")
        return result(
            f"Your current interests: {current}. Interests can be changed freely and help rank what fits you; your stage, grade and track stay locked and change only via an admin-approved stage-change request."
            if en else
            f"اهتماماتك الحالية: {current}. الاهتمامات تقدر تتغير بحرية وبتساعد في ترتيب المناسب لك، أما المرحلة والصف والمسار فمقفولين وتغييرهم بطلب تغيير مرحلة وموافقة الإدارة."
        )

    # Student's own courses, from their data only.
    if _has(text, "كورساتي", "كورساتي المحفوظة", "الكورسات المحفوظة",
            "كورسات سجلتها", "my courses", "my saved courses",
            "courses i saved"):
        if courses is None:
            return result(
                "I could not load your courses right now. Open My Courses to see them."
                if en else "معرفتش أحمّل كورساتك دلوقتي. افتح «كورساتي» عشان تشوفها."
            )
        if not courses:
            return result(
                "You have no courses saved yet. Add one from My Courses."
                if en else "لسه معندكش كورسات محفوظة. ضيف كورس من «كورساتي»."
            )
        lines = []
        for course in courses[:10]:
            bits = [str(course.get("title") or "")]
            if course.get("provider"):
                bits.append(str(course["provider"]))
            if course.get("status"):
                bits.append(str(course["status"]))
            if course.get("ends_on"):
                bits.append(("ends " if en else "بينتهي ") + str(course["ends_on"]))
            lines.append("- " + " — ".join(bits))
        head = "Your saved courses:" if en else "كورساتك المحفوظة:"
        return result("\n".join([head, *lines]))
    return None
