"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { AchievementBadges } from "@/components/achievement-badges";
import { ShareSummButton } from "@/components/share-summ-button";
import { YearlyGoals } from "@/components/yearly-goals";
import { SummMark, SummPathStrip } from "@/components/summ-logo";
import { useLanguage } from "@/lib/i18n";
import { isCompleteStudentProfile } from "@/lib/ministry-apps";
import { ensureProfile, getCurrentUser, type Profile } from "@/lib/profile";
import { supabase } from "@/lib/supabase";
import {
  categoryLabel,
  opportunityCategoryOptions,
} from "@/lib/taxonomy";

type Opportunity = {
  id: string;
  title: string;
  provider: string;
  description: string;
  category: string;
  deadline: string;
  application_url: string;
  source_url: string;
  verified: boolean;
  last_verified_at: string | null;
  education_systems: string[];
  tracks: string[];
};

const CLOSING_WINDOW_DAYS = 14;

function daysLeft(deadline: string) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(`${deadline}T00:00:00`);
  return Math.round((target.getTime() - today.getTime()) / 86_400_000);
}

export default function DashboardPage() {
  const router = useRouter();
  const { locale, tr } = useLanguage();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      if (!supabase) {
        if (active) {
          setMessage(
            tr("المنصة غير مضبوطة بعد.", "The platform is not configured yet."),
          );
          setLoading(false);
        }
        return;
      }
      const user = await getCurrentUser();
      if (!user) {
        router.replace("/login");
        return;
      }
      try {
        const loadedProfile = await ensureProfile(user);
        // Study/university data is mandatory: an incomplete profile can
        // never enter the student space, even if onboarding_completed was
        // somehow set without the exact segment fields.
        if (!isCompleteStudentProfile(loadedProfile)) {
          router.replace("/onboarding");
          return;
        }
        if (!active) return;
        setProfile(loadedProfile);

        const today = new Date().toISOString().slice(0, 10);
        let queryBuilder = supabase
          .from("opportunities")
          .select(
            "id,title,provider,description,category,deadline,application_url,source_url,verified,last_verified_at,education_systems,tracks",
          )
          .eq("status", "published")
          .eq("stage", loadedProfile.stage as string)
          .contains("grades", [loadedProfile.grade as string])
          .gte("deadline", today)
          .or(
            `education_systems.eq.{},education_systems.cs.{${loadedProfile.education_system}}`,
          );

        queryBuilder = loadedProfile.track
          ? queryBuilder.or(`tracks.eq.{},tracks.cs.{${loadedProfile.track}}`)
          : queryBuilder.eq("tracks", "{}");

        const { data, error } = await queryBuilder.order("deadline", {
          ascending: true,
        });
        if (error) throw error;

        // Defense in depth: re-check the exact segment client-side (an
        // admin previewing as a student must not see other segments).
        const exact = ((data ?? []) as Opportunity[]).filter(
          (opportunity) =>
            (opportunity.education_systems.length === 0 ||
              opportunity.education_systems.includes(
                loadedProfile.education_system as string,
              )) &&
            (opportunity.tracks.length === 0 ||
              (loadedProfile.track !== null &&
                opportunity.tracks.includes(loadedProfile.track))),
        );
        if (active) setOpportunities(exact);
      } catch {
        if (active) {
          setMessage(
            tr(
              "تعذر تحميل فرصك الآن. حدّث الصفحة وحاول تاني.",
              "Couldn't load your opportunities. Refresh and try again.",
            ),
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
    // tr is stable per locale; reloading on language change is unnecessary.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return opportunities.filter((opportunity) => {
      if (category && opportunity.category !== category) return false;
      if (!needle) return true;
      return [opportunity.title, opportunity.provider, opportunity.description]
        .join(" ")
        .toLowerCase()
        .includes(needle);
    });
  }, [opportunities, query, category]);

  // Closing-soon first; "all opportunities" then lists the rest, so no
  // card is duplicated and the counts add up to the visible total.
  const closingSoon = filtered.filter(
    (opportunity) => daysLeft(opportunity.deadline) <= CLOSING_WINDOW_DAYS,
  );
  const closingIds = new Set(closingSoon.map((opportunity) => opportunity.id));
  const rest = filtered.filter((opportunity) => !closingIds.has(opportunity.id));

  function opportunityCard(opportunity: Opportunity) {
    const days = daysLeft(opportunity.deadline);
    return (
      <Card key={opportunity.id}>
        <p className="font-bold text-violet-700">
          {opportunity.provider} •{" "}
          {categoryLabel(profile?.stage ?? "", opportunity.category)}
        </p>
        <h3 className="mt-2 text-[20px] font-extrabold leading-7">
          {opportunity.title}
        </h3>
        <p className="mt-2.5 leading-7 text-slate-600">{opportunity.description}</p>
        <p className="mt-3.5 font-bold">
          {tr("الموعد النهائي:", "Deadline:")}{" "}
          {new Intl.DateTimeFormat(locale, {
            day: "numeric",
            month: "long",
            year: "numeric",
          }).format(new Date(`${opportunity.deadline}T00:00:00`))}
          {" • "}
          {days <= 0
            ? tr("بيقفل النهارده", "Closes today")
            : days === 1
              ? tr("فاضل يوم واحد", "1 day left")
              : tr(`فاضل ${days} يوم`, `${days} days left`)}
        </p>
        <p className="mt-1 text-sm text-slate-500">
          {opportunity.verified
            ? tr("مصدر موثق", "Verified source")
            : tr("لسه مش موثق", "Not verified yet")}
          {opportunity.last_verified_at
            ? ` • ${tr("آخر تحقق:", "Last verified:")} ${new Intl.DateTimeFormat(
                locale,
              ).format(new Date(opportunity.last_verified_at))}`
            : ""}
        </p>
        <div className="mt-4 flex flex-wrap gap-2.5">
          <a
            className="inline-flex min-h-11 items-center rounded-full bg-violet-700 px-5 py-2.5 font-bold text-white"
            href={opportunity.application_url}
            target="_blank"
            rel="noreferrer"
          >
            {tr("رابط التقديم", "Apply now")}
          </a>
          <a
            className="inline-flex min-h-11 items-center rounded-full border border-violet-700 px-5 py-2.5 font-bold text-violet-800"
            href={opportunity.source_url}
            target="_blank"
            rel="noreferrer"
          >
            {tr("المصدر", "Source")}
          </a>
        </div>
      </Card>
    );
  }

  if (loading) {
    return (
      <section className="py-8">
        <Card>
          <p className="font-bold">
            {tr("جاري تحميل فرصك...", "Loading your opportunities...")}
          </p>
        </Card>
      </section>
    );
  }

  const categories = profile?.stage
    ? opportunityCategoryOptions[profile.stage]
    : [];

  return (
    <section className="py-6 sm:py-8">
      <h1 className="text-[26px] font-extrabold leading-9 sm:text-3xl">
        {tr(
          `أهلًا، ${profile?.first_name || "بيك"}`,
          `Hello, ${profile?.first_name || "there"}`,
        )}
      </h1>

      {/* Identity path: opportunities → courses → deadlines → assistant.
          Plain navigation chips, no invented numbers. */}
      <div className="mt-3 min-w-0">
        <SummPathStrip className="h-7 w-full" />
        <nav
          aria-label={tr("مسارك في SUMM", "Your SUMM path")}
          className="mt-1 flex flex-wrap gap-2"
        >
          {[{ href: "/dashboard", label: tr("فرصي", "My opportunities") }].map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-bold text-slate-800 transition hover:border-violet-400 hover:bg-violet-50"
            >
              <span aria-hidden="true" className="h-2 w-2 rounded-full bg-[#00A99D]" />
              {item.label}
            </Link>
          ))}
          <Link
            href="/assistant"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-violet-700 bg-white px-4 py-2 text-sm font-bold text-violet-800 transition hover:bg-violet-50"
          >
            <SummMark className="h-5 w-5" />
            {tr("مساعد SUMM", "SUMM Assistant")}
          </Link>
          <Link
            href="/search"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-bold text-slate-800 transition hover:border-violet-400 hover:bg-violet-50"
          >
            {tr("بحث موحّد", "Unified search")}
          </Link>
          <Link
            href="/calendar"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-bold text-slate-800 transition hover:border-violet-400 hover:bg-violet-50"
          >
            {tr("تقويم إغلاق الفرص", "Closing calendar")}
          </Link>
          <ShareSummButton />
        </nav>
      </div>

      {profile?.stage === "university" && (
        <section aria-labelledby="university-apps-title" className="mt-4 rounded-[20px] border border-violet-200 bg-violet-50 p-4 shadow-sm">
          <h2 id="university-apps-title" className="text-lg font-extrabold text-violet-950">
            {tr("تطبيقات هتساعدك", "Apps that can help you")}
          </h2>
          <p className="mt-1 text-[15px] leading-6 text-violet-900">
            {tr("دليل تطبيقات وخدمات الجامعة المناسبة لسنتك وكليتك، وخطوات التسجيل فيها.", "University apps and services matched to your year and faculty, with registration steps.")}
          </p>
          <Link href="/university-apps" className="mt-3 inline-flex min-h-11 items-center rounded-full bg-violet-700 px-5 py-2.5 font-bold text-white">
            {tr("افتح تطبيقات هتساعدك", "Open Apps that can help you")}
          </Link>
        </section>
      )}

      {profile && <YearlyGoals userId={profile.id} />}
      {profile && <AchievementBadges userId={profile.id} />}

      {message && (
        <p className="mt-5 rounded-xl bg-amber-50 p-3 leading-7 text-amber-900">
          {message}
        </p>
      )}

      <div className="mt-5">
        <label className="sr-only" htmlFor="opportunity-search">
          {tr("ابحث في فرصك", "Search your opportunities")}
        </label>
        <input
          id="opportunity-search"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={tr("ابحث في فرصك...", "Search your opportunities...")}
          className="min-h-11 w-full rounded-full border border-slate-300 bg-white px-4 py-2.5 text-base"
        />
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            aria-pressed={category === ""}
            onClick={() => setCategory("")}
            className={`min-h-11 rounded-full border px-4 py-2 font-bold transition ${
              category === ""
                ? "border-violet-700 bg-violet-700 text-white"
                : "border-slate-200 bg-white text-slate-800 hover:border-violet-400 hover:bg-violet-50"
            }`}
          >
            {tr("كل الأنواع", "All types")}
          </button>
          {categories.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={category === option.value}
              onClick={() =>
                setCategory(category === option.value ? "" : option.value)
              }
              className={`min-h-11 rounded-full border px-4 py-2 font-bold transition ${
                category === option.value
                  ? "border-violet-700 bg-violet-700 text-white"
                  : "border-slate-200 bg-white text-slate-800 hover:border-violet-400 hover:bg-violet-50"
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      <section aria-labelledby="closing-soon-title" className="mt-8">
        <h2 id="closing-soon-title" className="text-xl font-extrabold sm:text-2xl">
          {tr("فرص قربت تقفل", "Closing soon")}{" "}
          <span className="text-base font-bold text-slate-600">
            ({closingSoon.length.toLocaleString(locale)})
          </span>
        </h2>
        <p className="mt-1 text-[14px] leading-6 text-slate-600">
          {tr(
            `فرصك المناسبة اللي تقفل خلال ${CLOSING_WINDOW_DAYS} يوم، الأقرب الأول.`,
            `Your matching opportunities closing within ${CLOSING_WINDOW_DAYS} days, nearest first.`,
          )}
        </p>
        {closingSoon.length === 0 ? (
          <Card className="mt-4">
            <p className="leading-7 text-slate-600">
              {filtered.length === 0 && opportunities.length > 0
                ? tr(
                    "مفيش فرص قريبة مطابقة لبحثك أو الفلتر الحالي.",
                    "No closing-soon opportunities match your search or filter.",
                  )
                : tr(
                    "مفيش فرص مناسبة ليك قربت تقفل دلوقتي.",
                    "No matching opportunities are closing soon right now.",
                  )}
            </p>
          </Card>
        ) : (
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {closingSoon.map(opportunityCard)}
          </div>
        )}
      </section>

      <section aria-labelledby="all-opportunities-title" className="mt-10">
        <h2
          id="all-opportunities-title"
          className="text-xl font-extrabold sm:text-2xl"
        >
          {tr("كل الفرص", "All opportunities")}{" "}
          <span className="text-base font-bold text-slate-600">
            ({rest.length.toLocaleString(locale)})
          </span>
        </h2>
        <p className="mt-1 text-[14px] leading-6 text-slate-600">
          {tr(
            "باقي الفرص المنشورة المناسبة ليك، بعد اللي قربت تقفل فوق.",
            "The rest of the published opportunities that fit you, after the closing-soon ones above.",
          )}
        </p>
        {rest.length === 0 ? (
          <Card className="mt-4">
            <p className="leading-7 text-slate-600">
              {opportunities.length === 0
                ? tr(
                    "لسه مفيش فرص منشورة مطابقة لبياناتك بالضبط. أول ما تتنشر فرصة تناسبك هتظهر هنا.",
                    "No published opportunities match your exact profile yet. As soon as one is published, it will appear here.",
                  )
                : filtered.length === 0
                  ? tr(
                      "مفيش فرص مطابقة لبحثك أو الفلتر الحالي. جرّب كلمة تانية أو شيل الفلتر.",
                      "No opportunities match your search or filter. Try another word or clear the filter.",
                    )
                  : tr(
                      "كل فرصك الحالية موجودة في قسم «فرص قربت تقفل» فوق.",
                      "All your current opportunities are in the closing-soon section above.",
                    )}
            </p>
          </Card>
        ) : (
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {rest.map(opportunityCard)}
          </div>
        )}
      </section>
    </section>
  );
}
