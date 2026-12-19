"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AppDirectoryCard, officialFaviconUrl } from "@/components/app-directory-card";
import {
  MessageBanner,
  StateCard,
  WorkspaceHeader,
  inputClass,
  labelClass,
  useWorkspaceProfile,
} from "@/components/workspace-ui";
import {
  friendlyWorkspaceError,
  universityAppColumns,
  universityAppMatchesProfile,
  type UniversityApp,
} from "@/lib/student-workspace";
import { eligibilitySearchTerms, matchesSearch } from "@/lib/engagement";
import { supabase, withTimeout } from "@/lib/supabase";
import { useLanguage } from "@/lib/i18n";

const pricingLabels: Record<UniversityApp["pricing_model"], string> = {
  free: "مجاني",
  freemium: "مجاني مع مزايا مدفوعة",
  paid: "مدفوع",
  student_discount: "خصم للطلاب",
  unknown: "السعر غير مؤكد",
};


const categoryLabels: Record<string, [string, string]> = {
  student_service: ["خدمات الطلاب", "Student services"],
  learning: ["تعليم وتدريب", "Learning"],
  productivity: ["إنتاجية وتنظيم", "Productivity"],
  career: ["مهنة وتوظيف", "Career"],
  finance: ["مال وتمويل", "Finance"],
  transport: ["مواصلات", "Transport"],
  health: ["صحة", "Health"],
  communication: ["تواصل", "Communication"],
  research: ["بحث علمي", "Research"],
  design: ["تصميم", "Design"],
  programming: ["برمجة", "Programming"],
  scholarships: ["منح وتبادل", "Scholarships"],
  entrepreneurship: ["ريادة أعمال", "Entrepreneurship"],
  language: ["لغات", "Languages"],
  books: ["كتب ومكتبات", "Books"],
  other: ["أخرى", "Other"],
};

export default function UniversityAppsPage() {
  const { profile, loadingProfile, profileError } = useWorkspaceProfile();
  const { language, locale, tr } = useLanguage();
  const [apps, setApps] = useState<UniversityApp[]>([]);
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [messageTone, setMessageTone] = useState<"info" | "error" | "success">("info");

  const load = useCallback(async () => {
    if (!profile || !supabase) {
      setLoading(false);
      return;
    }
    setLoading(true);
    // RLS is authoritative for students, but admins can read every row for
    // management. Re-apply the viewer's own exact university year,
    // faculty/track, and education system before rendering so an admin in
    // year 1 never sees an app restricted to later years.
    const client = supabase;
    const fetchApps = (columns: string) =>
      client
        .from("university_apps")
        .select(columns)
        .eq("status", "published")
        .order("sort_order", { ascending: true })
        .order("name", { ascending: true });
    let appsResult = await withTimeout(
      fetchApps(`${universityAppColumns},stage,grades,tracks,governorates`),
    ).catch(() => ({ data: null, error: new Error("timeout") }));
    if (appsResult.error && appsResult.error.message !== "timeout") {
      appsResult = await fetchApps(`${universityAppColumns},stage,grades,tracks`);
    }
    if (appsResult.error && appsResult.error.message !== "timeout") {
      // Pre-migration database (no stage/grades/tracks yet): university rows only.
      appsResult = await fetchApps(universityAppColumns);
    }
    const [savedResult] = await withTimeout(Promise.all([
      supabase
        .from("saved_university_apps")
        .select("university_app_id")
        .eq("user_id", profile.id),
    ])).catch(() => [{ data: null, error: new Error("timeout") }] as const);
    const error = appsResult.error ?? savedResult.error;
    if (error) {
      setMessage(friendlyWorkspaceError(error, "تعذر تحميل دليل التطبيقات الآن."));
      setMessageTone("error");
    } else {
      const matchedApps = ((appsResult.data ?? []) as unknown as UniversityApp[]).filter(
        (app) => universityAppMatchesProfile(app, profile),
      );
      const matchedIds = new Set(matchedApps.map((app) => app.id));
      setApps(matchedApps);
      setSavedIds(
        new Set(
          ((savedResult.data ?? []) as Array<{ university_app_id: string }>)
            .map((row) => row.university_app_id)
            .filter((id) => matchedIds.has(id)),
        ),
      );
    }
    setLoading(false);
  }, [profile]);

  useEffect(() => {
    if (profile) void load();
  }, [load, profile]);

  // Category filter choices come only from apps already visible to this
  // exact student segment.
  const visibleCategories = useMemo(
    () => [...new Set(apps.map((app) => app.category).filter(Boolean))].sort(),
    [apps],
  );
  const visibleApps = useMemo(() => {
    return apps.filter((app) => {
      if (categoryFilter !== "all" && app.category !== categoryFilter) return false;
      return matchesSearch(query, [
        app.name,
        app.provider,
        app.summary,
        app.description,
        app.category,
        pricingLabels[app.pricing_model],
        // Stage/grades(years)/systems/tracks/faculties labels+values.
        ...eligibilitySearchTerms({
          stage: app.stage ?? "university",
          grades: [...(app.grades ?? []), ...(app.university_years ?? [])],
          educationSystems: app.education_systems,
          tracks: app.tracks,
          faculties: app.faculties,
        }),
      ]);
    });
  }, [apps, categoryFilter, query]);

  async function toggleSaved(app: UniversityApp) {
    if (!profile || !supabase || busyId) return;
    setBusyId(app.id);
    const saved = savedIds.has(app.id);
    const result = saved
      ? await supabase
          .from("saved_university_apps")
          .delete()
          .eq("user_id", profile.id)
          .eq("university_app_id", app.id)
      : await supabase.from("saved_university_apps").insert({
          user_id: profile.id,
          university_app_id: app.id,
        });
    setBusyId(null);
    if (result.error) {
      setMessage(friendlyWorkspaceError(result.error, "تعذر تحديث التطبيقات المحفوظة."));
      setMessageTone("error");
      return;
    }
    setSavedIds((current) => {
      const next = new Set(current);
      if (saved) next.delete(app.id);
      else next.add(app.id);
      return next;
    });
    setMessage(saved ? "تمت إزالة التطبيق من المحفوظة." : "تم حفظ التطبيق.");
    setMessageTone("success");
  }

  if (loadingProfile) {
    return <StateCard title={tr("جاري تحميل دليل التطبيقات...", "Loading the app directory...")} description={tr("بنراجع بياناتك الأول.", "Checking your profile first.")} />;
  }
  if (profileError) return <StateCard title={tr("تعذر فتح الدليل", "Could not open the directory")} description={profileError} />;
  return (
    <section className="py-4 sm:py-6">
      <WorkspaceHeader
        title={tr("تطبيقات هتساعدك", "Apps that can help you")}
        description={tr("تطبيقات ومنصات منشورة ومتوافقة مع مرحلتك وصفك بالظبط، مع روابط وخطوات التسجيل.", "Published apps and platforms matched exactly to your stage and grade, with links and registration steps.")}
      />
      <MessageBanner message={message} tone={messageTone} />

      <div className="mt-4 grid min-w-0 gap-3">
        <label className={labelClass}>
          {tr("ابحث في الدليل", "Search the directory")}
          <input
            className={inputClass}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={tr("اسم التطبيق أو المرحلة أو السنة أو الكلية أو الشعبة", "App, stage, year, faculty, or track")}
          />
        </label>
        {visibleCategories.length > 1 && (
          <fieldset className="min-w-0">
            <legend className="mb-1.5 text-sm font-extrabold text-slate-600">
              {tr("التصنيف", "Category")}
            </legend>
            <div className="-mx-1 flex min-w-0 gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {["all", ...visibleCategories].map((category) => (
                <button
                  key={category}
                  type="button"
                  aria-pressed={categoryFilter === category}
                  onClick={() => setCategoryFilter(category)}
                  className={`min-h-11 shrink-0 rounded-full border px-3 py-1.5 text-sm font-bold transition ${
                    categoryFilter === category
                      ? "border-violet-700 bg-violet-700 text-white"
                      : "border-slate-200 bg-white text-slate-700 hover:border-violet-300 hover:bg-violet-50"
                  }`}
                >
                  {category === "all" ? tr("الكل", "All") : tr(...(categoryLabels[category] ?? [category, category]))}
                </button>
              ))}
            </div>
          </fieldset>
        )}
      </div>

      {loading ? (
        <StateCard title={tr("جاري تحميل التطبيقات...", "Loading apps...")} description={tr("بنطابق الدليل مع مرحلتك وصفك.", "Matching apps to your stage and grade.")} />
      ) : visibleApps.length === 0 && messageTone !== "error" ? (
        <StateCard
          title={apps.length === 0 ? "الدليل لسه بيتبني" : "مفيش نتيجة مطابقة"}
          description={
            apps.length === 0
              ? "لسه مفيش تطبيقات منشورة ومتحقق منها لمرحلتك وصفك. أول ما الإدارة تضيف تطبيق مناسب هيظهر هنا."
              : "جرّب كلمة بحث مختلفة أو شيل فلتر التصنيف."
          }
        />
      ) : (
        <div className="mt-4 grid min-w-0 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {visibleApps.map((app, index) => {
            const links = [
              (app.registration_url || app.website_url) && {
                href: (app.registration_url || app.website_url) as string,
                label: tr("إنشاء حساب / التسجيل", "Create account / Register"),
                primary: true,
              },
              app.registration_url &&
                app.website_url &&
                app.website_url !== app.registration_url && {
                  href: app.website_url,
                  label: tr("المنصة الرسمية", "Official platform"),
                },
              app.android_url && { href: app.android_url, label: "Android" },
              app.ios_url && { href: app.ios_url, label: "iPhone" },
              app.source_url && {
                href: app.source_url,
                label: tr("المصدر", "Source"),
              },
            ].filter(Boolean) as Array<{ href: string; label: string; primary?: boolean }>;
            return (
              <AppDirectoryCard
                key={app.id}
                name={app.name}
                brief={app.summary}
                logoUrl={app.logo_url}
                fallbackLogoUrl={officialFaviconUrl(app.website_url, app.registration_url, app.source_url)}
                saved={savedIds.has(app.id)}
                saveBusy={busyId === app.id}
                onToggleSaved={() => void toggleSaved(app)}
                saveLabel={tr("حفظ التطبيق", "Save app")}
                removeSavedLabel={tr("إزالة من المحفوظة", "Remove saved")}
                savingLabel={tr("جاري الحفظ...", "Saving...")}
                detailsLabel={tr("التفاصيل", "Details")}
                closeLabel={tr("إغلاق", "Close")}
                animationDelayMs={Math.min(index, 6) * 45}
                badges={
                  <div className="mt-3 flex flex-wrap gap-1.5 text-[13px] font-bold">
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-700">
                      {tr(...(categoryLabels[app.category] ?? [app.category, app.category]))}
                    </span>
                    <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-emerald-800">
                      {pricingLabels[app.pricing_model]}
                    </span>
                    <span className="rounded-full bg-violet-50 px-2.5 py-1 text-violet-800">
                      {app.verified ? "متحقق منه" : "لسه مش متحقق منه"}
                    </span>
                  </div>
                }
                detailLines={
                  <>
                    {app.provider && (
                      <p className="mt-2 break-words text-sm font-bold text-violet-700">
                        {app.provider}
                      </p>
                    )}
                    {app.price_note && (
                      <p className="mt-2 break-words text-sm leading-6 text-slate-600">
                        {app.price_note}
                      </p>
                    )}
                    {app.last_verified_at && (
                      <p className="mt-1.5 text-sm text-slate-500">
                        آخر تحقق:{" "}
                        {new Date(app.last_verified_at).toLocaleDateString(locale)}
                      </p>
                    )}
                  </>
                }
                description={app.description}
                stepsTitle={tr("خطوات إنشاء الحساب والتسجيل", "Account creation and registration steps")}
                steps={Array.isArray(app.registration_steps) ? app.registration_steps : []}
                requirementsTitle={tr("المطلوب", "Requirements")}
                requirements={app.requirements}
                links={links}
              />
            );
          })}
        </div>
      )}
    </section>
  );
}
