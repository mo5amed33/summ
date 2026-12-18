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
import {
  friendlyWorkspaceError,
  isUniversityProfile,
  universityAppColumns,
  universityAppMatchesProfile,
  type UniversityApp,
} from "@/lib/student-workspace";
import { supabase } from "@/lib/supabase";
import { useLanguage } from "@/lib/i18n";
import { segmentLabels } from "@/lib/taxonomy";
import { profileSegment } from "@/lib/profile";

const pricingLabels: Record<UniversityApp["pricing_model"], string> = {
  free: "مجاني",
  freemium: "مجاني مع مزايا مدفوعة",
  paid: "مدفوع",
  student_discount: "خصم للطلاب",
  unknown: "السعر غير مؤكد",
};

export default function UniversityAppsPage() {
  const { profile, loadingProfile, profileError } = useWorkspaceProfile();
  const { language, locale, tr } = useLanguage();
  const [apps, setApps] = useState<UniversityApp[]>([]);
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");
  const [savedOnly, setSavedOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [messageTone, setMessageTone] = useState<"info" | "error" | "success">("info");

  const load = useCallback(async () => {
    if (!profile || !supabase || !isUniversityProfile(profile)) {
      setLoading(false);
      return;
    }
    setLoading(true);
    // RLS is authoritative for students, but admins can read every row for
    // management. Re-apply the viewer's own exact university year,
    // faculty/track, and education system before rendering so an admin in
    // year 1 never sees an app restricted to later years.
    const [appsResult, savedResult] = await Promise.all([
      supabase
        .from("university_apps")
        .select(universityAppColumns)
        .eq("status", "published")
        .order("sort_order", { ascending: true })
        .order("name", { ascending: true }),
      supabase
        .from("saved_university_apps")
        .select("university_app_id")
        .eq("user_id", profile.id),
    ]);
    const error = appsResult.error ?? savedResult.error;
    if (error) {
      setMessage(friendlyWorkspaceError(error, "تعذر تحميل دليل تطبيقات الجامعة الآن."));
      setMessageTone("error");
    } else {
      const matchedApps = ((appsResult.data ?? []) as UniversityApp[]).filter(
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

  const visibleApps = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return apps.filter((app) => {
      if (savedOnly && !savedIds.has(app.id)) return false;
      if (!normalized) return true;
      return `${app.name} ${app.provider ?? ""} ${app.summary} ${app.category}`
        .toLowerCase()
        .includes(normalized);
    });
  }, [apps, query, savedIds, savedOnly]);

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
    return <StateCard title={tr("جاري تحميل دليل التطبيقات...", "Loading the app directory...")} description={tr("بنراجع بياناتك الجامعية الأول.", "Checking your university profile first.")} />;
  }
  if (profileError) return <StateCard title={tr("تعذر فتح الدليل", "Could not open the directory")} description={profileError} />;
  if (!isUniversityProfile(profile)) {
    return (
      <section className="py-4 sm:py-6">
        <WorkspaceHeader
          title={tr("تطبيقات هتساعدك", "Apps that can help you")}
          description={tr("الدليل ده مخصص لطلاب الجامعة فقط، عشان كل مرحلة تشوف المحتوى المناسب لها من غير خلط.", "This directory is only for university students, keeping each stage separate.")}
        />
        <StateCard
          title={tr("مش متاح لمرحلتك الحالية", "Not available for your stage")}
          description="لو بياناتك اتغيرت وبقيت طالب جامعي، ابعت طلب تغيير المرحلة من فرصي وبعد اعتماده هيظهر لك الدليل المناسب لكليتك وسنتك."
          actionHref="/dashboard"
          actionLabel={tr("الرجوع لفرصي", "Back to My opportunities")}
        />
      </section>
    );
  }

  return (
    <section className="py-4 sm:py-6">
      <WorkspaceHeader
        title={tr("تطبيقات هتساعدك", "Apps that can help you")}
        description={tr("تطبيقات وخدمات منشورة ومتوافقة مع سنتك وكليتك ونظام جامعتك، مع روابط وخطوات التسجيل.", "Published apps and services matching your year, faculty, and university system, with links and registration steps.")}
      />
      {profile && (
        <p className="mt-3 break-words rounded-2xl bg-violet-50 p-4 font-bold leading-7 text-violet-900">
          العرض الحالي مضبوط على: {segmentLabels(profileSegment(profile)).join(" • ")}
        </p>
      )}
      <MessageBanner message={message} tone={messageTone} />

      <div className="mt-4 grid min-w-0 gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
        <label className={labelClass}>
          {tr("ابحث في الدليل", "Search the directory")}
          <input
            className={inputClass}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="اسم التطبيق أو الخدمة"
          />
        </label>
        <button
          type="button"
          aria-pressed={savedOnly}
          onClick={() => setSavedOnly((current) => !current)}
          className={`min-h-11 rounded-full border px-4 py-2 text-[15px] font-bold ${
            savedOnly
              ? "border-violet-700 bg-violet-700 text-white"
              : "border-slate-200 bg-white text-slate-800"
          }`}
        >
          المحفوظة بس ({savedIds.size})
        </button>
      </div>

      {loading ? (
        <StateCard title={tr("جاري تحميل التطبيقات...", "Loading apps...")} description={tr("بنطابق الدليل مع كليتك وسنتك.", "Matching apps to your faculty and year.")} />
      ) : visibleApps.length === 0 ? (
        <StateCard
          title={apps.length === 0 ? "الدليل لسه بيتبني" : "مفيش نتيجة مطابقة"}
          description={
            apps.length === 0
              ? "لسه مفيش تطبيقات منشورة ومتحقق منها لكليتك وسنتك. أول ما الإدارة تضيف تطبيق مناسب هيظهر هنا."
              : "جرّب كلمة بحث مختلفة أو اعرض كل التطبيقات بدل المحفوظة بس."
          }
        />
      ) : (
        <div className="mt-4 grid min-w-0 gap-4 md:grid-cols-2">
          {visibleApps.map((app) => {
            const saved = savedIds.has(app.id);
            const steps = Array.isArray(app.registration_steps) ? app.registration_steps : [];
            return (
              <Card key={app.id} className="min-w-0 p-4">
                <div className="flex min-w-0 items-start gap-3">
                  {app.logo_url ? (
                    // Admin-provided logos can live on arbitrary verified hosts;
                    // a plain img avoids widening Next image remote patterns.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={app.logo_url}
                      alt=""
                      className="h-12 w-12 shrink-0 rounded-2xl border border-slate-100 object-contain"
                      loading="lazy"
                    />
                  ) : (
                    <span
                      aria-hidden="true"
                      className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-violet-100 text-xl font-extrabold text-violet-800"
                    >
                      {app.name.slice(0, 1)}
                    </span>
                  )}
                  <div className="min-w-0">
                    <h2 className="break-words text-xl font-extrabold">{app.name}</h2>
                    {app.provider && <p className="mt-1 break-words font-bold text-violet-700">{app.provider}</p>}
                  </div>
                </div>

                <p className="mt-4 break-words leading-7 text-slate-600">{app.summary}</p>
                {app.description && (
                  <p className="mt-2 break-words leading-7 text-slate-600">{app.description}</p>
                )}

                <div className="mt-4 flex flex-wrap gap-2 text-sm font-bold">
                  <span className="rounded-full bg-emerald-50 px-3 py-1 text-emerald-800">
                    {pricingLabels[app.pricing_model]}
                  </span>
                  <span className="rounded-full bg-slate-100 px-3 py-1 text-slate-700">{app.category}</span>
                  <span className="rounded-full bg-violet-50 px-3 py-1 text-violet-800">
                    {app.verified ? "متحقق منه" : "لسه مش متحقق منه"}
                  </span>
                </div>
                {app.price_note && <p className="mt-3 leading-7 text-slate-600">{app.price_note}</p>}
                {app.last_verified_at && (
                  <p className="mt-2 text-sm text-slate-500">
                    آخر تحقق: {new Date(app.last_verified_at).toLocaleDateString(locale)}
                  </p>
                )}

                {steps.length > 0 && (
                  <div className="mt-5">
                    <h3 className="font-black">إزاي تسجل؟</h3>
                    <ol className="mt-2 list-decimal space-y-2 pr-5 leading-7 text-slate-600">
                      {steps.map((step, index) => (
                        <li key={`${app.id}-step-${index}`} className="break-words">
                          {step}
                        </li>
                      ))}
                    </ol>
                  </div>
                )}
                {app.requirements.length > 0 && (
                  <div className="mt-4">
                    <h3 className="font-black">المطلوب</h3>
                    <ul className="mt-2 list-disc space-y-1 pr-5 leading-7 text-slate-600">
                      {app.requirements.map((requirement) => (
                        <li key={requirement} className="break-words">
                          {requirement}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="mt-5 grid grid-cols-2 gap-2 min-[430px]:flex min-[430px]:flex-wrap">
                  {(app.registration_url || app.website_url) && (
                    <a
                      href={app.registration_url || app.website_url || "#"}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-11 items-center justify-center rounded-xl bg-violet-700 px-4 py-2 text-center font-bold text-white"
                    >
                      {tr("التسجيل", "Register")}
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
                    {busyId === app.id ? "جاري الحفظ..." : saved ? "إزالة من المحفوظة" : "حفظ التطبيق"}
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
