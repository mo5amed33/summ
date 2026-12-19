"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AppDirectoryCard, officialFaviconUrl } from "@/components/app-directory-card";
import { CollapsibleSection } from "@/components/collapsible-section";
import {
  MessageBanner,
  StateCard,
  WorkspaceHeader,
  inputClass,
  labelClass,
  useWorkspaceProfile,
} from "@/components/workspace-ui";
import { useLanguage } from "@/lib/i18n";
import {
  isCompleteStudentProfile,
  localizedMinistryList,
  localizedMinistryText,
  ministryAppColumns,
  ministryAppMatchesProfile,
  ministryCategoryLabel,
  ministryCategoryOptions,
  ministryLabel,
  ministryOptions,
  type MinistryApp,
  type MinistryCategory,
  type MinistryCode,
} from "@/lib/ministry-apps";
import { eligibilitySearchTerms, matchesSearch } from "@/lib/engagement";
import { friendlyWorkspaceError } from "@/lib/student-workspace";
import { supabase, withTimeout } from "@/lib/supabase";

const pricingLabels: Record<
  MinistryApp["pricing_model"],
  { ar: string; en: string }
> = {
  free: { ar: "مجاني", en: "Free" },
  freemium: { ar: "حساب مجاني وبعض الخدمات برسوم", en: "Free account; some services may charge fees" },
  paid: { ar: "مدفوع", en: "Paid" },
  student_discount: { ar: "خصم للطلاب", en: "Student discount" },
  unknown: { ar: "السعر غير مؤكد", en: "Price not confirmed" },
};

export default function MinistryAppsPage() {
  const { profile, loadingProfile, profileError } = useWorkspaceProfile();
  const { language, locale, tr } = useLanguage();
  const [apps, setApps] = useState<MinistryApp[]>([]);
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");
  const [ministryFilter, setMinistryFilter] = useState<MinistryCode | "all">("all");
  const [categoryFilter, setCategoryFilter] = useState<MinistryCategory | "all">("all");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [messageTone, setMessageTone] = useState<"info" | "error" | "success">("info");

  const load = useCallback(async () => {
    if (!profile || !supabase || !isCompleteStudentProfile(profile)) {
      setLoading(false);
      return;
    }
    setLoading(true);
    // RLS returns only published rows matching the exact stage/grade/system/
    // track. The stage equality + exact client filter below are defense in
    // depth for admins, whose management policy can read every row.
    const fetchApps = (columns: string) =>
      supabase!
        .from("ministry_apps")
        .select(columns)
        .eq("status", "published")
        .eq("stage", profile.stage as string)
        .order("sort_order", { ascending: true })
        .order("name_ar", { ascending: true });
    const [appsResult, savedResult] = await withTimeout(Promise.all([
      (async () => {
        const withGov = await fetchApps(`${ministryAppColumns},governorates`);
        return withGov.error ? fetchApps(ministryAppColumns) : withGov;
      })(),
      supabase
        .from("saved_ministry_apps")
        .select("ministry_app_id")
        .eq("user_id", profile.id),
    ])).catch(() => [
      { data: null, error: new Error("timeout") },
      { data: null, error: new Error("timeout") },
    ] as const);
    const error = appsResult.error ?? savedResult.error;
    if (error) {
      setMessage(
        friendlyWorkspaceError(
          error,
          tr("تعذر تحميل تطبيقات الوزارات الآن.", "Could not load ministry apps right now."),
        ),
      );
      setMessageTone("error");
    } else {
      const exactApps = ((appsResult.data ?? []) as unknown as MinistryApp[]).filter((app) =>
        ministryAppMatchesProfile(app, profile),
      );
      setApps(exactApps);
      setSavedIds(
        new Set(
          ((savedResult.data ?? []) as Array<{ ministry_app_id: string }>).map(
            (row) => row.ministry_app_id,
          ),
        ),
      );
    }
    setLoading(false);
  }, [profile, tr]);

  useEffect(() => {
    if (profile) void load();
  }, [load, profile]);

  // Filter choices are derived only from entries already visible to this
  // exact student segment, so no other stage's ministries/categories leak.
  const visibleMinistries = useMemo(
    () =>
      ministryOptions.filter((option) =>
        apps.some((app) => app.ministry_code === option.value),
      ),
    [apps],
  );
  const visibleCategories = useMemo(
    () =>
      ministryCategoryOptions.filter(
        (option) =>
          option.value !== "training" &&
          apps.some((app) => app.category === option.value),
      ),
    [apps],
  );
  const visibleApps = useMemo(() => {
    return apps.filter((app) => {
      if (ministryFilter !== "all" && app.ministry_code !== ministryFilter) return false;
      if (categoryFilter !== "all" && app.category !== categoryFilter) return false;
      return matchesSearch(query, [
        app.name_ar,
        app.name_en,
        app.provider_ar,
        app.provider_en,
        app.summary_ar,
        app.summary_en,
        app.description_ar,
        app.description_en,
        ministryLabel(app.ministry_code, "ar"),
        ministryLabel(app.ministry_code, "en"),
        ministryCategoryLabel(app.category, "ar"),
        ministryCategoryLabel(app.category, "en"),
        // Stage/grades/systems/tracks labels+values are searchable too.
        ...eligibilitySearchTerms({
          stage: app.stage,
          grades: app.grades,
          educationSystems: app.education_systems,
          tracks: app.tracks,
        }),
      ]);
    });
  }, [apps, categoryFilter, ministryFilter, query]);

  async function toggleSaved(app: MinistryApp) {
    if (!profile || !supabase || busyId) return;
    setBusyId(app.id);
    const saved = savedIds.has(app.id);
    const result = saved
      ? await supabase
          .from("saved_ministry_apps")
          .delete()
          .eq("user_id", profile.id)
          .eq("ministry_app_id", app.id)
      : await supabase.from("saved_ministry_apps").insert({
          user_id: profile.id,
          ministry_app_id: app.id,
        });
    setBusyId(null);
    if (result.error) {
      setMessage(
        friendlyWorkspaceError(
          result.error,
          tr("تعذر تحديث المحفوظة.", "Could not update saved apps."),
        ),
      );
      setMessageTone("error");
      return;
    }
    setSavedIds((current) => {
      const next = new Set(current);
      if (saved) next.delete(app.id);
      else next.add(app.id);
      return next;
    });
    setMessage(
      saved
        ? tr("تمت الإزالة من المحفوظة.", "Removed from saved apps.")
        : tr("تم الحفظ.", "Saved."),
    );
    setMessageTone("success");
  }

  if (loadingProfile) {
    return (
      <StateCard
        title={tr("جاري تحميل تطبيقات الوزارات...", "Loading ministry apps...")}
        description={tr("بنراجع مرحلتك وصفك الأول.", "Checking your stage and grade first.")}
      />
    );
  }
  if (profileError) {
    return (
      <StateCard
        title={tr("تعذر فتح الدليل", "Could not open the directory")}
        description={profileError}
      />
    );
  }
  if (!isCompleteStudentProfile(profile)) {
    return (
      <section className="py-4 sm:py-6">
        <WorkspaceHeader
          title={tr("تطبيقات الوزارات", "Ministry apps")}
          description={tr(
            "كل طالب يشوف فقط التطبيقات المناسبة لمرحلته وصفه ونظامه ومساره.",
            "Each student sees only apps matching their stage, grade, system, and track.",
          )}
        />
        <StateCard
          title={tr("كمّل بياناتك الأول", "Complete your profile first")}
          description={tr(
            "الدليل محتاج مرحلة وصف ونظام تعليم محددين عشان ما يعرضش محتوى مرحلة تانية.",
            "The directory needs your exact stage, grade, and education system so it never shows another stage.",
          )}
          actionHref="/dashboard"
          actionLabel={tr("الرجوع لفرصي", "Back to My opportunities")}
        />
      </section>
    );
  }

  return (
    <section className="py-4 sm:py-6">
      <WorkspaceHeader
        title={tr("تطبيقات الوزارات", "Ministry apps")}
        description={tr(
          "تطبيقات وخدمات رسمية من الوزارات والجهات الحكومية المصرية، بروابطها الرسمية. التدريبات والمنح مكانها فرصي بعد مراجعتها ونشرها.",
          "Official apps and services from Egyptian ministries and government bodies, with their official links. Trainings and grants belong in My opportunities after review and publishing.",
        )}
      />
      <MessageBanner message={message} tone={messageTone} />

      <div className="mt-4 grid min-w-0 gap-3">
        <div className="grid min-w-0 gap-3">
          <label className={labelClass}>
            {tr("ابحث في تطبيقات الوزارات", "Search ministry apps")}
            <input
              className={inputClass}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={tr("اسم التطبيق أو الوزارة أو المرحلة أو الصف أو الشعبة", "App, ministry, stage, grade, or track")}
            />
          </label>
        </div>

        {(visibleMinistries.length > 1 || visibleCategories.length > 1) && (
        <CollapsibleSection
          title={tr("الفرز", "Filters")}
          badge={
            ministryFilter !== "all" || categoryFilter !== "all"
              ? tr("مفعّل", "Active")
              : undefined
          }
          className="!mt-0"
        >
        <div className="grid gap-3">
        {visibleMinistries.length > 1 && (
          <fieldset className="min-w-0">
            <legend className="mb-1.5 text-sm font-extrabold text-slate-600">
              {tr("الوزارة", "Ministry")}
            </legend>
            <div className="-mx-1 flex min-w-0 gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {[{ value: "all" as const, labelAr: "كل الوزارات", labelEn: "All ministries" }, ...visibleMinistries].map(
                (option) => (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={ministryFilter === option.value}
                    onClick={() => setMinistryFilter(option.value)}
                    className={`min-h-11 shrink-0 rounded-full border px-3 py-1.5 text-sm font-bold transition ${
                      ministryFilter === option.value
                        ? "border-violet-700 bg-violet-700 text-white"
                        : "border-slate-200 bg-white text-slate-700 hover:border-violet-300 hover:bg-violet-50"
                    }`}
                  >
                    {language === "ar" ? option.labelAr : option.labelEn}
                  </button>
                ),
              )}
            </div>
          </fieldset>
        )}

        {visibleCategories.length > 1 && (
          <fieldset className="min-w-0">
            <legend className="mb-1.5 text-sm font-extrabold text-slate-600">
              {tr("التصنيف", "Category")}
            </legend>
            <div className="-mx-1 flex min-w-0 gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {[{ value: "all" as const, labelAr: "كل التصنيفات", labelEn: "All categories" }, ...visibleCategories].map(
                (option) => (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={categoryFilter === option.value}
                    onClick={() => setCategoryFilter(option.value)}
                    className={`min-h-11 shrink-0 rounded-full border px-3 py-1.5 text-sm font-bold transition ${
                      categoryFilter === option.value
                        ? "border-violet-700 bg-violet-700 text-white"
                        : "border-slate-200 bg-white text-slate-700 hover:border-violet-300 hover:bg-violet-50"
                    }`}
                  >
                    {language === "ar" ? option.labelAr : option.labelEn}
                  </button>
                ),
              )}
            </div>
          </fieldset>
        )}
        </div>
        </CollapsibleSection>
        )}
      </div>

      {loading ? (
        <StateCard
          title={tr("جاري تحميل التطبيقات...", "Loading apps...")}
          description={tr("بنطابق الدليل مع بياناتك بالضبط.", "Matching the directory to your exact profile.")}
        />
      ) : visibleApps.length === 0 && messageTone !== "error" ? (
        <StateCard
          title={
            apps.length === 0
              ? tr("لسه مفيش تطبيقات منشورة لبياناتك", "No published apps for your profile yet")
              : tr("مفيش نتيجة مطابقة", "No matching result")
          }
          description={
            apps.length === 0
              ? tr(
                  "أول ما الإدارة تنشر تطبيقًا وزاريًا متحققًا منه ومناسبًا لصفك ونظامك ومسارك هيظهر هنا.",
                  "When an admin publishes a verified ministry app matching your grade, system, and track, it will appear here.",
                )
              : tr(
                  "جرّب كلمة بحث مختلفة أو غيّر فلتر الوزارة أو التصنيف.",
                  "Try a different search or change the ministry/category filter.",
                )
          }
        />
      ) : (
        <div className="mt-4 grid min-w-0 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {visibleApps.map((app, index) => {
            const name = localizedMinistryText(language, app.name_ar, app.name_en);
            const provider = localizedMinistryText(language, app.provider_ar, app.provider_en);
            const summary = localizedMinistryText(language, app.summary_ar, app.summary_en);
            const description = localizedMinistryText(
              language,
              app.description_ar,
              app.description_en,
            );
            const priceNote = localizedMinistryText(
              language,
              app.price_note_ar,
              app.price_note_en,
            );
            const links = [
              app.registration_url && {
                href: app.registration_url,
                label: tr("إنشاء حساب / التسجيل", "Create account / Register"),
                primary: true,
              },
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
                name={name}
                brief={summary}
                logoUrl={app.logo_url}
                fallbackLogoUrl={officialFaviconUrl(app.website_url, app.registration_url, app.source_url)}
                saved={savedIds.has(app.id)}
                saveBusy={busyId === app.id}
                onToggleSaved={() => void toggleSaved(app)}
                saveLabel={tr("حفظ", "Save")}
                removeSavedLabel={tr("إزالة من المحفوظة", "Remove saved")}
                savingLabel={tr("جاري الحفظ...", "Saving...")}
                detailsLabel={tr("التفاصيل", "Details")}
                closeLabel={tr("إغلاق", "Close")}
                animationDelayMs={Math.min(index, 6) * 45}
                badges={
                  <div className="mt-3 flex flex-wrap gap-1.5 text-[13px] font-bold">
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-700">
                      {ministryCategoryLabel(app.category, language)}
                    </span>
                    <span className="rounded-full bg-violet-50 px-2.5 py-1 text-violet-800">
                      {ministryLabel(app.ministry_code, language)}
                    </span>
                    {app.pricing_model !== "unknown" && (
                      <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-emerald-800">
                        {pricingLabels[app.pricing_model][language]}
                      </span>
                    )}
                    <span className="rounded-full bg-violet-50 px-2.5 py-1 text-violet-800">
                      {app.verified
                        ? tr("متحقق منه", "Verified")
                        : tr("لسه مش متحقق منه", "Not verified yet")}
                    </span>
                  </div>
                }
                detailLines={
                  <>
                    {provider && (
                      <p className="mt-2 break-words text-sm font-bold text-violet-700">
                        {provider}
                      </p>
                    )}
                    {priceNote && (
                      <p className="mt-2 break-words text-sm leading-6 text-slate-600">
                        {priceNote}
                      </p>
                    )}
                    {app.last_verified_at && (
                      <p className="mt-1.5 text-sm text-slate-500">
                        {tr("آخر تحقق:", "Last verified:")}{" "}
                        {new Date(app.last_verified_at).toLocaleDateString(locale)}
                      </p>
                    )}
                  </>
                }
                description={description}
                stepsTitle={tr("خطوات إنشاء الحساب والتسجيل", "Account creation and registration steps")}
                steps={localizedMinistryList(
                  language,
                  app.registration_steps_ar,
                  app.registration_steps_en,
                )}
                requirementsTitle={tr("المطلوب", "Requirements")}
                requirements={localizedMinistryList(
                  language,
                  app.requirements_ar,
                  app.requirements_en,
                )}
                links={links}
              />
            );
          })}
        </div>
      )}
    </section>
  );
}
