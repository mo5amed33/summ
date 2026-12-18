"use client";

import { useEffect, useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import {
  StateCard,
  WorkspaceHeader,
  useWorkspaceProfile,
} from "@/components/workspace-ui";
import {
  buildOpportunitiesIcs,
  downloadTextFile,
  fetchMyOpportunities,
  type MyOpportunity,
} from "@/lib/engagement";
import { useLanguage } from "@/lib/i18n";

/**
 * «تقويم مواعيد إغلاق الفرص»: monthly view of the closing deadlines of
 * the student's exact-segment opportunities only, with .ics download.
 */
export default function CalendarPage() {
  const { profile, loadingProfile, profileError } = useWorkspaceProfile();
  const { language, locale, tr } = useLanguage();
  const [opportunities, setOpportunities] = useState<MyOpportunity[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [monthOffset, setMonthOffset] = useState(0);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);

  useEffect(() => {
    if (!profile) return;
    let active = true;
    fetchMyOpportunities(profile)
      .then((loaded) => {
        if (active) setOpportunities(loaded);
      })
      .catch(() => {
        if (active) {
          setMessage(
            tr(
              "تعذر تحميل مواعيد فرصك. حدّث الصفحة وحاول تاني.",
              "Couldn't load your opportunity deadlines. Refresh and try again.",
            ),
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile]);

  const monthDate = useMemo(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth() + monthOffset, 1);
  }, [monthOffset]);

  const byDay = useMemo(() => {
    const map = new Map<string, MyOpportunity[]>();
    for (const opportunity of opportunities) {
      const day = opportunity.deadline.slice(0, 10);
      map.set(day, [...(map.get(day) ?? []), opportunity]);
    }
    return map;
  }, [opportunities]);

  const cells = useMemo(() => {
    const year = monthDate.getFullYear();
    const month = monthDate.getMonth();
    const firstWeekday = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const result: Array<string | null> = [
      ...Array.from({ length: firstWeekday }, () => null),
    ];
    for (let day = 1; day <= daysInMonth; day += 1) {
      result.push(
        `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
      );
    }
    return result;
  }, [monthDate]);

  const todayKey = new Date().toISOString().slice(0, 10);
  const monthOpportunities = opportunities.filter((opportunity) =>
    opportunity.deadline.startsWith(
      `${monthDate.getFullYear()}-${String(monthDate.getMonth() + 1).padStart(2, "0")}`,
    ),
  );
  const listed = selectedDay
    ? (byDay.get(selectedDay) ?? [])
    : monthOpportunities;

  if (loadingProfile || loading) {
    return (
      <StateCard
        title={tr("جاري تحميل التقويم...", "Loading the calendar...")}
        description={tr(
          "بنرتب مواعيد إغلاق فرصك المناسبة ليك.",
          "Arranging the closing dates of your matching opportunities.",
        )}
      />
    );
  }
  if (profileError) {
    return (
      <StateCard
        title={tr("تعذر فتح التقويم", "Could not open the calendar")}
        description={profileError}
      />
    );
  }

  const weekdayNames = Array.from({ length: 7 }, (_, index) =>
    new Intl.DateTimeFormat(locale, { weekday: "short" }).format(
      new Date(2026, 11, 13 + index), // a Sunday
    ),
  );

  return (
    <section className="mx-auto max-w-3xl py-4 sm:py-6">
      <WorkspaceHeader
        title={tr("تقويم مواعيد إغلاق الفرص", "Opportunity closing calendar")}
        description={tr(
          "مواعيد إغلاق الفرص المناسبة لمرحلتك وصفك بالظبط. نزّلها على تقويم موبايلك عشان ما تضيعش فرصة.",
          "Closing dates for opportunities matched exactly to your stage and grade. Download them to your phone calendar so you never miss one.",
        )}
      />

      {message && (
        <p role="alert" className="mt-4 rounded-xl bg-amber-50 p-3 leading-7 text-amber-900">
          {message}
        </p>
      )}

      <Card className="mt-4 p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              setMonthOffset((offset) => offset - 1);
              setSelectedDay(null);
            }}
            aria-label={tr("الشهر اللي فات", "Previous month")}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-slate-200 text-lg font-bold"
          >
            {language === "ar" ? "›" : "‹"}
          </button>
          <h2 className="text-lg font-extrabold">
            {new Intl.DateTimeFormat(locale, {
              month: "long",
              year: "numeric",
            }).format(monthDate)}
          </h2>
          <button
            type="button"
            onClick={() => {
              setMonthOffset((offset) => offset + 1);
              setSelectedDay(null);
            }}
            aria-label={tr("الشهر الجاي", "Next month")}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-slate-200 text-lg font-bold"
          >
            {language === "ar" ? "‹" : "›"}
          </button>
        </div>

        <div className="mt-3 grid grid-cols-7 gap-1 text-center text-xs font-bold text-slate-500">
          {weekdayNames.map((name) => (
            <span key={name} className="py-1">
              {name}
            </span>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {cells.map((day, index) =>
            day === null ? (
              <span key={`empty-${index}`} />
            ) : (
              <button
                key={day}
                type="button"
                aria-pressed={selectedDay === day}
                aria-label={new Intl.DateTimeFormat(locale, {
                  day: "numeric",
                  month: "long",
                }).format(new Date(`${day}T12:00:00`))}
                onClick={() =>
                  setSelectedDay((current) => (current === day ? null : day))
                }
                className={`relative flex min-h-11 flex-col items-center justify-center rounded-xl text-sm font-bold transition ${
                  selectedDay === day
                    ? "bg-violet-700 text-white"
                    : day === todayKey
                      ? "border border-teal-500 bg-teal-50 text-teal-900"
                      : "bg-slate-50 text-slate-800 hover:bg-violet-50"
                }`}
              >
                {Number(day.slice(8)).toLocaleString(locale)}
                {(byDay.get(day)?.length ?? 0) > 0 && (
                  <span
                    aria-hidden="true"
                    className={`mt-0.5 h-1.5 w-1.5 rounded-full ${
                      selectedDay === day ? "bg-white" : "bg-violet-700"
                    }`}
                  />
                )}
              </button>
            ),
          )}
        </div>

        <button
          type="button"
          disabled={opportunities.length === 0}
          onClick={() =>
            downloadTextFile(
              "summ-opportunity-deadlines.ics",
              buildOpportunitiesIcs(opportunities),
              "text/calendar;charset=utf-8",
            )
          }
          className="mt-4 inline-flex min-h-11 items-center rounded-full bg-violet-700 px-5 py-2.5 font-bold text-white disabled:opacity-50"
        >
          {tr(
            "نزّل كل المواعيد (.ics)",
            "Download all deadlines (.ics)",
          )}
        </button>
      </Card>

      <section aria-labelledby="calendar-list-title" className="mt-6">
        <h2 id="calendar-list-title" className="text-lg font-extrabold">
          {selectedDay
            ? `${tr("بيقفل يوم", "Closing on")} ${new Intl.DateTimeFormat(locale, {
                day: "numeric",
                month: "long",
              }).format(new Date(`${selectedDay}T12:00:00`))}`
            : tr("فرص بتقفل الشهر ده", "Opportunities closing this month")}{" "}
          <span className="text-base font-bold text-slate-600">
            ({listed.length.toLocaleString(locale)})
          </span>
        </h2>
        {listed.length === 0 ? (
          <Card className="mt-3 p-4">
            <p className="leading-7 text-slate-600">
              {opportunities.length === 0
                ? tr(
                    "لسه مفيش فرص منشورة مناسبة ليك بمواعيد إغلاق جاية.",
                    "No published matching opportunities with upcoming deadlines yet.",
                  )
                : tr(
                    "مفيش فرص بتقفل في الفترة دي. جرّب الشهر الجاي.",
                    "No opportunities close in this period. Try next month.",
                  )}
            </p>
          </Card>
        ) : (
          <div className="mt-3 grid gap-3">
            {listed.map((opportunity) => (
              <Card key={opportunity.id} className="p-4">
                <p className="font-bold text-violet-700">{opportunity.provider}</p>
                <h3 className="mt-1 font-extrabold leading-6">{opportunity.title}</h3>
                <p className="mt-1.5 text-sm font-bold text-slate-600">
                  {tr("آخر موعد:", "Deadline:")}{" "}
                  {new Intl.DateTimeFormat(locale, {
                    day: "numeric",
                    month: "long",
                    year: "numeric",
                  }).format(new Date(`${opportunity.deadline}T12:00:00`))}
                </p>
                <a
                  href={opportunity.application_url}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-3 inline-flex min-h-11 items-center rounded-full bg-violet-700 px-4 py-2 text-sm font-bold text-white"
                >
                  {tr("رابط التقديم", "Apply now")}
                </a>
              </Card>
            ))}
          </div>
        )}
      </section>
    </section>
  );
}
