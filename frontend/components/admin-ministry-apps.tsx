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
  ministryAppColumns,
  ministryCategoryLabel,
  ministryCategoryOptions,
  ministryLabel,
  ministryOptions,
  type MinistryApp,
  type MinistryCategory,
  type MinistryCode,
} from "@/lib/ministry-apps";
import { isSafeExternalUrl } from "@/lib/site-settings";
import { friendlyWorkspaceError } from "@/lib/student-workspace";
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

type AppStatus = MinistryApp["status"];
type PricingModel = MinistryApp["pricing_model"];

type AppForm = {
  slug: string;
  ministryCode: MinistryCode;
  nameAr: string;
  nameEn: string;
  providerAr: string;
  providerEn: string;
  summaryAr: string;
  summaryEn: string;
  descriptionAr: string;
  descriptionEn: string;
  category: MinistryCategory;
  logoUrl: string;
  websiteUrl: string;
  registrationUrl: string;
  androidUrl: string;
  iosUrl: string;
  pricingModel: PricingModel;
  priceNoteAr: string;
  priceNoteEn: string;
  stage: Stage;
  grades: string[];
  educationSystems: string[];
  tracks: string[];
  registrationStepsAr: string;
  registrationStepsEn: string;
  requirementsAr: string;
  requirementsEn: string;
  sourceUrl: string;
  verified: boolean;
  lastVerifiedDate: string;
  status: AppStatus;
  sortOrder: string;
};

const emptyForm: AppForm = {
  slug: "",
  ministryCode: "education",
  nameAr: "",
  nameEn: "",
  providerAr: "",
  providerEn: "",
  summaryAr: "",
  summaryEn: "",
  descriptionAr: "",
  descriptionEn: "",
  category: "student_service",
  logoUrl: "",
  websiteUrl: "",
  registrationUrl: "",
  androidUrl: "",
  iosUrl: "",
  pricingModel: "unknown",
  priceNoteAr: "",
  priceNoteEn: "",
  stage: "youth",
  grades: [],
  educationSystems: [],
  tracks: [],
  registrationStepsAr: "",
  registrationStepsEn: "",
  requirementsAr: "",
  requirementsEn: "",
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
  { value: "freemium", label: "حساب مجاني وبعض الخدمات برسوم" },
  { value: "paid", label: "مدفوع" },
  { value: "student_discount", label: "خصم للطلاب" },
  { value: "unknown", label: "السعر غير مؤكد" },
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

function formFromApp(app: MinistryApp): AppForm {
  return {
    slug: app.slug,
    ministryCode: app.ministry_code,
    nameAr: app.name_ar,
    nameEn: app.name_en ?? "",
    providerAr: app.provider_ar ?? "",
    providerEn: app.provider_en ?? "",
    summaryAr: app.summary_ar,
    summaryEn: app.summary_en ?? "",
    descriptionAr: app.description_ar ?? "",
    descriptionEn: app.description_en ?? "",
    category: app.category,
    logoUrl: app.logo_url ?? "",
    websiteUrl: app.website_url ?? "",
    registrationUrl: app.registration_url ?? "",
    androidUrl: app.android_url ?? "",
    iosUrl: app.ios_url ?? "",
    pricingModel: app.pricing_model,
    priceNoteAr: app.price_note_ar ?? "",
    priceNoteEn: app.price_note_en ?? "",
    stage: app.stage,
    grades: [...app.grades],
    educationSystems: [...app.education_systems],
    tracks: [...app.tracks],
    registrationStepsAr: (app.registration_steps_ar ?? []).join("\n"),
    registrationStepsEn: (app.registration_steps_en ?? []).join("\n"),
    requirementsAr: (app.requirements_ar ?? []).join("\n"),
    requirementsEn: (app.requirements_en ?? []).join("\n"),
    sourceUrl: app.source_url ?? "",
    verified: app.verified,
    lastVerifiedDate: app.last_verified_at ? app.last_verified_at.slice(0, 10) : "",
    status: app.status,
    sortOrder: String(app.sort_order),
  };
}

function validateForm(form: AppForm) {
  const errors: string[] = [];
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(form.slug.trim())) {
    errors.push("الـSlug لازم يكون حروفًا إنجليزية صغيرة وأرقامًا وشرطات فقط.");
  }
  if (!form.nameAr.trim()) errors.push("اكتب الاسم بالعربي.");
  if (!form.summaryAr.trim()) errors.push("اكتب نبذة مختصرة بالعربي.");

  const gradeValues = new Set(gradeOptions[form.stage].map((option) => option.value));
  const systemValues = new Set(
    educationSystemOptions[form.stage].map((option) => option.value),
  );
  const trackValues = new Set(
    opportunityTrackOptions(form.stage, form.educationSystems).map(
      (option) => option.value,
    ),
  );
  if (form.grades.some((grade) => !gradeValues.has(grade))) {
    errors.push("في صف مختار مش تابع للمرحلة دي.");
  }
  if (form.educationSystems.some((system) => !systemValues.has(system))) {
    errors.push("في نظام تعليم مختار مش تابع للمرحلة دي.");
  }
  if (form.stage === "youth" && form.tracks.length > 0) {
    errors.push("مرحلة النشء مالهاش مسار؛ امسح اختيار المسارات.");
  }
  if (form.tracks.some((track) => !trackValues.has(track))) {
    errors.push("في مسار مختار مش تابع للأنظمة المختارة.");
  }

  const urlFields: Array<[string, string]> = [
    ["رابط الشعار", form.logoUrl],
    ["الرابط الرسمي", form.websiteUrl],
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
    errors.push("ضيف رابطًا رسميًا أو رابط تسجيل أو متجر واحد على الأقل.");
  }
  if (form.verified && (!form.sourceUrl.trim() || !form.lastVerifiedDate)) {
    errors.push("العنصر المتحقق منه محتاج رابط مصدر وتاريخ آخر تحقق.");
  }
  if (
    form.status === "published" &&
    (!form.verified || !form.sourceUrl.trim() || !form.lastVerifiedDate)
  ) {
    errors.push("عشان تنشر، علّمه كمتحقق منه وضيف رابط المصدر وتاريخ آخر تحقق.");
  }
  if (!Number.isInteger(Number(form.sortOrder))) {
    errors.push("ترتيب العرض لازم يكون رقمًا صحيحًا.");
  }
  return errors;
}

function ChipPicker<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Array<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <fieldset className="min-w-0 rounded-xl bg-slate-50 p-2">
      <legend className="px-1 text-[13px] font-extrabold text-slate-800">{label}</legend>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {options.map((option) => {
          const selected = option.value === value;
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={selected}
              onClick={() => onChange(option.value)}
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
    </fieldset>
  );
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
            ? "المختار: الكل داخل المرحلة دي بس"
            : `المختار: ${value.length}`}
        </span>
        {value.length > 0 && (
          <button
            type="button"
            onClick={() => onChange([])}
            className="min-h-11 rounded-full px-2 text-xs font-bold text-violet-800 underline"
          >
            مسح الاختيار = الكل داخل المرحلة
          </button>
        )}
      </div>
    </fieldset>
  );
}

export function AdminMinistryApps({ adminId }: { adminId: string }) {
  const [apps, setApps] = useState<MinistryApp[]>([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState<AppForm>(emptyForm);
  const [editing, setEditing] = useState<MinistryApp | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [statusFilter, setStatusFilter] = useState<AppStatus | "all">("all");
  const [stageFilter, setStageFilter] = useState<Stage | "all">("all");
  const [query, setQuery] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [messageTone, setMessageTone] = useState<"info" | "error" | "success">("info");

  const load = useCallback(async () => {
    if (!supabase) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const { data, error } = await supabase
      .from("ministry_apps")
      .select(ministryAppColumns)
      .order("stage", { ascending: true })
      .order("sort_order", { ascending: true })
      .order("name_ar", { ascending: true });
    if (error) {
      setMessage(friendlyWorkspaceError(error, "تعذر تحميل تطبيقات الوزارات للإدارة."));
      setMessageTone("error");
    } else {
      setApps((data ?? []) as MinistryApp[]);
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
      if (stageFilter !== "all" && app.stage !== stageFilter) return false;
      if (!normalized) return true;
      return [
        app.name_ar,
        app.name_en,
        app.provider_ar,
        app.provider_en,
        app.summary_ar,
        app.summary_en,
        app.slug,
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
  }, [apps, query, stageFilter, statusFilter]);

  function update(patch: Partial<AppForm>) {
    setForm((current) => ({ ...current, ...patch }));
  }

  function changeStage(stage: Stage) {
    // Eligibility values are stage-scoped; never carry another stage's
    // grades/systems/tracks into the new row.
    update({ stage, grades: [], educationSystems: [], tracks: [] });
  }

  function changeSystems(educationSystems: string[]) {
    const allowedTracks = new Set(
      opportunityTrackOptions(form.stage, educationSystems).map((option) => option.value),
    );
    update({
      educationSystems,
      tracks: form.tracks.filter((track) => allowedTracks.has(track)),
    });
  }

  function startCreate() {
    setEditing(null);
    setForm({ ...emptyForm });
    setShowForm(true);
    setMessage("");
  }

  function startEdit(app: MinistryApp) {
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
      ministry_code: form.ministryCode,
      name_ar: form.nameAr.trim(),
      name_en: form.nameEn.trim() || null,
      provider_ar: form.providerAr.trim() || null,
      provider_en: form.providerEn.trim() || null,
      summary_ar: form.summaryAr.trim(),
      summary_en: form.summaryEn.trim() || null,
      description_ar: form.descriptionAr.trim() || null,
      description_en: form.descriptionEn.trim() || null,
      category: form.category,
      logo_url: form.logoUrl.trim() || null,
      website_url: form.websiteUrl.trim() || null,
      registration_url: form.registrationUrl.trim() || null,
      android_url: form.androidUrl.trim() || null,
      ios_url: form.iosUrl.trim() || null,
      pricing_model: form.pricingModel,
      price_note_ar: form.priceNoteAr.trim() || null,
      price_note_en: form.priceNoteEn.trim() || null,
      stage: form.stage,
      grades: form.grades,
      education_systems: form.educationSystems,
      tracks: form.stage === "youth" ? [] : form.tracks,
      registration_steps_ar: lines(form.registrationStepsAr),
      registration_steps_en: lines(form.registrationStepsEn),
      requirements_ar: lines(form.requirementsAr),
      requirements_en: lines(form.requirementsEn),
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
          .from("ministry_apps")
          .update(payload)
          .eq("id", editing.id)
          .eq("updated_at", editing.updated_at ?? "")
          .select(ministryAppColumns)
          .maybeSingle()
      : await supabase
          .from("ministry_apps")
          .insert({ ...payload, created_by: adminId })
          .select(ministryAppColumns)
          .single();
    setBusyId(null);
    if (result.error || !result.data) {
      const duplicate = result.error?.message.toLowerCase().includes("duplicate");
      setMessage(
        duplicate
          ? "الـSlug ده مستخدم لعنصر تاني. غيّره وحاول تاني."
          : editing && !result.error
            ? "العنصر اتغيّر من مكان تاني وانت بتعدّله؛ ما حفظناش فوق التغيير. القائمة اتحدّثت، راجعه وعدّل تاني."
            : friendlyWorkspaceError(result.error, "تعذر حفظ العنصر."),
      );
      setMessageTone("error");
      if (editing && !result.error) void load();
      return;
    }
    const saved = result.data as MinistryApp;
    setApps((current) => {
      const next = editing
        ? current.map((app) => (app.id === saved.id ? saved : app))
        : [...current, saved];
      return next.sort(
        (a, b) =>
          a.stage.localeCompare(b.stage) ||
          a.sort_order - b.sort_order ||
          a.name_ar.localeCompare(b.name_ar),
      );
    });
    setEditing(null);
    setForm({ ...emptyForm });
    setShowForm(false);
    setMessage(
      saved.status === "published"
        ? "تم الحفظ والنشر للطلاب المطابقين للمرحلة والصف والنظام والمسار فقط."
        : "تم الحفظ. بالحالة الحالية مش ظاهر للطلاب.",
    );
    setMessageTone("success");
  }

  async function changeStatus(app: MinistryApp, status: AppStatus) {
    if (!supabase || busyId) return;
    if (
      status === "published" &&
      (!app.verified || !app.source_url || !app.last_verified_at)
    ) {
      setMessage("قبل النشر، عدّل العنصر وعلّمه كمتحقق منه وضيف المصدر وتاريخ التحقق.");
      setMessageTone("error");
      return;
    }
    setBusyId(app.id);
    setMessage("");
    const { data, error } = await supabase
      .from("ministry_apps")
      .update({ status })
      .eq("id", app.id)
      .eq("updated_at", app.updated_at ?? "")
      .select(ministryAppColumns)
      .maybeSingle();
    setBusyId(null);
    if (error || !data) {
      setMessage(
        !error
          ? "العنصر اتغيّر من مكان تاني؛ ما غيّرناش حالته. القائمة اتحدّثت."
          : friendlyWorkspaceError(error, "تعذر تغيير الحالة."),
      );
      setMessageTone("error");
      if (!error) void load();
      return;
    }
    const saved = data as MinistryApp;
    setApps((current) => current.map((item) => (item.id === saved.id ? saved : item)));
    setMessage(`بقت حالة «${saved.name_ar}»: ${statusLabels[saved.status]}.`);
    setMessageTone("success");
  }

  async function deleteApp(app: MinistryApp) {
    if (!supabase || busyId) return;
    setBusyId(app.id);
    setMessage("");
    const { data: deleted, error } = await supabase
      .from("ministry_apps")
      .delete()
      .eq("id", app.id)
      .eq("updated_at", app.updated_at ?? "")
      .select("id")
      .maybeSingle();
    setBusyId(null);
    if (error || !deleted) {
      setMessage(
        !error
          ? "العنصر اتغيّر من مكان تاني؛ ما حذفناهوش. القائمة اتحدّثت."
          : friendlyWorkspaceError(error, "تعذر حذف العنصر."),
      );
      setMessageTone("error");
      if (!error) void load();
      return;
    }
    setApps((current) => current.filter((item) => item.id !== app.id));
    setConfirmDeleteId(null);
    if (editing?.id === app.id) {
      setEditing(null);
      setShowForm(false);
    }
    setMessage("تم الحذف نهائيًا من دليل الوزارات.");
    setMessageTone("success");
  }

  const trackOptions = opportunityTrackOptions(form.stage, form.educationSystems);

  return (
    <Card id="ministry-apps-admin" className="mt-4 scroll-mt-20 p-3 sm:p-4">
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          
          <p className="mt-0.5 text-xs font-bold text-slate-500">
            {apps.length} عنصر إجمالًا •{" "}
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
              {editing ? `تعديل: ${editing.name_ar}` : "تطبيق وزاري جديد"}
            </h3>
            <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-bold text-amber-900">
              النشر يحتاج مصدرًا رسميًا وتاريخ تحقق
            </span>
          </div>

          <div className="grid min-w-0 gap-2.5 lg:grid-cols-2">
            <ChipPicker
              label="الوزارة / الجهة"
              options={ministryOptions.map((option) => ({
                value: option.value,
                label: option.labelAr,
              }))}
              value={form.ministryCode}
              onChange={(ministryCode) => update({ ministryCode })}
            />
            <ChipPicker
              label="التصنيف"
              options={ministryCategoryOptions
                .filter((option) => option.value !== "training")
                .map((option) => ({
                value: option.value,
                label: option.labelAr,
              }))}
              value={form.category}
              onChange={(category) => update({ category })}
            />
            <ChipPicker
              label="المرحلة — اختيار واحد فقط"
              options={stageOptions.map((option) => ({ value: option.value as Stage, label: option.label }))}
              value={form.stage}
              onChange={changeStage}
            />
            <ChipPicker
              label="الحالة"
              options={Object.entries(statusLabels).map(([value, label]) => ({
                value: value as AppStatus,
                label,
              }))}
              value={form.status}
              onChange={(status) => update({ status })}
            />
          </div>

          <div className="grid min-w-0 gap-2.5 sm:grid-cols-2">
            <label className={labelClass}>
              الاسم بالعربي
              <input
                className={inputClass}
                value={form.nameAr}
                onChange={(event) => update({ nameAr: event.target.value })}
              />
            </label>
            <label className={labelClass}>
              الاسم بالإنجليزية
              <input
                className={inputClass}
                dir="ltr"
                value={form.nameEn}
                onChange={(event) => {
                  const nameEn = event.target.value;
                  update({
                    nameEn,
                    slug: editing || form.slug ? form.slug : slugify(nameEn),
                  });
                }}
              />
            </label>
            <label className={labelClass}>
              Slug بالإنجليزية
              <input
                className={inputClass}
                dir="ltr"
                placeholder="ministry-app"
                value={form.slug}
                onChange={(event) => update({ slug: event.target.value })}
              />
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
            <label className={labelClass}>
              مقدم الخدمة بالعربي
              <input
                className={inputClass}
                value={form.providerAr}
                onChange={(event) => update({ providerAr: event.target.value })}
              />
            </label>
            <label className={labelClass}>
              مقدم الخدمة بالإنجليزية
              <input
                className={inputClass}
                dir="ltr"
                value={form.providerEn}
                onChange={(event) => update({ providerEn: event.target.value })}
              />
            </label>
            <label className={labelClass}>
              نبذة مختصرة بالعربي
              <textarea
                className={`${inputClass} min-h-16 resize-y`}
                value={form.summaryAr}
                onChange={(event) => update({ summaryAr: event.target.value })}
              />
            </label>
            <label className={labelClass}>
              نبذة مختصرة بالإنجليزية
              <textarea
                className={`${inputClass} min-h-16 resize-y`}
                dir="ltr"
                value={form.summaryEn}
                onChange={(event) => update({ summaryEn: event.target.value })}
              />
            </label>
            <label className={labelClass}>
              وصف إضافي بالعربي
              <textarea
                className={`${inputClass} min-h-20 resize-y`}
                value={form.descriptionAr}
                onChange={(event) => update({ descriptionAr: event.target.value })}
              />
            </label>
            <label className={labelClass}>
              وصف إضافي بالإنجليزية
              <textarea
                className={`${inputClass} min-h-20 resize-y`}
                dir="ltr"
                value={form.descriptionEn}
                onChange={(event) => update({ descriptionEn: event.target.value })}
              />
            </label>
          </div>

          <div className="grid min-w-0 gap-2.5 sm:grid-cols-2">
            {(
              [
                ["websiteUrl", "الرابط الرسمي"],
                ["registrationUrl", "رابط التسجيل"],
                ["androidUrl", "رابط Android"],
                ["iosUrl", "رابط iPhone"],
                ["logoUrl", "رابط الشعار"],
                ["sourceUrl", "رابط مصدر التحقق الرسمي"],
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

          <ChipPicker
            label="نموذج السعر — ما تختارش مجاني غير لو المصدر بيقول كده"
            options={pricingOptions}
            value={form.pricingModel}
            onChange={(pricingModel) => update({ pricingModel })}
          />
          <div className="grid min-w-0 gap-2.5 sm:grid-cols-2">
            <label className={labelClass}>
              ملاحظة السعر بالعربي
              <input
                className={inputClass}
                value={form.priceNoteAr}
                onChange={(event) => update({ priceNoteAr: event.target.value })}
              />
            </label>
            <label className={labelClass}>
              ملاحظة السعر بالإنجليزية
              <input
                className={inputClass}
                dir="ltr"
                value={form.priceNoteEn}
                onChange={(event) => update({ priceNoteEn: event.target.value })}
              />
            </label>
          </div>

          <div className="grid min-w-0 gap-2.5">
            <EligibilityPicker
              label="الصفوف / السنوات المؤهلة"
              hint="اختار الصفوف المطابقة بس. الفاضي يعني كل صفوف المرحلة المختارة فقط."
              options={gradeOptions[form.stage]}
              value={form.grades}
              onChange={(grades) => update({ grades })}
            />
            <EligibilityPicker
              label="أنظمة التعليم المؤهلة"
              hint="اختار الأنظمة المطابقة بس. الفاضي يعني كل أنظمة المرحلة المختارة فقط."
              options={educationSystemOptions[form.stage]}
              value={form.educationSystems}
              onChange={changeSystems}
            />
            {form.stage !== "youth" && (
              <EligibilityPicker
                label={form.stage === "university" ? "الكليات / المسارات المؤهلة" : "المسارات المؤهلة"}
                hint="المسارات بتتفلتر حسب الأنظمة المختارة. الفاضي يعني كل مسارات المرحلة والأنظمة المختارة."
                options={trackOptions}
                value={form.tracks}
                onChange={(tracks) => update({ tracks })}
              />
            )}
          </div>

          <div className="grid min-w-0 gap-2.5 sm:grid-cols-2">
            <label className={labelClass}>
              خطوات التسجيل بالعربي — كل خطوة في سطر
              <textarea
                className={`${inputClass} min-h-24 resize-y`}
                value={form.registrationStepsAr}
                onChange={(event) =>
                  update({ registrationStepsAr: event.target.value })
                }
              />
            </label>
            <label className={labelClass}>
              خطوات التسجيل بالإنجليزية — كل خطوة في سطر
              <textarea
                className={`${inputClass} min-h-24 resize-y`}
                dir="ltr"
                value={form.registrationStepsEn}
                onChange={(event) =>
                  update({ registrationStepsEn: event.target.value })
                }
              />
            </label>
            <label className={labelClass}>
              المتطلبات بالعربي — كل متطلب في سطر
              <textarea
                className={`${inputClass} min-h-24 resize-y`}
                value={form.requirementsAr}
                onChange={(event) => update({ requirementsAr: event.target.value })}
              />
            </label>
            <label className={labelClass}>
              المتطلبات بالإنجليزية — كل متطلب في سطر
              <textarea
                className={`${inputClass} min-h-24 resize-y`}
                dir="ltr"
                value={form.requirementsEn}
                onChange={(event) => update({ requirementsEn: event.target.value })}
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
              متحقق من المصدر الرسمي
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
                  : "حفظ العنصر"}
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
          <details className="mt-2"><summary className="flex min-h-11 cursor-pointer list-none items-center text-sm font-bold text-slate-600">فرز وبحث ▾</summary><div className="mt-3 grid min-w-0 gap-2">
            <label className={labelClass}>
              ابحث في دليل الوزارات
              <input
                className={inputClass}
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="الاسم أو الوزارة أو التصنيف"
              />
            </label>
            <div className="flex min-w-0 flex-wrap gap-1.5">
              {(
                [
                  ["all", "كل المراحل"],
                  ["youth", "النشء"],
                  ["secondary", "الثانوي"],
                  ["university", "الجامعة والخريجون"],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={stageFilter === value}
                  onClick={() => setStageFilter(value)}
                  className={`min-h-11 rounded-full border px-2.5 py-1 text-[13px] font-bold transition ${
                    stageFilter === value
                      ? "border-violet-700 bg-violet-700 text-white"
                      : "border-slate-200 bg-white text-slate-700 hover:border-violet-300 hover:bg-violet-50"
                  }`}
                >
                  {label}
                </button>
              ))}
              {(
                [
                  ["all", "كل الحالات"],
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
                      ? "border-slate-800 bg-slate-800 text-white"
                      : "border-slate-200 bg-white text-slate-700 hover:border-slate-400"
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
              جاري تحميل تطبيقات الوزارات...
            </p>
          ) : visibleApps.length === 0 ? (
            <p className="mt-3 rounded-xl bg-slate-50 p-3 text-sm leading-6 text-slate-600">
              {apps.length === 0
                ? "الدليل فاضي لسه. ضيف عناصر متحقق منها من مصادر رسمية بس."
                : "مفيش عناصر مطابقة للبحث أو الفلاتر دي."}
            </p>
          ) : (
            <div className="mt-3 grid min-w-0 gap-2">
              {visibleApps.map((app) => {
                const grades =
                  app.grades.length > 0
                    ? optionLabels(gradeOptions[app.stage], app.grades).join("، ")
                    : "كل صفوف المرحلة";
                const systems =
                  app.education_systems.length > 0
                    ? optionLabels(
                        educationSystemOptions[app.stage],
                        app.education_systems,
                      ).join("، ")
                    : "كل أنظمة المرحلة";
                const tracks =
                  app.stage === "youth"
                    ? "بدون مسار"
                    : app.tracks.length > 0
                      ? optionLabels(
                          opportunityTrackOptions(app.stage, app.education_systems),
                          app.tracks,
                        ).join("، ")
                      : "كل مسارات المرحلة/الأنظمة";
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
                        {app.name_ar}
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
                          <DirectoryLogo name={app.name_ar} logoUrl={app.logo_url} fallbackLogoUrl={officialFaviconUrl(app.website_url, app.registration_url, app.source_url)} className="h-9 w-9 rounded-xl text-sm" />
                          <div className="min-w-0 flex-1">
                            <p className="break-words text-xs font-bold text-violet-700">
                              {ministryLabel(app.ministry_code, "ar")} •{" "}
                              {ministryCategoryLabel(app.category, "ar")}
                            </p>
                            <p className="mt-1 break-words text-[13px] leading-5 text-slate-600">
                              {app.summary_ar}
                            </p>
                          </div>
                        </div>

                        <dl className="mt-2 grid gap-1 text-xs leading-5 text-slate-600">
                          <div>
                            <dt className="inline font-extrabold text-slate-800">الأهلية: </dt>
                            <dd className="inline">
                              {optionLabel(stageOptions, app.stage)} • {grades} • {systems} •{" "}
                            {tracks}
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
                        </dl>

                      <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[13px] font-bold">
                        {app.registration_url && (
                          <a
                            href={app.registration_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex min-h-11 items-center text-violet-800"
                          >
                            التسجيل
                          </a>
                        )}
                        {app.website_url && (
                          <a
                            href={app.website_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex min-h-11 items-center text-violet-800"
                          >
                            الموقع الرسمي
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
                              متأكد إنك عاوز تحذف «{app.name_ar}» نهائيًا؟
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
