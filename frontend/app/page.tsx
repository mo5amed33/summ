"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  AssistantExample,
  Faq,
  FinalCta,
  HowItWorks,
  PlatformSections,
} from "@/components/home-sections";
import { HeroVideo } from "@/components/hero-video";
import { SummMark, SummPathStrip } from "@/components/summ-logo";
import { useLanguage } from "@/lib/i18n";
import { isCompleteStudentProfile } from "@/lib/ministry-apps";
import { fetchProfile, getCurrentUser, type Profile } from "@/lib/profile";
import { supabase } from "@/lib/supabase";

/**
 * Homepage data rules:
 * - The three stats are real platform-wide counts from the
 *   public_stats() RPC (published still-open opportunities, published
 *   free apps, registered students). They are aggregates only; no user
 *   rows are exposed, and publishing an approved discovery candidate
 *   increments the opportunity count immediately.
 * - If the RPC is unavailable (e.g. before its SQL runs) we show "—",
 *   never a made-up or per-user-visible number.
 * - Closing-soon opportunities live only in /dashboard (فرصي), never on
 *   the homepage.
 */

type AuthState = "loading" | "guest" | "incomplete" | "member" | "error";

type Stats = {
  opportunities: number | null;
  freeApps: number | null;
  users: number | null;
};

export default function HomePage() {
  const { locale, tr } = useLanguage();
  const [authState, setAuthState] = useState<AuthState>("loading");
  const [accountName, setAccountName] = useState("");
  const [isUniversity, setIsUniversity] = useState(false);
  const [stats, setStats] = useState<Stats | null>(null);

  useEffect(() => {
    let active = true;

    async function load() {
      if (!supabase) {
        if (active) {
          setAuthState("guest");
          setStats({ opportunities: null, freeApps: null, users: null });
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
          const metadata = user.user_metadata ?? {};
          const name = [
            profile?.first_name ||
              (typeof metadata.first_name === "string" ? metadata.first_name : ""),
            profile?.last_name ||
              (typeof metadata.last_name === "string" ? metadata.last_name : ""),
          ]
            .join(" ")
            .trim();
          if (active) {
            setAccountName(name);
            setIsUniversity(profile?.stage === "university");
          }
        }
      } catch {
        state = "error";
      }
      if (!active) return;
      setAuthState(state);

      try {
        const { data, error } = await supabase.rpc("public_stats");
        const row = Array.isArray(data) ? data[0] : data;
        if (!active) return;
        if (error || !row) {
          setStats({ opportunities: null, freeApps: null, users: null });
        } else {
          const num = (value: unknown) =>
            typeof value === "number" ? value : value == null ? null : Number(value);
          setStats({
            opportunities: num(row.opportunities),
            freeApps: num(row.free_apps),
            users: num(row.users),
          });
        }
      } catch {
        if (active) setStats({ opportunities: null, freeApps: null, users: null });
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
    if (value === null || value === undefined || Number.isNaN(value)) return "—";
    return value.toLocaleString(locale);
  }

  const statItems = [
    {
      value: statValue(stats?.opportunities),
      label: tr("فرصة منشورة ولسه مفتوحة", "Published, still-open opportunities"),
    },
    {
      value: statValue(stats?.freeApps),
      label: tr("تطبيق مجاني تقدر تستخدمه", "Free apps you can use"),
    },
    {
      value: statValue(stats?.users),
      label: tr("مستخدم مسجل على SUMM", "Registered SUMM users"),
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
              <SummMark className="h-5 w-5" />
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
              {authState === "loading" ? (
                // Neutral placeholder so a signed-in student never sees a
                // flash of guest CTAs (and vice versa) while the session
                // is still being checked.
                <span
                  aria-hidden="true"
                  className="inline-flex min-h-11 min-w-36 items-center justify-center rounded-full bg-slate-100 px-6 py-2.5 font-bold text-slate-500"
                >
                  …
                </span>
              ) : signedIn ? (
                <>
                  <Link
                    href="/dashboard"
                    className="inline-flex min-h-11 items-center justify-center rounded-full bg-violet-700 px-6 py-2.5 font-bold text-white"
                  >
                    {tr("فرصي", "My opportunities")}
                  </Link>
                  <Link
                    href="/settings"
                    className="inline-flex min-h-11 max-w-full items-center justify-center rounded-full border border-violet-700 px-6 py-2.5 font-bold text-violet-700"
                  >
                    <span className="break-words">
                      {accountName || tr("حسابي", "My account")}
                    </span>
                  </Link>
                </>
              ) : (
                <Link
                  href="/signup"
                  className="inline-flex min-h-11 items-center justify-center rounded-full bg-violet-700 px-6 py-2.5 font-bold text-white"
                >
                  {tr("سجّل الآن", "Register now")}
                </Link>
              )}
              <Link
                href="/assistant"
                className="inline-flex min-h-11 items-center justify-center rounded-full border border-violet-700 px-6 py-2.5 font-bold text-violet-700"
              >
                <SummMark className="me-1.5 h-5 w-5" />
                {tr("اسأل مساعد SUMM", "Ask SUMM Assistant")}
              </Link>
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

          <HeroVideo />
        </div>
        <SummPathStrip className="relative mt-6 h-8 w-full" />
      </section>

      {/* Real stats only */}
      <section aria-label={tr("أرقام حقيقية من المنصة", "Real numbers from the platform")}>
        <div className="grid grid-cols-3 gap-2 sm:gap-3">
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
            "أرقام حقيقية من قاعدة بيانات SUMM كلها، وبتزيد تلقائيًا كل ما فرصة جديدة تتنشر أو مستخدم جديد يسجل. لو ظهرت «—» فالرقم مش متاح دلوقتي.",
            "Real counts from the whole SUMM database, increasing automatically as new opportunities are published and new users register. A “—” means the number isn't available right now.",
          )}
        </p>
      </section>

      <HowItWorks />
      <AssistantExample />
      <PlatformSections isUniversity={isUniversity} />

      <Faq />
      <FinalCta
        signedIn={signedIn}
        accountName={accountName}
        loading={authState === "loading"}
      />
    </div>
  );
}
