"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import {
  MessageBanner,
  StateCard,
  WorkspaceHeader,
  inputClass,
  labelClass,
  secondaryButtonClass,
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
import { profileSegment } from "@/lib/profile";
import { friendlyWorkspaceError } from "@/lib/student-workspace";
import { supabase } from "@/lib/supabase";
import { segmentLabels } from "@/lib/taxonomy";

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
  const [savedOnly, setSavedOnly] = useState(false);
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
    const [appsResult, savedResult] = await Promise.all([
      supabase
        .from("ministry_apps")
        .select(ministryAppColumns)
        .eq("status", "published")
        .eq("stage", profile.stage)
        .order("sort_order", { ascending: true })
        .order("name_ar", { ascending: true }),
      supabase
        .from("saved_ministry_apps")
        .select("ministry_app_id")
        .eq("user_id", profile.id),
    ]);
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
      const exactApps = ((appsResult.data ?? []) as MinistryApp[]).filter((app) =>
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
      ministryCategoryOptions.filter((option) =>
        apps.some((app) => app.category === option.value),
      ),
    [apps],
  );
  const visibleSavedCount = useMemo(
    () => apps.filter((app) => savedIds.has(app.id)).length,
    [apps, savedIds],
  );

  const visibleApps = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return apps.filter((app) => {
      if (ministryFilter !== "all" && app.ministry_code !== ministryFilter) return false;
      if (categoryFilter !== "all" && app.category !== categoryFilter) return false;
      if (savedOnly && !savedIds.has(app.id)) return false;
      if (!normalized) return true;
      return [
        app.name_ar,
        app.name_en,
        app.provider_ar,
        app.provider_en,
        app.summary_ar,
        app.summary_en,
        ministryLabel(app.ministry_code, "ar"),
        ministryLabel(app.ministry_code, "en"),
        ministryCategoryLabel(app.category, "ar"),
        ministryCategoryLabel(app.category, "en"),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(normalized);
    });
  }, [apps, categoryFilter, ministryFilter, query, savedIds, savedOnly]);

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
          "منصات وخدمات وزارية منشورة ومتحقق منها، مضبوطة على مرحلتك وصفك ونظامك ومسارك فقط.",
          "Published, verified ministry platforms and services matched only to your stage, grade, system, and track.",
        )}
      />
      {profile && (
        <p className="mt-3 break-words rounded-2xl bg-violet-50 px-3.5 py-3 text-[15px] font-bold leading-6 text-violet-900">
          {tr("العرض الحالي مضبوط على:", "Showing apps for:")}{" "}
          {segmentLabels(profileSegment(profile)).join(" • ")}
        </p>
      )}
      <MessageBanner message={message} tone={messageTone} />

      <div className="mt-4 grid min-w-0 gap-3">
        <div className="grid min-w-0 gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
          <label className={labelClass}>
            {tr("ابحث في تطبيقات الوزارات", "Search ministry apps")}
            <input
              className={inputClass}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={tr("اسم التطبيق أو الوزارة أو الخدمة", "App, ministry, or service name")}
            />
          </label>
          <button
            type="button"
            aria-pressed={savedOnly}
            onClick={() => setSavedOnly((current) => !current)}
            className={`min-h-11 rounded-full border px-4 py-2 text-[15px] font-bold transition ${
              savedOnly
                ? "border-violet-700 bg-violet-700 text-white"
                : "border-slate-200 bg-white text-slate-800"
            }`}
          >
            {tr("المحفوظة بس", "Saved only")} ({visibleSavedCount})
          </button>
        </div>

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
                    className={`min-h-10 shrink-0 rounded-full border px-3 py-1.5 text-sm font-bold transition ${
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
                    className={`min-h-10 shrink-0 rounded-full border px-3 py-1.5 text-sm font-bold transition ${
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

      {loading ? (
        <StateCard
          title={tr("جاري تحميل التطبيقات...", "Loading apps...")}
          description={tr("بنطابق الدليل مع بياناتك بالضبط.", "Matching the directory to your exact profile.")}
        />
      ) : visibleApps.length === 0 ? (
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
        <div className="mt-4 grid min-w-0 gap-3 md:grid-cols-2">
          {visibleApps.map((app, index) => {
            const saved = savedIds.has(app.id);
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
            const steps = localizedMinistryList(
              language,
              app.registration_steps_ar,
              app.registration_steps_en,
            );
            const requirements = localizedMinistryList(
              language,
              app.requirements_ar,
              app.requirements_en,
            );
            return (
              <Card
                key={app.id}
                className="summ-enter min-w-0 p-3.5 sm:p-4"
                style={{ animationDelay: `${Math.min(index, 6) * 45}ms` }}
              >
                <div className="flex min-w-0 items-start gap-3">
                  {app.logo_url ? (
                    // Admin-provided logos can live on arbitrary verified hosts.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={app.logo_url}
                      alt=""
                      className="h-11 w-11 shrink-0 rounded-2xl border border-slate-100 object-contain"
                      loading="lazy"
                    />
                  ) : (
                    <span
                      aria-hidden="true"
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-violet-100 text-lg font-extrabold text-violet-800"
                    >
                      {name.slice(0, 1)}
                    </span>
                  )}
                  <div className="min-w-0">
                    <h2 className="break-words text-lg font-extrabold leading-6">{name}</h2>
                    <p className="mt-0.5 break-words text-sm font-bold leading-5 text-violet-700">
                      {ministryLabel(app.ministry_code, language)}
                      {provider ? ` • ${provider}` : ""}
                    </p>
                  </div>
                </div>

                <p className="mt-3 break-words text-[15px] leading-6 text-slate-600">{summary}</p>
                {description && (
                  <p className="mt-2 break-words text-[15px] leading-6 text-slate-600">
                    {description}
                  </p>
                )}

                <div className="mt-3 flex flex-wrap gap-1.5 text-[13px] font-bold">
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-700">
                    {ministryCategoryLabel(app.category, language)}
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
                {priceNote && (
                  <p className="mt-2 break-words text-sm leading-6 text-slate-600">{priceNote}</p>
                )}
                {app.last_verified_at && (
                  <p className="mt-1.5 text-sm text-slate-500">
                    {tr("آخر تحقق:", "Last verified:")}{" "}
                    {new Date(app.last_verified_at).toLocaleDateString(locale)}
                  </p>
                )}

                {(steps.length > 0 || requirements.length > 0) && (
                  <details className="group mt-3 rounded-2xl bg-slate-50 px-3.5 py-2.5">
                    <summary className="min-h-8 cursor-pointer list-none font-extrabold text-slate-800 marker:hidden">
                      {tr("خطوات التسجيل والمتطلبات", "Registration steps and requirements")}
                      <span aria-hidden="true" className="ms-1 inline-block transition group-open:rotate-180">
                        ⌄
                      </span>
                    </summary>
                    {steps.length > 0 && (
                      <div className="mt-2">
                        <h3 className="text-sm font-black">{tr("إزاي تسجل؟", "How to register")}</h3>
                        <ol className="mt-1.5 list-decimal space-y-1.5 ps-5 text-[15px] leading-6 text-slate-600">
                          {steps.map((step, stepIndex) => (
                            <li key={`${app.id}-step-${stepIndex}`} className="break-words">
                              {step}
                            </li>
                          ))}
                        </ol>
                      </div>
                    )}
                    {requirements.length > 0 && (
                      <div className="mt-3">
                        <h3 className="text-sm font-black">{tr("المطلوب", "Requirements")}</h3>
                        <ul className="mt-1.5 list-disc space-y-1 ps-5 text-[15px] leading-6 text-slate-600">
                          {requirements.map((requirement) => (
                            <li key={requirement} className="break-words">
                              {requirement}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </details>
                )}

                <div className="mt-3.5 grid grid-cols-2 gap-2 min-[430px]:flex min-[430px]:flex-wrap">
                  {app.registration_url && (
                    <a
                      href={app.registration_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-11 items-center justify-center rounded-full bg-violet-700 px-4 py-2 text-center text-[15px] font-bold text-white transition hover:bg-violet-800"
                    >
                      {tr("رابط التسجيل", "Register")}
                    </a>
                  )}
                  {app.website_url && app.website_url !== app.registration_url && (
                    <a href={app.website_url} target="_blank" rel="noreferrer" className={secondaryButtonClass}>
                      {tr("الموقع الرسمي", "Official site")}
                    </a>
                  )}
                  {app.android_url && (
                    <a href={app.android_url} target="_blank" rel="noreferrer" className={secondaryButtonClass}>
                      Android
                    </a>
                  )}
                  {app.ios_url && (
                    <a href={app.ios_url} target="_blank" rel="noreferrer" className={secondaryButtonClass}>
                      iPhone
                    </a>
                  )}
                  {app.source_url && (
                    <a href={app.source_url} target="_blank" rel="noreferrer" className={secondaryButtonClass}>
                      {tr("المصدر", "Source")}
                    </a>
                  )}
                  <button
                    type="button"
                    disabled={busyId === app.id}
                    onClick={() => void toggleSaved(app)}
                    className={secondaryButtonClass}
                  >
                    {busyId === app.id
                      ? tr("جاري الحفظ...", "Saving...")
                      : saved
                        ? tr("إزالة من المحفوظة", "Remove saved")
                        : tr("حفظ", "Save")}
                  </button>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </section>
  );
}
