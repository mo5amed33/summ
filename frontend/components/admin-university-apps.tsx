"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { DirectoryLogo } from "@/components/app-directory-card";
import { officialFaviconUrl } from "@/lib/logos";
import {
  inputClass,
  labelClass,
  MessageBanner,
} from "@/components/workspace-ui";
import {
  buildUniversityAppPayload,
  changeUniversityAppStage,
  changeUniversityAppSystems,
  emptyUniversityAppForm as emptyForm,
  formFromUniversityApp as formFromApp,
  isMissingStageColumns,
  isStaleUniversityAppWrite,
  slugifyUniversityApp as slugify,
  universityAppConcurrencyGuard,
  validateUniversityAppForm as validateForm,
  type UniversityAppForm as AppForm,
} from "@/lib/admin-university-apps";
import {
  friendlyWorkspaceError,
  universityAppColumns,
  type UniversityApp,
} from "@/lib/student-workspace";
import { supabase } from "@/lib/supabase";
import {
  educationSystemOptions,
  gradeOptions,
  opportunityTrackOptions,
  optionLabel,
  optionLabels,
  stageOptions,
  type Option,
  type Stage,
} from "@/lib/taxonomy";

/**
 * Helpful-apps rows live in university_apps for ALL stages (migration
 * 202612180006 added stage/grades/tracks). This admin must edit those
 * columns stage-scoped: previously it only edited the university
 * columns, so a youth/secondary row showed university pickers and its
 * real targeting was invisible/uneditable (leak risk, audit 2026-12-19).
 * For university rows, grades/tracks mirror university_years/faculties
 * (both pairs are honored by RLS + client matching, so they must never
 * diverge). Columns are loaded with a fallback for a database that has
 * not run 202612180006 yet; stage editing is then disabled, not faked.
 */
const extendedAppColumns = `${universityAppColumns},stage,grades,tracks,governorates,updated_at`;
const baseAppColumns = `${universityAppColumns},updated_at`;

type AppStatus = UniversityApp["status"];
type PricingModel = UniversityApp["pricing_model"];

const statusLabels: Record<AppStatus, string> = {
  draft: "مسودة",
  published: "منشور",
  archived: "مؤرشف",
};

const smallPrimaryButtonClass =
  "inline-flex min-h-11 items-center justify-center rounded-full bg-violet-700 px-3 py-1 text-[13px] font-bold leading-5 text-white transition hover:bg-violet-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-700";
const smallSecondaryButtonClass =
  "inline-flex min-h-11 items-center justify-center rounded-full border border-violet-700 px-3 py-1 text-[13px] font-bold leading-5 text-violet-800 transition hover:bg-violet-50 disabled:cursor-not-allowed disabled:border-slate-300 disabled:bg-slate-100 disabled:text-slate-600";
const smallDangerButtonClass =
  "inline-flex min-h-11 items-center justify-center rounded-full border border-red-300 px-3 py-1 text-[13px] font-bold leading-5 text-red-700 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:border-slate-300 disabled:bg-slate-100 disabled:text-slate-600";

const pricingOptions: Array<{ value: PricingModel; label: string }> = [
  { value: "free", label: "مجاني" },
  { value: "freemium", label: "مجاني مع مزايا مدفوعة" },
  { value: "paid", label: "مدفوع" },
  { value: "student_discount", label: "خصم للطلاب" },
  { value: "unknown", label: "السعر غير مؤكد" },
];

const categorySuggestions = [
  "student_service",
  "learning",
  "productivity",
  "career",
  "finance",
  "transport",
  "health",
  "communication",
  "research",
  "other",
];

function EligibilityPicker({
  label,
  hint,
  options,
  value,
  onChange,
}: {
  label: string;
  hint: string;
  options: Option[];
  value: string[];
  onChange: (value: string[]) => void;
}) {
  return (
    <fieldset className="min-w-0 rounded-xl bg-slate-50 p-2">
      <legend className="px-1 text-[13px] font-extrabold text-slate-800">{label}</legend>
      <p className="mt-0.5 text-xs leading-5 text-slate-500">{hint}</p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {options.map((option) => {
          const selected = value.includes(option.value);
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={selected}
              onClick={() =>
                onChange(
                  selected
                    ? value.filter((item) => item !== option.value)
                    : [...value, option.value],
                )
              }
              className={`min-h-11 rounded-full border px-2.5 py-1 text-[13px] font-bold leading-5 transition ${
                selected
                  ? "border-violet-700 bg-violet-700 text-white"
                  : "border-slate-200 bg-white text-slate-700 hover:border-violet-300 hover:bg-violet-50"
              }`}
            >
              {option.label}
            </button>
          );
        })}
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
        <span className="font-bold text-slate-600">
          {value.length === 0
            ? "المختار: الكل داخل المرحلة دي بس"
            : `المختار: ${value.length}`}
        </span>
        {value.length > 0 && (
          <button
            type="button"
            onClick={() => onChange([])}
            className="min-h-11 rounded-full px-2 text-xs font-bold text-violet-800 underline"
          >
            مسح الاختيار = الكل
          </button>
        )}
      </div>
    </fieldset>
  );
}

export function AdminUniversityApps({ adminId }: { adminId: string }) {
  const [apps, setApps] = useState<UniversityApp[]>([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState<AppForm>(emptyForm);
  const [editing, setEditing] = useState<UniversityApp | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [statusFilter, setStatusFilter] = useState<AppStatus | "all">("all");
  const [stageFilter, setStageFilter] = useState<Stage | "all">("all");
  const [stageColumnsAvailable, setStageColumnsAvailable] = useState(true);
  const [query, setQuery] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [messageTone, setMessageTone] = useState<"info" | "error" | "success">(
    "info",
  );

  const load = useCallback(async () => {
    if (!supabase) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const client = supabase;
    const fetchApps = (columns: string) =>
      client
        .from("university_apps")
        .select(columns)
        .order("sort_order", { ascending: true })
        .order("name", { ascending: true });
    let { data, error } = await fetchApps(extendedAppColumns);
    if (error && isMissingStageColumns(error)) {
      // Pre-202612180006 database: rows are university-only there.
      setStageColumnsAvailable(false);
      ({ data, error } = await fetchApps(baseAppColumns));
    } else if (!error) {
      setStageColumnsAvailable(true);
    }
    if (error) {
      setMessage(
        friendlyWorkspaceError(error, "تعذر تحميل دليل التطبيقات للإدارة."),
      );
      setMessageTone("error");
    } else {
      setApps((data ?? []) as unknown as UniversityApp[]);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const visibleApps = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return apps.filter((app) => {
      if (statusFilter !== "all" && app.status !== statusFilter) return false;
      if (stageFilter !== "all" && (app.stage ?? "university") !== stageFilter)
        return false;
      if (!normalized) return true;
      return `${app.name} ${app.provider ?? ""} ${app.summary} ${app.category} ${app.slug}`
        .toLowerCase()
        .includes(normalized);
    });
  }, [apps, query, stageFilter, statusFilter]);

  function update(patch: Partial<AppForm>) {
    setForm((current) => ({ ...current, ...patch }));
  }

  function changeStage(stage: Stage) {
    setForm((current) => changeUniversityAppStage(current, stage));
  }

  function changeSystems(educationSystems: string[]) {
    setForm((current) => changeUniversityAppSystems(current, educationSystems));
  }

  function startCreate() {
    setEditing(null);
    setForm({ ...emptyForm });
    setShowForm(true);
    setMessage("");
  }

  function startEdit(app: UniversityApp) {
    setEditing(app);
    setForm(formFromApp(app));
    setShowForm(true);
    setMessage("");
  }

  async function save() {
    if (!supabase || busyId) return;
    const errors = validateForm(form);
    if (errors.length > 0) {
      setMessage(errors.join(" "));
      setMessageTone("error");
      return;
    }

    setBusyId(editing?.id ?? "new");
    setMessage("");
    const payload = buildUniversityAppPayload(form, stageColumnsAvailable);

    const columns = stageColumnsAvailable
      ? extendedAppColumns
      : baseAppColumns;
    const result = editing
      ? await supabase
          .from("university_apps")
          .update(payload)
          .eq("id", universityAppConcurrencyGuard(editing).id)
          // Optimistic concurrency: never overwrite a row changed
          // since it was opened for editing.
          .eq("updated_at", universityAppConcurrencyGuard(editing).updated_at)
          .select(columns)
          .maybeSingle()
      : await supabase
          .from("university_apps")
          .insert({ ...payload, created_by: adminId })
          .select(columns)
          .single();

    setBusyId(null);
    if (result.error || !result.data) {
      const duplicate = result.error?.message.toLowerCase().includes("duplicate");
      setMessage(
        duplicate
          ? "الـSlug ده مستخدم لتطبيق تاني. غيّره وحاول تاني."
          : editing && isStaleUniversityAppWrite(result.error, result.data)
            ? "التطبيق اتغيّر من مكان تاني وانت بتعدّله؛ ما حفظناش فوق التغيير. القائمة اتحدّثت، راجعه وعدّل تاني."
            : friendlyWorkspaceError(result.error, "تعذر حفظ التطبيق."),
      );
      setMessageTone("error");
      if (editing && isStaleUniversityAppWrite(result.error, result.data)) void load();
      return;
    }

    const saved = result.data as unknown as UniversityApp;
    setApps((current) => {
      const next = editing
        ? current.map((app) => (app.id === saved.id ? saved : app))
        : [...current, saved];
      return next.sort(
        (a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name),
      );
    });
    setEditing(null);
    setForm({ ...emptyForm });
    setShowForm(false);
    setMessage(
      saved.status === "published"
        ? "تم حفظ التطبيق ونشره للطلاب المطابقين لمرحلته وصفّه ونظامه ومساره فقط."
        : "تم حفظ التطبيق. بالحالة الحالية مش ظاهر للطلاب.",
    );
    setMessageTone("success");
  }

  async function changeStatus(app: UniversityApp, status: AppStatus) {
    if (!supabase || busyId) return;
    if (
      status === "published" &&
      (!app.verified || !app.source_url || !app.last_verified_at)
    ) {
      setMessage(
        "قبل النشر، عدّل التطبيق وعلّمه كمتحقق منه وضيف رابط المصدر وتاريخ آخر تحقق.",
      );
      setMessageTone("error");
      return;
    }
    setBusyId(app.id);
    setMessage("");
    const { data, error } = await supabase
      .from("university_apps")
      .update({ status })
      .eq("id", universityAppConcurrencyGuard(app).id)
      .eq("updated_at", universityAppConcurrencyGuard(app).updated_at)
      .select(stageColumnsAvailable ? extendedAppColumns : baseAppColumns)
      .maybeSingle();
    setBusyId(null);
    if (error || !data) {
      setMessage(
        isStaleUniversityAppWrite(error, data)
          ? "التطبيق اتغيّر من مكان تاني؛ ما غيّرناش حالته. القائمة اتحدّثت."
          : friendlyWorkspaceError(error, "تعذر تغيير حالة التطبيق."),
      );
      setMessageTone("error");
      if (isStaleUniversityAppWrite(error, data)) void load();
      return;
    }
    const saved = data as unknown as UniversityApp;
    setApps((current) => current.map((item) => (item.id === saved.id ? saved : item)));
    setMessage(`بقت حالة «${saved.name}»: ${statusLabels[saved.status]}.`);
    setMessageTone("success");
  }

  async function deleteApp(app: UniversityApp) {
    if (!supabase || busyId) return;
    setBusyId(app.id);
    setMessage("");
    const { data: deleted, error } = await supabase
      .from("university_apps")
      .delete()
      .eq("id", universityAppConcurrencyGuard(app).id)
      .eq("updated_at", universityAppConcurrencyGuard(app).updated_at)
      .select("id")
      .maybeSingle();
    setBusyId(null);
    if (error || !deleted) {
      setMessage(
        isStaleUniversityAppWrite(error, deleted)
          ? "التطبيق اتغيّر من مكان تاني؛ ما حذفناهوش. القائمة اتحدّثت."
          : friendlyWorkspaceError(error, "تعذر حذف التطبيق."),
      );
      setMessageTone("error");
      if (isStaleUniversityAppWrite(error, deleted)) void load();
      return;
    }
    setApps((current) => current.filter((item) => item.id !== app.id));
    setConfirmDeleteId(null);
    if (editing?.id === app.id) {
      setEditing(null);
      setShowForm(false);
    }
    setMessage("تم حذف التطبيق نهائيًا من الدليل.");
    setMessageTone("success");
  }

  return (
    <Card id="university-apps-admin" className="mt-4 scroll-mt-20 p-3 sm:p-4">
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-base font-extrabold sm:text-lg">
            تطبيقات هتساعدك — كل المراحل
          </h2>
          <p className="mt-0.5 text-xs font-bold text-slate-500">
            {apps.length} تطبيق إجمالًا •{" "}
            {apps.filter((app) => app.status === "published").length} منشور
          </p>
        </div>
        {!showForm && (
          <button type="button" onClick={startCreate} className={smallPrimaryButtonClass}>
            + إضافة
          </button>
        )}
      </div>

      <MessageBanner message={message} tone={messageTone} />

      {showForm ? (
        <div className="mt-3 grid min-w-0 gap-2.5 border-t border-slate-100 pt-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold">
              {editing ? `تعديل: ${editing.name}` : "تطبيق جديد"}
            </h3>
            <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-bold text-amber-900">
              النشر يحتاج مصدرًا وتاريخ تحقق
            </span>
          </div>

          <div className="grid min-w-0 gap-2.5 sm:grid-cols-2">
            <label className={labelClass}>
              اسم التطبيق/الخدمة
              <input
                className={inputClass}
                value={form.name}
                onChange={(event) => {
                  const name = event.target.value;
                  update({
                    name,
                    slug: editing || form.slug ? form.slug : slugify(name),
                  });
                }}
              />
            </label>
            <label className={labelClass}>
              Slug بالإنجليزية
              <input
                className={inputClass}
                dir="ltr"
                placeholder="example-app"
                value={form.slug}
                onChange={(event) => update({ slug: event.target.value })}
              />
            </label>
            <label className={labelClass}>
              مقدم الخدمة
              <input
                className={inputClass}
                value={form.provider}
                onChange={(event) => update({ provider: event.target.value })}
              />
            </label>
            <label className={labelClass}>
              التصنيف
              <input
                className={inputClass}
                dir="ltr"
                list="university-app-categories"
                value={form.category}
                onChange={(event) => update({ category: event.target.value })}
              />
              <datalist id="university-app-categories">
                {categorySuggestions.map((category) => (
                  <option key={category} value={category} />
                ))}
              </datalist>
            </label>
            <label className={`${labelClass} sm:col-span-2`}>
              نبذة مختصرة
              <textarea
                className={`${inputClass} min-h-16 resize-y`}
                value={form.summary}
                onChange={(event) => update({ summary: event.target.value })}
              />
            </label>
            <label className={`${labelClass} sm:col-span-2`}>
              وصف إضافي
              <textarea
                className={`${inputClass} min-h-20 resize-y`}
                value={form.description}
                onChange={(event) => update({ description: event.target.value })}
              />
            </label>
          </div>

          <div className="grid min-w-0 gap-2.5 sm:grid-cols-2">
            {(
              [
                ["logoUrl", "رابط الشعار"],
                ["websiteUrl", "رابط الموقع"],
                ["registrationUrl", "رابط التسجيل"],
                ["androidUrl", "رابط Android"],
                ["iosUrl", "رابط iPhone"],
                ["sourceUrl", "رابط مصدر التحقق"],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className={labelClass}>
                {label}
                <input
                  className={inputClass}
                  type="url"
                  dir="ltr"
                  placeholder="https://..."
                  value={form[key]}
                  onChange={(event) => update({ [key]: event.target.value })}
                />
              </label>
            ))}
          </div>

          <div className="grid min-w-0 gap-2.5 sm:grid-cols-3">
            <label className={labelClass}>
              نموذج السعر
              <select
                className={inputClass}
                value={form.pricingModel}
                onChange={(event) =>
                  update({ pricingModel: event.target.value as PricingModel })
                }
              >
                {pricingOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <label className={labelClass}>
              الحالة
              <select
                className={inputClass}
                value={form.status}
                onChange={(event) =>
                  update({ status: event.target.value as AppStatus })
                }
              >
                {Object.entries(statusLabels).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className={labelClass}>
              ترتيب العرض
              <input
                className={inputClass}
                type="number"
                step="1"
                value={form.sortOrder}
                onChange={(event) => update({ sortOrder: event.target.value })}
              />
            </label>
            <label className={`${labelClass} sm:col-span-3`}>
              ملاحظة السعر
              <input
                className={inputClass}
                value={form.priceNote}
                onChange={(event) => update({ priceNote: event.target.value })}
              />
            </label>
          </div>

          <div className="grid min-w-0 gap-2.5">
            <fieldset className="min-w-0 rounded-xl bg-slate-50 p-2">
              <legend className="px-1 text-[13px] font-extrabold text-slate-800">
                مرحلة التطبيق
              </legend>
              <p className="mt-0.5 text-xs leading-5 text-slate-500">
                كل صف لمرحلة واحدة بس؛ تغيير المرحلة بيمسح الصفوف والأنظمة
                والمسارات عشان ما تتسربش قيم من مرحلة تانية.
                {!stageColumnsAvailable &&
                  " أعمدة المرحلة لسه مش موجودة في قاعدة البيانات، فالمرحلة مقفولة على الجامعة لحد تشغيل تحديث قاعدة البيانات."}
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {stageOptions.map((option) => {
                  const selected = form.stage === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={selected}
                      disabled={!stageColumnsAvailable && option.value !== "university"}
                      onClick={() => changeStage(option.value as Stage)}
                      className={`min-h-11 rounded-full border px-2.5 py-1 text-[13px] font-bold leading-5 transition disabled:cursor-not-allowed disabled:opacity-50 ${
                        selected
                          ? "border-violet-700 bg-violet-700 text-white"
                          : "border-slate-200 bg-white text-slate-700 hover:border-violet-300 hover:bg-violet-50"
                      }`}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </fieldset>
            <EligibilityPicker
              label={
                form.stage === "university"
                  ? "السنوات الجامعية المؤهلة"
                  : "الصفوف المؤهلة"
              }
              hint="سيبها فاضية لو التطبيق متاح لكل صفوف/سنوات المرحلة دي بس."
              options={gradeOptions[form.stage]}
              value={form.grades}
              onChange={(grades) => update({ grades })}
            />
            <EligibilityPicker
              label="أنظمة التعليم المؤهلة"
              hint="سيبها فاضية لو التطبيق متاح لكل أنظمة المرحلة دي بس."
              options={educationSystemOptions[form.stage]}
              value={form.educationSystems}
              onChange={changeSystems}
            />
            {form.stage !== "youth" && (
              <EligibilityPicker
                label={
                  form.stage === "university"
                    ? "الكليات المؤهلة"
                    : "المسارات المؤهلة"
                }
                hint="سيبها فاضية لو التطبيق متاح لكل مسارات/كليات المرحلة دي بس."
                options={opportunityTrackOptions(
                  form.stage,
                  form.educationSystems,
                )}
                value={form.tracks}
                onChange={(tracks) => update({ tracks })}
              />
            )}
          </div>

          <div className="grid min-w-0 gap-2.5 sm:grid-cols-2">
            <label className={labelClass}>
              خطوات التسجيل — كل خطوة في سطر
              <textarea
                className={`${inputClass} min-h-24 resize-y`}
                placeholder={"افتح رابط التسجيل\nسجل بالإيميل الجامعي\nفعّل الحساب من رسالة التأكيد"}
                value={form.registrationSteps}
                onChange={(event) =>
                  update({ registrationSteps: event.target.value })
                }
              />
            </label>
            <label className={labelClass}>
              المتطلبات — كل متطلب في سطر
              <textarea
                className={`${inputClass} min-h-24 resize-y`}
                placeholder={"إيميل جامعي\nكارنيه جامعة ساري"}
                value={form.requirements}
                onChange={(event) => update({ requirements: event.target.value })}
              />
            </label>
          </div>

          <div className="grid min-w-0 gap-2.5 rounded-xl bg-slate-50 p-2.5 sm:grid-cols-[auto_1fr] sm:items-end">
            <label className="flex min-h-11 items-center gap-2 text-sm font-bold text-slate-800">
              <input
                type="checkbox"
                className="h-4 w-4 accent-violet-700"
                checked={form.verified}
                onChange={(event) => update({ verified: event.target.checked })}
              />
              متحقق من المصدر
            </label>
            <label className={labelClass}>
              تاريخ آخر تحقق
              <input
                className={inputClass}
                type="date"
                value={form.lastVerifiedDate}
                onChange={(event) =>
                  update({ lastVerifiedDate: event.target.value })
                }
              />
            </label>
          </div>

          <div className="flex min-w-0 flex-wrap gap-2">
            <button
              type="button"
              disabled={Boolean(busyId)}
              onClick={() => void save()}
              className={smallPrimaryButtonClass}
            >
              {busyId
                ? "جاري الحفظ..."
                : form.status === "published"
                  ? "حفظ ونشر"
                  : "حفظ التطبيق"}
            </button>
            <button
              type="button"
              disabled={Boolean(busyId)}
              onClick={() => {
                setEditing(null);
                setForm({ ...emptyForm });
                setShowForm(false);
              }}
              className={smallSecondaryButtonClass}
            >
              إلغاء
            </button>
          </div>
        </div>
      ) : (
        <>
          <details className="mt-2"><summary className="flex min-h-11 cursor-pointer list-none items-center text-sm font-bold text-slate-600">فرز وبحث ▾</summary><div className="mt-3 grid min-w-0 gap-2 sm:grid-cols-[1fr_auto] sm:items-end">
            <label className={labelClass}>
              ابحث في الدليل
              <input
                className={inputClass}
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="الاسم أو مقدم الخدمة أو التصنيف"
              />
            </label>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ["all", "الكل"],
                  ["draft", "مسودات"],
                  ["published", "منشور"],
                  ["archived", "مؤرشف"],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={statusFilter === value}
                  onClick={() => setStatusFilter(value)}
                  className={`min-h-11 rounded-full border px-2.5 py-1 text-[13px] font-bold transition ${
                    statusFilter === value
                      ? "border-violet-700 bg-violet-700 text-white"
                      : "border-slate-200 bg-white text-slate-700 hover:border-violet-300 hover:bg-violet-50"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ["all", "كل المراحل"],
                  ...stageOptions.map(
                    (option) => [option.value, option.label] as const,
                  ),
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={stageFilter === value}
                  onClick={() => setStageFilter(value as Stage | "all")}
                  className={`min-h-11 rounded-full border px-2.5 py-1 text-[13px] font-bold transition ${
                    stageFilter === value
                      ? "border-violet-700 bg-violet-700 text-white"
                      : "border-slate-200 bg-white text-slate-700 hover:border-violet-300 hover:bg-violet-50"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
</details>
          {loading ? (
            <p className="mt-3 rounded-xl bg-slate-50 p-3 text-sm font-bold text-slate-600">
              جاري تحميل التطبيقات...
            </p>
          ) : visibleApps.length === 0 ? (
            <p className="mt-3 rounded-xl bg-slate-50 p-3 text-sm leading-6 text-slate-600">
              {apps.length === 0
                ? "الدليل فاضي لسه، وده مقصود لحد ما تضيف تطبيقات متحقق منها بنفسك."
                : "مفيش تطبيقات مطابقة للبحث أو الحالة دي."}
            </p>
          ) : (
            <div className="mt-3 grid min-w-0 gap-2">
              {visibleApps.map((app) => {
                const appStage = app.stage ?? "university";
                const gradeValues =
                  appStage === "university"
                    ? [...new Set([...app.university_years, ...(app.grades ?? [])])]
                    : (app.grades ?? []);
                const trackValues =
                  appStage === "university"
                    ? [...new Set([...app.faculties, ...(app.tracks ?? [])])]
                    : (app.tracks ?? []);
                const years =
                  gradeValues.length > 0
                    ? optionLabels(gradeOptions[appStage], gradeValues).join("، ")
                    : "كل الصفوف/السنوات";
                const faculties =
                  appStage === "youth"
                    ? "بدون مسار"
                    : trackValues.length > 0
                      ? optionLabels(
                          opportunityTrackOptions(
                            appStage,
                            app.education_systems,
                          ),
                          trackValues,
                        ).join("، ")
                      : "كل المسارات/الكليات";
                const systems =
                  app.education_systems.length > 0
                    ? optionLabels(
                        educationSystemOptions[appStage],
                        app.education_systems,
                      ).join("، ")
                    : "كل أنظمة المرحلة";
                const expanded = expandedId === app.id;
                return (
                  <article
                    key={app.id}
                    className="min-w-0 rounded-xl border border-slate-200 px-2.5 py-1.5"
                  >
                    <button
                      type="button"
                      aria-expanded={expanded}
                      onClick={() => {
                        if (expanded && confirmDeleteId === app.id) {
                          setConfirmDeleteId(null);
                        }
                        setExpandedId(expanded ? null : app.id);
                      }}
                      className="flex min-h-11 w-full min-w-0 items-center gap-2 text-start"
                    >
                      <span className="min-w-0 flex-1 truncate text-sm font-extrabold">
                        {app.name}
                      </span>
                      <span className="shrink-0 rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-bold text-violet-900">
                        {statusLabels[app.status]}
                      </span>
                      <span
                        aria-hidden="true"
                        className={`shrink-0 text-xs leading-none text-slate-500 transition-transform ${expanded ? "rotate-180" : ""}`}
                      >
                        ▾
                      </span>
                    </button>

                    {expanded && (
                      <div className="border-t border-slate-100 pb-1 pt-2">
                        <div className="flex min-w-0 items-start gap-2">
                          <DirectoryLogo name={app.name} logoUrl={app.logo_url} fallbackLogoUrl={officialFaviconUrl(app.website_url, app.registration_url, app.source_url)} className="h-9 w-9 rounded-xl text-sm" />
                          <div className="min-w-0 flex-1">
                            <p className="break-words text-xs font-bold text-violet-700">
                              {[app.provider, app.category].filter(Boolean).join(" • ")}
                            </p>
                            <p className="mt-1 break-words text-[13px] leading-5 text-slate-600">
                              {app.summary}
                            </p>
                          </div>
                        </div>

                        <dl className="mt-2 grid gap-1 text-xs leading-5 text-slate-600">
                          <div>
                            <dt className="inline font-extrabold text-slate-800">الأهلية: </dt>
                            <dd className="inline">
                              {optionLabel(stageOptions, appStage)} • {years} •{" "}
                              {faculties} • {systems}
                            </dd>
                          </div>
                          <div>
                            <dt className="inline font-extrabold text-slate-800">التحقق: </dt>
                            <dd className="inline">
                              {app.verified ? "متحقق منه" : "مش متحقق منه"}
                              {app.last_verified_at
                                ? ` • ${new Date(app.last_verified_at).toLocaleDateString("ar-EG")}`
                                : ""}
                            </dd>
                          </div>
                        <div>
                          <dt className="inline font-extrabold text-slate-800">الترتيب: </dt>
                          <dd className="inline">{app.sort_order}</dd>
                        </div>
                        </dl>

                      <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[13px] font-bold">
                        {(app.registration_url || app.website_url) && (
                          <a
                            href={app.registration_url || app.website_url || "#"}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex min-h-11 items-center text-violet-800"
                          >
                            التسجيل/الموقع
                          </a>
                        )}
                        {app.source_url && (
                          <a
                            href={app.source_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex min-h-11 items-center text-violet-800"
                          >
                            المصدر
                          </a>
                        )}
                      </div>

                        {confirmDeleteId === app.id ? (
                          <div className="mt-2 rounded-xl bg-red-50 p-2.5">
                            <p className="text-sm font-bold leading-5 text-red-900">
                              متأكد إنك عاوز تحذف «{app.name}» نهائيًا؟
                            </p>
                            <div className="mt-1.5 flex flex-wrap gap-1.5">
                              <button
                                type="button"
                                disabled={busyId === app.id}
                                onClick={() => void deleteApp(app)}
                                className="inline-flex min-h-11 items-center justify-center rounded-full bg-red-700 px-3 py-1 text-[13px] font-bold text-white disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-700"
                              >
                                {busyId === app.id ? "جاري الحذف..." : "أيوه، احذف"}
                              </button>
                              <button
                                type="button"
                                disabled={busyId === app.id}
                                onClick={() => setConfirmDeleteId(null)}
                                className={smallSecondaryButtonClass}
                              >
                                إلغاء
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              disabled={Boolean(busyId)}
                              onClick={() => startEdit(app)}
                              className={smallPrimaryButtonClass}
                            >
                              تعديل
                            </button>
                            {app.status !== "published" && (
                              <button
                                type="button"
                                disabled={Boolean(busyId)}
                                onClick={() => void changeStatus(app, "published")}
                                className={smallSecondaryButtonClass}
                              >
                                نشر
                              </button>
                            )}
                            {app.status === "published" && (
                              <button
                                type="button"
                                disabled={Boolean(busyId)}
                                onClick={() => void changeStatus(app, "archived")}
                                className={smallSecondaryButtonClass}
                              >
                                أرشفة
                              </button>
                            )}
                            {app.status === "archived" && (
                              <button
                                type="button"
                                disabled={Boolean(busyId)}
                                onClick={() => void changeStatus(app, "draft")}
                                className={smallSecondaryButtonClass}
                              >
                                رجوع لمسودة
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={Boolean(busyId)}
                              onClick={() => setConfirmDeleteId(app.id)}
                              className={smallDangerButtonClass}
                            >
                              حذف
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}
    </Card>
  );
}
