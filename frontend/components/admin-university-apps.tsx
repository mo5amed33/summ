"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import {
  inputClass,
  labelClass,
  MessageBanner,
} from "@/components/workspace-ui";
import { isSafeExternalUrl } from "@/lib/site-settings";
import {
  friendlyWorkspaceError,
  universityAppColumns,
  type UniversityApp,
} from "@/lib/student-workspace";
import { supabase } from "@/lib/supabase";
import {
  educationSystemOptions,
  gradeOptions,
  optionLabels,
  trackOptions,
  type Option,
} from "@/lib/taxonomy";

type AppStatus = UniversityApp["status"];
type PricingModel = UniversityApp["pricing_model"];

type AppForm = {
  slug: string;
  name: string;
  provider: string;
  summary: string;
  description: string;
  category: string;
  logoUrl: string;
  websiteUrl: string;
  registrationUrl: string;
  androidUrl: string;
  iosUrl: string;
  pricingModel: PricingModel;
  priceNote: string;
  universityYears: string[];
  faculties: string[];
  educationSystems: string[];
  registrationSteps: string;
  requirements: string;
  sourceUrl: string;
  verified: boolean;
  lastVerifiedDate: string;
  status: AppStatus;
  sortOrder: string;
};

const emptyForm: AppForm = {
  slug: "",
  name: "",
  provider: "",
  summary: "",
  description: "",
  category: "student_service",
  logoUrl: "",
  websiteUrl: "",
  registrationUrl: "",
  androidUrl: "",
  iosUrl: "",
  pricingModel: "unknown",
  priceNote: "",
  universityYears: [],
  faculties: [],
  educationSystems: [],
  registrationSteps: "",
  requirements: "",
  sourceUrl: "",
  verified: false,
  lastVerifiedDate: "",
  status: "draft",
  sortOrder: "0",
};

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

function lines(value: string) {
  return value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function slugify(value: string) {
  return value
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

function formFromApp(app: UniversityApp): AppForm {
  return {
    slug: app.slug,
    name: app.name,
    provider: app.provider ?? "",
    summary: app.summary,
    description: app.description ?? "",
    category: app.category,
    logoUrl: app.logo_url ?? "",
    websiteUrl: app.website_url ?? "",
    registrationUrl: app.registration_url ?? "",
    androidUrl: app.android_url ?? "",
    iosUrl: app.ios_url ?? "",
    pricingModel: app.pricing_model,
    priceNote: app.price_note ?? "",
    universityYears: [...app.university_years],
    faculties: [...app.faculties],
    educationSystems: [...app.education_systems],
    registrationSteps: (app.registration_steps ?? []).join("\n"),
    requirements: (app.requirements ?? []).join("\n"),
    sourceUrl: app.source_url ?? "",
    verified: app.verified,
    lastVerifiedDate: app.last_verified_at
      ? app.last_verified_at.slice(0, 10)
      : "",
    status: app.status,
    sortOrder: String(app.sort_order),
  };
}

function validateForm(form: AppForm) {
  const errors: string[] = [];
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(form.slug.trim())) {
    errors.push("الـSlug لازم يكون حروفًا إنجليزية صغيرة وأرقامًا وشرطات فقط.");
  }
  if (!form.name.trim()) errors.push("اكتب اسم التطبيق أو الخدمة.");
  if (!form.summary.trim()) errors.push("اكتب نبذة مختصرة عن التطبيق.");
  if (!form.category.trim()) errors.push("اكتب تصنيف التطبيق.");

  const urlFields: Array<[string, string]> = [
    ["رابط الشعار", form.logoUrl],
    ["رابط الموقع", form.websiteUrl],
    ["رابط التسجيل", form.registrationUrl],
    ["رابط Android", form.androidUrl],
    ["رابط iPhone", form.iosUrl],
    ["رابط المصدر", form.sourceUrl],
  ];
  for (const [label, value] of urlFields) {
    if (value.trim() && !isSafeExternalUrl(value)) {
      errors.push(`${label} لازم يبدأ بـ https:// أو http://.`);
    }
  }

  if (
    !form.websiteUrl.trim() &&
    !form.registrationUrl.trim() &&
    !form.androidUrl.trim() &&
    !form.iosUrl.trim()
  ) {
    errors.push("ضيف رابط موقع أو تسجيل أو متجر واحد على الأقل.");
  }

  if (form.verified && (!form.sourceUrl.trim() || !form.lastVerifiedDate)) {
    errors.push("التطبيق المتحقق منه محتاج رابط مصدر وتاريخ آخر تحقق.");
  }
  if (
    form.status === "published" &&
    (!form.verified || !form.sourceUrl.trim() || !form.lastVerifiedDate)
  ) {
    errors.push(
      "عشان تنشر التطبيق، علّمه كمتحقق منه وضيف رابط المصدر وتاريخ آخر تحقق. غير كده خليه مسودة.",
    );
  }
  if (!Number.isInteger(Number(form.sortOrder))) {
    errors.push("ترتيب العرض لازم يكون رقمًا صحيحًا.");
  }
  return errors;
}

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
            ? "المختار: الكل داخل الجامعة"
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
    const { data, error } = await supabase
      .from("university_apps")
      .select(universityAppColumns)
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true });
    if (error) {
      setMessage(
        friendlyWorkspaceError(error, "تعذر تحميل دليل تطبيقات الجامعة للإدارة."),
      );
      setMessageTone("error");
    } else {
      setApps((data ?? []) as UniversityApp[]);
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
      if (!normalized) return true;
      return `${app.name} ${app.provider ?? ""} ${app.summary} ${app.category} ${app.slug}`
        .toLowerCase()
        .includes(normalized);
    });
  }, [apps, query, statusFilter]);

  function update(patch: Partial<AppForm>) {
    setForm((current) => ({ ...current, ...patch }));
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
    const payload = {
      slug: form.slug.trim(),
      name: form.name.trim(),
      provider: form.provider.trim() || null,
      summary: form.summary.trim(),
      description: form.description.trim() || null,
      category: form.category.trim(),
      logo_url: form.logoUrl.trim() || null,
      website_url: form.websiteUrl.trim() || null,
      registration_url: form.registrationUrl.trim() || null,
      android_url: form.androidUrl.trim() || null,
      ios_url: form.iosUrl.trim() || null,
      pricing_model: form.pricingModel,
      price_note: form.priceNote.trim() || null,
      university_years: form.universityYears,
      faculties: form.faculties,
      education_systems: form.educationSystems,
      registration_steps: lines(form.registrationSteps),
      requirements: lines(form.requirements),
      source_url: form.sourceUrl.trim() || null,
      verified: form.verified,
      last_verified_at: form.lastVerifiedDate
        ? `${form.lastVerifiedDate}T12:00:00.000Z`
        : null,
      status: form.status,
      sort_order: Number(form.sortOrder),
    };

    const result = editing
      ? await supabase
          .from("university_apps")
          .update(payload)
          .eq("id", editing.id)
          .select(universityAppColumns)
          .single()
      : await supabase
          .from("university_apps")
          .insert({ ...payload, created_by: adminId })
          .select(universityAppColumns)
          .single();

    setBusyId(null);
    if (result.error || !result.data) {
      const duplicate = result.error?.message.toLowerCase().includes("duplicate");
      setMessage(
        duplicate
          ? "الـSlug ده مستخدم لتطبيق تاني. غيّره وحاول تاني."
          : friendlyWorkspaceError(result.error, "تعذر حفظ التطبيق."),
      );
      setMessageTone("error");
      return;
    }

    const saved = result.data as UniversityApp;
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
        ? "تم حفظ التطبيق ونشره للطلاب الجامعيين المطابقين لشروطه فقط."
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
      .eq("id", app.id)
      .select(universityAppColumns)
      .single();
    setBusyId(null);
    if (error || !data) {
      setMessage(friendlyWorkspaceError(error, "تعذر تغيير حالة التطبيق."));
      setMessageTone("error");
      return;
    }
    const saved = data as UniversityApp;
    setApps((current) => current.map((item) => (item.id === saved.id ? saved : item)));
    setMessage(`بقت حالة «${saved.name}»: ${statusLabels[saved.status]}.`);
    setMessageTone("success");
  }

  async function deleteApp(app: UniversityApp) {
    if (!supabase || busyId) return;
    setBusyId(app.id);
    setMessage("");
    const { error } = await supabase
      .from("university_apps")
      .delete()
      .eq("id", app.id);
    setBusyId(null);
    if (error) {
      setMessage(friendlyWorkspaceError(error, "تعذر حذف التطبيق."));
      setMessageTone("error");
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

  const facultyOptions = trackOptions({
    stage: "university",
    grade: "",
    educationSystem: "",
    track: "",
  });

  return (
    <Card id="university-apps-admin" className="mt-4 scroll-mt-20 p-3 sm:p-4">
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-base font-extrabold sm:text-lg">
            دليل تطبيقات الجامعة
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
            <EligibilityPicker
              label="السنوات الجامعية المؤهلة"
              hint="سيبها فاضية لو التطبيق متاح لكل سنوات الجامعة والخريجين."
              options={gradeOptions.university}
              value={form.universityYears}
              onChange={(universityYears) => update({ universityYears })}
            />
            <EligibilityPicker
              label="الكليات المؤهلة"
              hint="سيبها فاضية لو التطبيق متاح لكل الكليات."
              options={facultyOptions}
              value={form.faculties}
              onChange={(faculties) => update({ faculties })}
            />
            <EligibilityPicker
              label="أنظمة الجامعة المؤهلة"
              hint="سيبها فاضية لو التطبيق متاح لكل أنظمة الجامعات."
              options={educationSystemOptions.university}
              value={form.educationSystems}
              onChange={(educationSystems) => update({ educationSystems })}
            />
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
          </div>
</details>
          {loading ? (
            <p className="mt-3 rounded-xl bg-slate-50 p-3 text-sm font-bold text-slate-600">
              جاري تحميل تطبيقات الجامعة...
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
                const years =
                  app.university_years.length > 0
                    ? optionLabels(gradeOptions.university, app.university_years).join("، ")
                    : "كل السنوات";
                const faculties =
                  app.faculties.length > 0
                    ? optionLabels(facultyOptions, app.faculties).join("، ")
                    : "كل الكليات";
                const systems =
                  app.education_systems.length > 0
                    ? optionLabels(
                        educationSystemOptions.university,
                        app.education_systems,
                      ).join("، ")
                    : "كل أنظمة الجامعة";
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
                          {app.logo_url ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={app.logo_url}
                              alt=""
                              loading="lazy"
                              className="h-9 w-9 shrink-0 rounded-xl border border-slate-100 object-contain"
                            />
                          ) : (
                            <span
                              aria-hidden="true"
                              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-violet-100 text-sm font-extrabold text-violet-800"
                            >
                              {app.name.slice(0, 1)}
                            </span>
                          )}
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
                              {years} • {faculties} • {systems}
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
