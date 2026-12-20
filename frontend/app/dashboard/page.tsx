"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { AchievementBadges } from "@/components/achievement-badges";
import { YearlyGoals } from "@/components/yearly-goals";
import { useLanguage } from "@/lib/i18n";
import { isCompleteStudentProfile } from "@/lib/ministry-apps";
import { ensureProfile, getCurrentUser, type Profile } from "@/lib/profile";
import { supabase, withTimeout } from "@/lib/supabase";
import { PastelIcon, type PastelIconName, type PastelTone } from "@/components/pastel-icon";
import { cairoDaysLeft, cairoTodayKey } from "@/lib/dates";
import { isHttpUrl } from "@/lib/links";
import { matchesSearch } from "@/lib/engagement";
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
  governorates: string[];
};

const CLOSING_WINDOW_DAYS = 14;

// Deadlines are Egyptian calendar dates: count days in Cairo time,
// not the device timezone.
const daysLeft = cairoDaysLeft;

export default function DashboardPage() {
  const router = useRouter();
  const { locale, tr } = useLanguage();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [openTile, setOpenTile] = useState<"goals" | "badges" | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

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
      try {
        const user = await getCurrentUser();
        if (!user) {
          router.replace("/login");
          return;
        }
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

        const today = cairoTodayKey();
        let queryBuilder = supabase
          .from("opportunities")
          .select(
            "id,title,provider,description,category,deadline,application_url,source_url,verified,last_verified_at,education_systems,tracks,governorates",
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

        const { data, error } = await withTimeout(
          queryBuilder.order("deadline", { ascending: true }),
        );
        if (error) throw error;

        // Defense in depth: re-check the exact segment client-side (an
        // admin previewing as a student must not see other segments).
        const exact = ((data ?? []) as Opportunity[]).filter(
          (opportunity) => opportunity.deadline.slice(0, 10) >= today,
        ).filter(
          (opportunity) =>
            ((opportunity.education_systems?.length ?? 0) === 0 ||
              opportunity.education_systems?.includes(
                loadedProfile.education_system as string,
              )) &&
            ((opportunity.tracks?.length ?? 0) === 0 ||
              (loadedProfile.track !== null &&
                opportunity.tracks?.includes(loadedProfile.track))) &&
            // Empty governorates = all governorates; restricted ones only
            // match the student's own governorate (never when unset).
            ((opportunity.governorates ?? []).length === 0 ||
              (loadedProfile.governorate !== null &&
                opportunity.governorates?.includes(loadedProfile.governorate))),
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
    return opportunities.filter((opportunity) => {
      if (category && opportunity.category !== category) return false;
      return matchesSearch(query, [
        opportunity.title,
        opportunity.provider,
        opportunity.description,
      ]);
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
    const expanded = expandedIds.has(opportunity.id);
    return (
      <article
        key={opportunity.id}
        className="min-w-0 w-full rounded-2xl border border-slate-200 bg-white p-3 shadow-sm"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="break-words text-[15px] font-extrabold leading-5">
              {opportunity.title}
            </h3>
            <p className="mt-0.5 break-words text-[13px] font-bold leading-4 text-violet-700">
              {opportunity.provider}
            </p>
          </div>
          <span className="shrink-0 rounded-full bg-violet-50 px-2 py-0.5 text-[12px] font-bold text-violet-800">
            {categoryLabel(profile?.stage ?? "", opportunity.category)}
          </span>
        </div>
        <p className="mt-1 text-[13px] font-bold leading-4 text-slate-700">
          {tr("الموعد النهائي:", "Deadline:")}{" "}
          {new Intl.DateTimeFormat(locale, {
            day: "numeric",
            month: "long",
            year: "numeric",
          }).format(new Date(`${opportunity.deadline}T12:00:00`))}
          {" • "}
          <span className={days <= 14 ? "text-orange-600" : ""}>
            {days <= 0
              ? tr("بيقفل النهارده", "Closes today")
              : days === 1
                ? tr("فاضل يوم واحد", "1 day left")
                : tr(`فاضل ${days.toLocaleString(locale)} يوم`, `${days} days left`)}
          </span>
        </p>
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() =>
            setExpandedIds((current) => {
              const next = new Set(current);
              if (next.has(opportunity.id)) next.delete(opportunity.id);
              else next.add(opportunity.id);
              return next;
            })
          }
          className="mt-1 inline-flex min-h-11 items-center gap-1 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-[13px] font-bold text-violet-800 transition hover:border-violet-400 hover:bg-violet-50"
        >
          {expanded ? tr("اقفل التفاصيل", "Hide details") : tr("التفاصيل", "Details")}
          <span
            aria-hidden="true"
            className={`leading-none transition-transform ${expanded ? "rotate-180" : ""}`}
          >
            ▾
          </span>
        </button>
        {expanded && (
          <div className="summ-enter mt-3 border-t border-slate-100 pt-3">
            <p className="whitespace-pre-line break-words text-[14px] leading-6 text-slate-600">
              {opportunity.description}
            </p>
            <p className="mt-2 text-[12.5px] leading-5 text-slate-500">
              {opportunity.verified
                ? tr("مصدر موثق", "Verified source")
                : tr("لسه مش موثق", "Not verified yet")}
              {opportunity.last_verified_at
                ? ` • ${tr("آخر تحقق:", "Last verified:")} ${new Intl.DateTimeFormat(
                    locale,
                  ).format(new Date(opportunity.last_verified_at))}`
                : ""}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {isHttpUrl(opportunity.application_url) ? (
                <a
                  className="inline-flex min-h-11 items-center rounded-full bg-violet-700 px-4 py-1.5 text-[13px] font-bold text-white"
                  href={opportunity.application_url}
                  target="_blank"
                  rel="noreferrer"
                >
                  {tr("رابط التقديم", "Apply now")}
                </a>
              ) : (
                <span className="inline-flex min-h-11 items-center rounded-full bg-slate-100 px-4 py-1.5 text-[13px] font-bold text-slate-500">
                  {tr("رابط التقديم مش متاح حاليًا", "Application link unavailable")}
                </span>
              )}
              {isHttpUrl(opportunity.source_url) && (
                <a
                  className="inline-flex min-h-11 items-center rounded-full border border-violet-700 px-4 py-1.5 text-[13px] font-bold text-violet-800"
                  href={opportunity.source_url}
                  target="_blank"
                  rel="noreferrer"
                >
                  {tr("المصدر", "Source")}
                </a>
              )}
            </div>
          </div>
        )}
      </article>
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
    <section className="py-3 sm:py-5">
      <h1 className="summ-page-title">
        {tr(
          `أهلًا، ${profile?.first_name || "بيك"}`,
          `Hello, ${profile?.first_name || "there"}`,
        )}
      </h1>

      {profile &&
        profile.institution_name !== undefined &&
        !profile.institution_name?.trim() && (
          <div
            role="alert"
            className="mt-3 flex flex-wrap items-center gap-2 rounded-2xl border border-amber-300 bg-amber-50 p-3 text-amber-950"
          >
            <p className="min-w-0 flex-1 text-[14px] font-bold leading-6">
              {tr(
                profile.stage === "university"
                  ? "لسه ناقص اسم جامعتك في ملفك، وهو إلزامي. كمّله من الإعدادات عشان ملفك يبقى كامل."
                  : "لسه ناقص اسم مدرستك في ملفك، وهو إلزامي. كمّله من الإعدادات عشان ملفك يبقى كامل.",
                profile.stage === "university"
                  ? "Your university name is missing from your profile and it is required. Add it in Settings to complete your profile."
                  : "Your school name is missing from your profile and it is required. Add it in Settings to complete your profile.",
              )}
            </p>
            <Link
              href="/settings?section=personal#personal"
              className="inline-flex min-h-11 shrink-0 items-center rounded-full bg-amber-600 px-4 py-2 text-[14px] font-extrabold text-white"
            >
              {tr("كمّل بياناتك", "Complete your details")}
            </Link>
          </div>
        )}

      {profile && (
        <>
          <div className="mt-2 grid grid-cols-3 gap-2 sm:gap-3">
            {(
              [
                {
                  id: "goals" as const,
                  icon: "target" as PastelIconName,
                  tone: "violet" as PastelTone,
                  label: tr("أهداف السنة", "Yearly goals"),
                },
                {
                  id: "badges" as const,
                  icon: "award" as PastelIconName,
                  tone: "amber" as PastelTone,
                  label: tr("شاراتك التحفيزية", "Your badges"),
                },
              ]
            ).map((tile) => (
              <button
                key={tile.id}
                type="button"
                aria-expanded={openTile === tile.id}
                onClick={() =>
                  setOpenTile((current) => (current === tile.id ? null : tile.id))
                }
                className={`flex min-h-[88px] w-full min-w-0 flex-col items-center justify-center gap-1.5 rounded-2xl border p-2 text-center shadow-sm transition ${
                  openTile === tile.id
                    ? "border-violet-700 bg-violet-700 text-white"
                    : "border-slate-200 bg-white text-slate-800 hover:border-violet-300 hover:bg-violet-50"
                }`}
              >
                <PastelIcon name={tile.icon} tone={tile.tone} />
                <span className="max-w-full break-words text-[13px] font-extrabold leading-4 [overflow-wrap:anywhere] sm:text-sm">
                  {tile.label}
                </span>
                <span
                  aria-hidden="true"
                  className={`text-sm leading-none transition-transform ${openTile === tile.id ? "rotate-180" : ""}`}
                >
                  ▾
                </span>
              </button>
            ))}
            <Link
              href="/university-apps"
              className="flex min-h-[88px] w-full min-w-0 flex-col items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-white p-2 text-center text-slate-800 shadow-sm transition hover:border-violet-300 hover:bg-violet-50"
            >
              <PastelIcon name="apps" tone="teal" />
              <span className="max-w-full break-words text-[13px] font-extrabold leading-4 [overflow-wrap:anywhere] sm:text-sm">
                {tr("تطبيقات هتساعدك", "Apps that can help you")}
              </span>
              <span aria-hidden="true" className="text-sm leading-none text-violet-700">
                ←
              </span>
            </Link>
          </div>
          {openTile && (
            <section className="summ-enter mt-3 rounded-[20px] border border-slate-200 bg-white p-4 shadow-sm">
              {openTile === "goals" ? (
                <YearlyGoals userId={profile.id} embedded />
              ) : (
                <AchievementBadges userId={profile.id} embedded />
              )}
            </section>
          )}
        </>
      )}

      {message && (
        <div role="alert" className="mt-5 rounded-xl bg-amber-50 p-3 leading-7 text-amber-900">
          <p>{message}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-1 inline-flex min-h-11 items-center rounded-full border border-amber-700 px-4 py-1.5 text-[13px] font-extrabold text-amber-900"
          >
            {tr("حاول تاني", "Try again")}
          </button>
        </div>
      )}

      <div className="mt-3">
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
      </div>

      <section aria-labelledby="closing-soon-title" className="mt-4">
        <h2 id="closing-soon-title" className="flex items-center gap-1.5 text-[16px] font-extrabold text-orange-700 dark:text-orange-300">
          <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-orange-500" />
          {tr("فرص قربت تقفل", "Closing soon")}{" "}
          <span className="text-base font-bold text-slate-600">
            ({closingSoon.length.toLocaleString(locale)})
          </span>
        </h2>
        {closingSoon.length === 0 && !message ? (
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
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {closingSoon.map(opportunityCard)}
          </div>
        )}
      </section>

      <section aria-labelledby="all-opportunities-title" className="mt-5">
        <div className="flex flex-wrap items-center gap-2">
          <h2
            id="all-opportunities-title"
            className="text-[16px] font-extrabold"
          >
            {tr("كل الفرص", "All opportunities")}{" "}
            <span className="text-base font-bold text-slate-600">
              ({rest.length.toLocaleString(locale)})
            </span>
          </h2>
          <button
            type="button"
            aria-expanded={filtersOpen}
            aria-label={tr("فرز حسب النوع", "Filter by type")}
            title={tr("فرز حسب النوع", "Filter by type")}
            onClick={() => setFiltersOpen((open) => !open)}
            className={`inline-flex min-h-11 items-center gap-1 rounded-full border px-3 py-1 text-sm font-bold transition ${
              category
                ? "border-violet-700 bg-violet-700 text-white"
                : "border-slate-200 bg-white text-violet-800 hover:border-violet-400 hover:bg-violet-50"
            }`}
          >
            {category
              ? categories.find((c) => c.value === category)?.label
              : tr("فرز", "Filter")}
            <span
              aria-hidden="true"
              className={`leading-none transition-transform ${filtersOpen ? "rotate-180" : ""}`}
            >
              ▾
            </span>
          </button>
        </div>
        {filtersOpen && (
          <div className="summ-enter mt-3">
      <div className="flex flex-wrap gap-2">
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
        )}
        {rest.length === 0 && !message ? (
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
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {rest.map(opportunityCard)}
          </div>
        )}
      </section>
    </section>
  );
}
