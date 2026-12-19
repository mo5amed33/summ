/**
 * Pure helpful-apps admin editing logic (ADM-2), extracted from
 * components/admin-university-apps.tsx so it is unit-testable under
 * Node. The component owns Supabase calls/rendering; everything that
 * decides targeting, validation, payload mirroring, and optimistic
 * concurrency lives here.
 *
 * Helpful-apps rows live in university_apps for ALL stages (migration
 * 202612180006 added stage/grades/tracks). Editing is stage-scoped:
 * for university rows grades/tracks mirror university_years/faculties
 * (both pairs are honored by RLS + client matching, so they must
 * never diverge); other stages must not keep stale university values.
 */
import type { UniversityApp } from "@/lib/student-workspace";
// @ts-expect-error -- Node ESM tests need the explicit .ts extension; tsconfig has no allowImportingTsExtensions.
import { isSafeExternalUrl } from "./site-settings.ts";
import {
  educationSystemOptions,
  gradeOptions,
  opportunityTrackOptions,
  optionLabel,
  stageOptions,
  type Option,
  type Stage,
  // @ts-expect-error -- Node ESM tests need the explicit .ts extension; tsconfig has no allowImportingTsExtensions.
} from "./taxonomy.ts";

export type UniversityAppForm = {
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
  pricingModel: UniversityApp["pricing_model"];
  priceNote: string;
  stage: Stage;
  /** Grades/years within `stage` (university: mirrored to university_years). */
  grades: string[];
  /** Tracks/faculties within `stage` (university: mirrored to faculties). */
  tracks: string[];
  educationSystems: string[];
  registrationSteps: string;
  requirements: string;
  sourceUrl: string;
  verified: boolean;
  lastVerifiedDate: string;
  status: UniversityApp["status"];
  sortOrder: string;
};

export const emptyUniversityAppForm: UniversityAppForm = {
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
  stage: "university",
  grades: [],
  tracks: [],
  educationSystems: [],
  registrationSteps: "",
  requirements: "",
  sourceUrl: "",
  verified: false,
  lastVerifiedDate: "",
  status: "draft",
  sortOrder: "0",
};

/** True when the DB predates 202612180006 stage/grades/tracks columns. */
export function isMissingStageColumns(error: unknown) {
  const message =
    error && typeof error === "object" && "message" in error
      ? String((error as { message?: unknown }).message ?? "").toLowerCase()
      : "";
  const code =
    error && typeof error === "object" && "code" in error
      ? String((error as { code?: unknown }).code ?? "")
      : "";
  return (
    code === "42703" ||
    code === "PGRST204" ||
    message.includes("schema cache") ||
    (message.includes("could not find") && message.includes("column"))
  );
}

export function slugifyUniversityApp(value: string) {
  return value
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

function lines(value: string) {
  return value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

export function formFromUniversityApp(app: UniversityApp): UniversityAppForm {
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
    stage: app.stage ?? "university",
    // Union both column pairs so a restriction stored in either one is
    // visible in the form; saving writes the union back to both.
    grades: [
      ...new Set([
        ...(app.stage && app.stage !== "university"
          ? (app.grades ?? [])
          : [...app.university_years, ...(app.grades ?? [])]),
      ]),
    ],
    tracks: [
      ...new Set([
        ...(app.stage && app.stage !== "university"
          ? (app.tracks ?? [])
          : [...app.faculties, ...(app.tracks ?? [])]),
      ]),
    ],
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

/** Changing stage never carries another stage's targeting values. */
export function changeUniversityAppStage(
  form: UniversityAppForm,
  stage: Stage,
): UniversityAppForm {
  return { ...form, stage, grades: [], tracks: [], educationSystems: [] };
}

/** Narrowing systems drops tracks that belong to removed systems. */
export function changeUniversityAppSystems(
  form: UniversityAppForm,
  educationSystems: string[],
): UniversityAppForm {
  const allowedTracks = new Set(
    opportunityTrackOptions(form.stage, educationSystems).map(
      (option) => option.value,
    ),
  );
  return {
    ...form,
    educationSystems,
    tracks: form.tracks.filter((track) => allowedTracks.has(track)),
  };
}

export function validateUniversityAppForm(form: UniversityAppForm) {
  const errors: string[] = [];
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(form.slug.trim())) {
    errors.push("الـSlug لازم يكون حروفًا إنجليزية صغيرة وأرقامًا وشرطات فقط.");
  }
  if (!form.name.trim()) errors.push("اكتب اسم التطبيق أو الخدمة.");
  if (!form.summary.trim()) errors.push("اكتب نبذة مختصرة عن التطبيق.");
  if (!form.category.trim()) errors.push("اكتب تصنيف التطبيق.");

  // Strict stage isolation: every targeting value must belong to the
  // row's own stage (and, for secondary, to the selected systems).
  // Invalid stored values are named so the admin can clear them with
  // «مسح الاختيار» instead of saving a leak.
  const invalid = (values: string[], options: Option[]) => {
    const allowed = new Set(options.map((option) => option.value));
    return values.filter((value) => !allowed.has(value));
  };
  const badGrades = invalid(form.grades, gradeOptions[form.stage]);
  if (badGrades.length > 0) {
    errors.push(
      `في صفوف مش تابعة لمرحلة «${optionLabel(stageOptions, form.stage)}»: ${badGrades.join("، ")}. امسح اختيار الصفوف واختار من المرحلة دي بس.`,
    );
  }
  const badSystems = invalid(
    form.educationSystems,
    educationSystemOptions[form.stage],
  );
  if (badSystems.length > 0) {
    errors.push(
      `في أنظمة تعليم مش تابعة للمرحلة دي: ${badSystems.join("، ")}. امسح اختيار الأنظمة واختار من المرحلة دي بس.`,
    );
  }
  if (form.stage === "youth" && form.tracks.length > 0) {
    errors.push("مرحلة النشء مالهاش مسار؛ امسح اختيار المسارات.");
  } else {
    const badTracks = invalid(
      form.tracks,
      opportunityTrackOptions(form.stage, form.educationSystems),
    );
    if (badTracks.length > 0) {
      errors.push(
        `في مسارات/كليات مش تابعة للمرحلة أو الأنظمة المختارة: ${badTracks.join("، ")}. امسح اختيار المسارات واختار من المرحلة دي بس.`,
      );
    }
  }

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

export function buildUniversityAppPayload(
  form: UniversityAppForm,
  stageColumnsAvailable: boolean,
) {
  return {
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
    // University eligibility is read from university_years/faculties
    // AND grades/tracks; write the same selection to both pairs.
    // Other stages must not keep stale university restrictions.
    university_years: form.stage === "university" ? form.grades : [],
    faculties: form.stage === "university" ? form.tracks : [],
    ...(stageColumnsAvailable
      ? {
          stage: form.stage,
          grades: form.grades,
          tracks: form.stage === "youth" ? [] : form.tracks,
        }
      : {}),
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
}

/**
 * Optimistic-concurrency guard for update/status/delete: the write
 * only lands if the row still has the updated_at the admin opened.
 * A missing updated_at guards on "" and therefore never matches a
 * real row (fail closed instead of overwriting blindly).
 */
export function universityAppConcurrencyGuard(app: UniversityApp) {
  return { id: app.id, updated_at: app.updated_at ?? "" };
}

/**
 * With the guard above + .maybeSingle(), "no error and no row" means
 * the row changed (or was deleted) since it was opened: stale edit,
 * never a silent overwrite. An actual error is a different failure.
 */
export function isStaleUniversityAppWrite(
  error: unknown,
  data: unknown,
): boolean {
  return !error && !data;
}
