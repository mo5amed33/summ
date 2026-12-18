"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  AssistantExample,
  Faq,
  FinalCta,
  HeroPreviewCards,
  HowItWorks,
  PlatformSections,
} from "@/components/home-sections";
import { useLanguage } from "@/lib/i18n";
import { isCompleteStudentProfile } from "@/lib/ministry-apps";
import { fetchProfile, getCurrentUser, type Profile } from "@/lib/profile";
import { supabase } from "@/lib/supabase";

/**
 * Homepage data rules:
 * - Stats are real counts from Supabase only. A failed/unavailable query
 *   (e.g. ministry_apps before its SQL migration runs) shows "—", never a
 *   made-up number.
 * - RLS isolates opportunities per student segment, so a guest (or a member
 *   who has not completed onboarding) may legitimately see a count of 0
 *   even when published rows exist. In that case we show "—" instead of a
 *   misleading 0; only a complete profile gets a true 0.
 * - For a complete profile, opportunity counts and the closing-soon list
 *   are additionally filtered to the student's exact segment (same rules
 *   as /dashboard), so an admin previewing as a student never sees other
 *   segments' opportunities on the homepage either.
 * - Guests never see the closing-soon list at all — only a signup invite —
 *   so no segment content can leak.
 */

type AuthState = "loading" | "guest" | "incomplete" | "member" | "error";

type Stats = {
  published: number | null;
  closingSoon: number | null;
  ministryApps: number | null;
};

type ClosingOpportunity = {
  id: string;
  title: string;
  provider: string;
  deadline: string;
  application_url: string;
  verified: boolean;
  education_systems: string[];
  tracks: string[];
};

const CLOSING_WINDOW_DAYS = 14;

function dateOnly(offsetDays: number) {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function daysUntil(deadline: string) {
  const today = new Date(`${dateOnly(0)}T00:00:00`).getTime();
  const target = new Date(`${deadline}T00:00:00`).getTime();
  return Math.round((target - today) / 86_400_000);
}

export default function HomePage() {
  const { locale, tr } = useLanguage();
  const [authState, setAuthState] = useState<AuthState>("loading");
  const [stats, setStats] = useState<Stats | null>(null);
  const [closing, setClosing] = useState<ClosingOpportunity[]>([]);
  const [closingError, setClosingError] = useState(false);

  useEffect(() => {
    let active = true;

    async function load() {
      if (!supabase) {
        if (active) {
          setAuthState("guest");
          setStats({ published: null, closingSoon: null, ministryApps: null });
        }
        return;
      }

      let profile: Profile | null = null;
      let state: AuthState = "guest";
      try {
        const user = await getCurrentUser();
        if (user) {
          profile = await fetchProfile(user.id);
          state = isCompleteStudentProfile(profile) ? "member" : "incomplete";
        }
      } catch {
        state = "error";
      }
      if (!active) return;
      setAuthState(state);

      const complete = state === "member" && profile ? profile : null;
      const today = dateOnly(0);

      function baseCount() {
        return supabase!
          .from("opportunities")
          .select("id", { count: "exact", head: true })
          .eq("status", "published")
          .gte("deadline", today);
      }

      // Exact-segment filter, mirroring /dashboard: empty
      // education_systems/tracks arrays mean "all values within this
      // stage", grades must explicitly contain the student's grade.
      function segmentFilter(query: ReturnType<typeof baseCount>) {
        if (!complete) return query;
        let filtered = query
          .eq("stage", complete.stage as string)
          .contains("grades", [complete.grade as string])
          .or(
            `education_systems.eq.{},education_systems.cs.{${complete.education_system}}`,
          );
        filtered = complete.track
          ? filtered.or(`tracks.eq.{},tracks.cs.{${complete.track}}`)
          : filtered.eq("tracks", "{}");
        return filtered;
      }

      async function countOf(
        query: PromiseLike<{ count: number | null; error: unknown }>,
      ): Promise<number | null> {
        try {
          const { count, error } = await query;
          return error ? null : count;
        } catch {
          return null;
        }
      }

      const [published, closingSoon, ministryApps] = await Promise.all([
        countOf(segmentFilter(baseCount())),
        countOf(
          segmentFilter(baseCount()).lte(
            "deadline",
            dateOnly(CLOSING_WINDOW_DAYS),
          ),
        ),
        // ministry_apps may not exist yet (pending SQL) or be hidden by
        // RLS for guests; either way countOf yields null / 0 and the UI
        // shows "—" rather than inventing a number.
        countOf(
          supabase
            .from("ministry_apps")
            .select("id", { count: "exact", head: true })
            .eq("status", "published"),
        ),
      ]);
      if (!active) return;
      setStats({ published, closingSoon, ministryApps });

      if (!complete) return;
      try {
        let query = supabase
          .from("opportunities")
          .select(
            "id,title,provider,deadline,application_url,verified,education_systems,tracks",
          )
          .eq("status", "published")
          .eq("stage", complete.stage as string)
          .contains("grades", [complete.grade as string])
          .gte("deadline", today)
          .or(
            `education_systems.eq.{},education_systems.cs.{${complete.education_system}}`,
          );
        query = complete.track
          ? query.or(`tracks.eq.{},tracks.cs.{${complete.track}}`)
          : query.eq("tracks", "{}");

        const { data, error } = await query.order("deadline", {
          ascending: true,
        });
        if (error) throw error;
        // Defense in depth (same as /dashboard): re-check the exact
        // segment client-side before rendering anything.
        const exact = ((data ?? []) as ClosingOpportunity[]).filter(
          (opportunity) =>
            (opportunity.education_systems.length === 0 ||
              opportunity.education_systems.includes(
                complete.education_system as string,
              )) &&
            (opportunity.tracks.length === 0 ||
              (complete.track !== null &&
                opportunity.tracks.includes(complete.track))),
        );
        if (active) setClosing(exact.slice(0, 3));
      } catch {
        if (active) setClosingError(true);
      }
    }

    load();
    return () => {
      active = false;
    };
  }, []);

  const signedIn = authState === "member" || authState === "incomplete";

  function statValue(value: number | null | undefined) {
    if (stats === null) return "…";
    if (value === null || value === undefined) return "—";
    // A 0 seen by a guest / incomplete profile may just be RLS hiding
    // every row, so it is not presented as a real zero.
    if (value === 0 && authState !== "member") return "—";
    return value.toLocaleString(locale);
  }

  const statItems = [
    {
      value: statValue(stats?.published),
      label: tr(
        "فرصة منشورة ولسه مفتوحة ظاهرة ليك",
        "Published, still-open opportunities visible to you",
      ),
    },
    {
      value: statValue(stats?.closingSoon),
      label: tr(
        `منها تقفل خلال ${CLOSING_WINDOW_DAYS} يوم`,
        `Of those, closing within ${CLOSING_WINDOW_DAYS} days`,
      ),
    },
    {
      value: statValue(stats?.ministryApps),
      label: tr(
        "تطبيق وزاري منشور ظاهر ليك",
        "Published ministry apps visible to you",
      ),
    },
  ];

  return (
    <div className="space-y-10 py-4 sm:space-y-14 sm:py-6">
      {/* Hero */}
      <section className="relative overflow-hidden rounded-[24px] border border-slate-200 bg-white px-4 py-6 shadow-sm sm:px-7 sm:py-9">
        <svg
          aria-hidden="true"
          viewBox="0 0 220 220"
          className="pointer-events-none absolute -top-20 end-[-4rem] h-56 w-56 text-violet-700 opacity-[0.13]"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.4"
        >
          <circle cx="110" cy="110" r="100" />
          <circle cx="110" cy="110" r="72" />
          <circle cx="110" cy="110" r="44" />
          <circle cx="110" cy="110" r="5" fill="currentColor" stroke="none" />
          <path d="M110 10v28M110 182v28M10 110h28M182 110h28" />
        </svg>
        <svg
          aria-hidden="true"
          viewBox="0 0 120 60"
          className="pointer-events-none absolute bottom-3 start-3 h-12 w-24 text-violet-700 opacity-20"
          fill="currentColor"
        >
          {Array.from({ length: 4 }, (_, row) =>
            Array.from({ length: 8 }, (_, col) => (
              <circle
                key={`${row}-${col}`}
                cx={6 + col * 15}
                cy={6 + row * 15}
                r="2"
              />
            )),
          )}
        </svg>

        <div className="relative grid items-center gap-7 lg:grid-cols-[1.05fr_0.95fr] lg:gap-10">
          <div className="min-w-0">
            <p className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-[13px] font-extrabold text-violet-700">
              <span aria-hidden="true">◎</span>
              {tr("منصة فرص الطلاب المصريين", "For Egyptian students")}
            </p>
            <h1 className="mt-3.5 text-[28px] font-extrabold leading-9 sm:text-4xl sm:leading-[3rem] lg:text-[42px] lg:leading-[3.4rem]">
              {tr(
                "فرصتك الجاية مش هتضيع منك",
                "Your next opportunity won't pass you by",
              )}
            </h1>
            <p className="mt-3 max-w-xl text-[15px] leading-7 text-slate-600 sm:text-base sm:leading-8">
              {tr(
                "منح وتدريبات ومسابقات مجانية مناسبة لبياناتك بالضبط، مع مصدر واضح وموعد نهائي معروف — وكورساتك وملاحظاتك ومواعيدك ومساعد SUMM في مكان واحد.",
                "Free scholarships, trainings, and competitions matched to your exact profile, with a clear source and deadline — plus your courses, notes, deadlines, and SUMM Assistant in one place.",
              )}
            </p>
            <div className="mt-5 flex flex-wrap gap-2.5">
              {signedIn ? (
                <>
                  <Link
                    href="/dashboard"
                    className="inline-flex min-h-11 items-center justify-center rounded-full bg-violet-700 px-6 py-2.5 font-bold text-white"
                  >
                    {tr("شوف فرصي", "See my opportunities")}
                  </Link>
                  <Link
                    href="/assistant"
                    className="inline-flex min-h-11 items-center justify-center rounded-full border border-violet-700 px-6 py-2.5 font-bold text-violet-700"
                  >
                    <span aria-hidden="true">◎ </span>
                    {tr("اسأل مساعد SUMM", "Ask SUMM Assistant")}
                  </Link>
                </>
              ) : (
                <>
                  <Link
                    href="/signup"
                    className="inline-flex min-h-11 items-center justify-center rounded-full bg-violet-700 px-6 py-2.5 font-bold text-white"
                  >
                    {tr("ابدأ دلوقتي مجانًا", "Start now for free")}
                  </Link>
                  <Link
                    href="/dashboard"
                    className="inline-flex min-h-11 items-center justify-center rounded-full border border-violet-700 px-6 py-2.5 font-bold text-violet-700"
                  >
                    {tr("شوف فرصي", "See my opportunities")}
                  </Link>
                </>
              )}
            </div>
            <ul className="mt-5 flex flex-wrap gap-x-4 gap-y-1.5 text-[13px] font-bold text-slate-600">
              {[
                tr("عزل كامل حسب بياناتك", "Fully isolated to your profile"),
                tr("مصدر واضح لكل فرصة", "A clear source for every opportunity"),
                tr("من غير زحمة مراحل تانية", "No noise from other stages"),
              ].map((item) => (
                <li key={item} className="inline-flex items-center gap-1.5">
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="h-3.5 w-3.5 text-violet-700"
                  >
                    <path d="m4.5 12.5 5 5 10-11" />
                  </svg>
                  {item}
                </li>
              ))}
            </ul>
          </div>

          <HeroPreviewCards />
        </div>
      </section>

      {/* Real stats only */}
      <section aria-label={tr("أرقام حقيقية من المنصة", "Real numbers from the platform")}>
        <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
          {statItems.map((item) => (
            <div
              key={item.label}
              className="min-w-0 rounded-[20px] border border-slate-200 bg-white p-3 text-center shadow-sm sm:p-5"
            >
              <p className="text-2xl font-extrabold leading-8 text-violet-700 sm:text-3xl">
                {item.value}
              </p>
              <p className="mt-1 break-words text-[12.5px] leading-5 text-slate-600 sm:text-sm sm:leading-6">
                {item.label}
              </p>
            </div>
          ))}
        </div>
        <p className="mt-2.5 text-[13px] leading-6 text-slate-600">
          {tr(
            "الأرقام دي حقيقية من قاعدة البيانات وبتتحسب على اللي ظاهر لحسابك بس، لأن الفرص معزولة حسب بيانات كل طالب. لو ظهرت «—» فالرقم مش متاح لعرضه ليك دلوقتي — سجّل دخولك وكمّل بياناتك عشان تشوف أرقامك.",
            "These are real database counts of what is visible to your account only, because opportunities are isolated per student profile. A “—” means the number isn't available to show you right now — log in and complete your profile to see yours.",
          )}
        </p>
      </section>

      <HowItWorks />
      <AssistantExample />
      <PlatformSections />

      {/* Closing soon: members only, guests get a signup invite */}
      <section aria-labelledby="home-closing-title">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="max-w-2xl">
            <h2
              id="home-closing-title"
              className="text-xl font-extrabold leading-7 sm:text-2xl sm:leading-8"
            >
              {tr("فرص قربت تقفل", "Opportunities closing soon")}
            </h2>
            <p className="mt-1.5 text-[15px] leading-6 text-slate-600">
              {tr(
                "أقرب الفرص المنشورة المطابقة لبياناتك، مرتبة حسب الموعد النهائي.",
                "The nearest published opportunities matching your profile, ordered by deadline.",
              )}
            </p>
          </div>
          {authState === "member" ? (
            <Link
              href="/dashboard"
              className="inline-flex min-h-11 items-center justify-center rounded-full border border-violet-700 px-5 py-2 font-bold text-violet-700"
            >
              {tr("كل فرصي", "All my opportunities")}
            </Link>
          ) : null}
        </div>

        <div className="mt-4">
          {authState === "loading" ? (
            <div
              className="rounded-[20px] border border-slate-200 bg-white p-4 shadow-sm sm:p-5"
              aria-busy="true"
            >
              <p className="text-[15px] font-bold text-slate-600">
                {tr("جاري التحقق من حسابك...", "Checking your account...")}
              </p>
              <div aria-hidden="true" className="mt-3 space-y-2">
                <div className="h-2.5 w-2/3 rounded-full bg-slate-200" />
                <div className="h-2.5 w-1/2 rounded-full bg-slate-200" />
              </div>
            </div>
          ) : authState === "guest" ? (
            <div className="rounded-[20px] border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
              <h3 className="text-[16px] font-extrabold leading-6">
                {tr(
                  "سجّل دخولك عشان تشوف فرصك القريبة",
                  "Log in to see your closing-soon opportunities",
                )}
              </h3>
              <p className="mt-1.5 max-w-2xl text-[14.5px] leading-7 text-slate-600">
                {tr(
                  "الفرص بتظهر بعد إكمال بياناتك بس، عشان كل طالب يشوف اللي يناسب مرحلته وصفه ونظام تعليمه — ومفيش حاجة من مساحة حد تاني تظهر لغيره.",
                  "Opportunities appear only after you complete your profile, so every student sees what fits their own stage, grade, and system — nothing from anyone else's space.",
                )}
              </p>
              <div className="mt-4 flex flex-wrap gap-2.5">
                <Link
                  href="/signup"
                  className="inline-flex min-h-11 items-center justify-center rounded-full bg-violet-700 px-6 py-2.5 font-bold text-white"
                >
                  {tr("ابدأ دلوقتي مجانًا", "Start now for free")}
                </Link>
                <Link
                  href="/login"
                  className="inline-flex min-h-11 items-center justify-center rounded-full border border-violet-700 px-6 py-2.5 font-bold text-violet-700"
                >
                  {tr("تسجيل الدخول", "Log in")}
                </Link>
              </div>
            </div>
          ) : authState === "incomplete" ? (
            <div className="rounded-[20px] border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
              <h3 className="text-[16px] font-extrabold leading-6">
                {tr("كمّل بياناتك الأول", "Complete your profile first")}
              </h3>
              <p className="mt-1.5 max-w-2xl text-[14.5px] leading-7 text-slate-600">
                {tr(
                  "لسه بياناتك مش كاملة، فمش هنعرض فرص لحد ما نعرف مرحلتك وصفك ونظام تعليمك بالضبط.",
                  "Your profile isn't complete yet, so we won't show opportunities until we know your exact stage, grade, and system.",
                )}
              </p>
              <Link
                href="/onboarding"
                className="mt-4 inline-flex min-h-11 items-center justify-center rounded-full bg-violet-700 px-6 py-2.5 font-bold text-white"
              >
                {tr("إكمال البيانات", "Complete my profile")}
              </Link>
            </div>
          ) : authState === "error" || closingError ? (
            <div className="rounded-[20px] border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
              <p className="text-[15px] leading-7 text-slate-600">
                {tr(
                  "تعذر تحميل فرصك القريبة دلوقتي. جرّب تحديث الصفحة، أو افتح فرصي مباشرة.",
                  "Couldn't load your closing-soon opportunities right now. Refresh the page, or open your opportunities directly.",
                )}
              </p>
              <Link
                href="/dashboard"
                className="mt-3 inline-flex min-h-11 items-center justify-center rounded-full border border-violet-700 px-6 py-2.5 font-bold text-violet-700"
              >
                {tr("شوف فرصي", "See my opportunities")}
              </Link>
            </div>
          ) : closing.length === 0 ? (
            <div className="rounded-[20px] border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
              <h3 className="text-[16px] font-extrabold leading-6">
                {tr("مفيش فرص مطابقة دلوقتي", "No matching opportunities right now")}
              </h3>
              <p className="mt-1.5 max-w-2xl text-[14.5px] leading-7 text-slate-600">
                {tr(
                  "لسه مفيش فرص منشورة ولسه مفتوحة مطابقة لبياناتك بالضبط. أول ما تتنشر فرصة تناسبك هتظهر هنا وفي فرصي.",
                  "There are no published, still-open opportunities matching your exact profile yet. As soon as one is published, it will appear here and in your opportunities.",
                )}
              </p>
            </div>
          ) : (
            <div className="grid gap-3 md:grid-cols-3">
              {closing.map((opportunity) => {
                const days = daysUntil(opportunity.deadline);
                return (
                  <article
                    key={opportunity.id}
                    className="flex min-w-0 flex-col rounded-[20px] border border-slate-200 bg-white p-4 shadow-sm"
                  >
                    <p className="break-words text-[13px] font-extrabold text-violet-700">
                      {opportunity.provider}
                    </p>
                    <h3 className="mt-1 break-words text-[16px] font-extrabold leading-6">
                      {opportunity.title}
                    </h3>
                    <p className="mt-2 text-[14px] leading-6 text-slate-600">
                      {tr("الموعد النهائي:", "Deadline:")}{" "}
                      {new Intl.DateTimeFormat(locale, {
                        day: "numeric",
                        month: "long",
                        year: "numeric",
                      }).format(new Date(`${opportunity.deadline}T00:00:00`))}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      <span className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[12.5px] font-extrabold text-violet-700">
                        {days <= 0
                          ? tr("بيقفل النهارده", "Closes today")
                          : days === 1
                            ? tr("فاضل يوم واحد", "1 day left")
                            : tr(`فاضل ${days} يوم`, `${days} days left`)}
                      </span>
                      {opportunity.verified ? (
                        <span className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[12.5px] font-bold text-slate-600">
                          {tr("مصدر موثّق", "Verified source")}
                        </span>
                      ) : null}
                    </div>
                    <div className="mt-4 md:mt-auto md:pt-4">
                      <a
                        href={opportunity.application_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex min-h-11 w-full items-center justify-center rounded-full bg-violet-700 px-5 py-2.5 font-bold text-white"
                      >
                        {tr("رابط التقديم", "Apply now")}
                      </a>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>

      <Faq />
      <FinalCta signedIn={signedIn} />
    </div>
  );
}
