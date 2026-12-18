"""Africa/Cairo calendar helpers.

SUMM deadlines, "days left", and daily limits are Egyptian-calendar
concepts: a deadline is still open for the whole Cairo day, and a daily
cap resets at Cairo midnight — not at UTC or server-local midnight
(the backend runs in UTC on Azure, which would expire opportunities
2-3 hours early and reset limits mid-evening). Every backend "today"
goes through here; stored timestamps stay UTC.
"""

from __future__ import annotations

from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

CAIRO_TZ = ZoneInfo("Africa/Cairo")


def cairo_now(now: datetime | None = None) -> datetime:
    """Current instant in Cairo time (naive input is treated as UTC)."""
    current = now or datetime.now(timezone.utc)
    if current.tzinfo is None:
        current = current.replace(tzinfo=timezone.utc)
    return current.astimezone(CAIRO_TZ)


def cairo_today(now: datetime | None = None) -> date:
    """Today's date in Africa/Cairo."""
    return cairo_now(now).date()


def cairo_day_bounds_utc(day: date | None = None) -> tuple[datetime, datetime]:
    """[start, end) UTC instants bounding one Cairo calendar day."""
    target = day or cairo_today()
    start_local = datetime.combine(target, time.min, tzinfo=CAIRO_TZ)
    end_local = start_local + timedelta(days=1)
    return (
        start_local.astimezone(timezone.utc),
        end_local.astimezone(timezone.utc),
    )


def days_left(deadline: date, today: date | None = None) -> int:
    """Whole Cairo days until ``deadline`` (0 = closes today)."""
    return (deadline - (today or cairo_today())).days
