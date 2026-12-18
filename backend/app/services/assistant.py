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
from datetime import date
from typing import Any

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
    stage+grade (+system/track when the opportunity restricts them),
    published and not past deadline. Other roles keep the repository's
    organization-scoped list, still dropping expired/unpublished rows.
    """
    if profile.role in {Role.student, Role.admin}:
        items = [
            item for item in visible
            if opportunity_matches_student(item, profile)
        ]
    else:
        items = [
            item for item in visible
            if item.status == "published" and item.deadline >= date.today()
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
