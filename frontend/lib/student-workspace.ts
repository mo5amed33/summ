import type { Profile } from "@/lib/profile";

export type Course = {
  id: string;
  user_id: string;
  title: string;
  provider: string | null;
  course_url: string | null;
  goal: string | null;
  status: "active" | "paused" | "completed" | "archived";
  starts_on: string | null;
  ends_on: string | null;
  created_at: string;
  updated_at: string;
};

export type CourseTask = {
  id: string;
  user_id: string;
  course_id: string | null;
  title: string;
  description: string | null;
  task_url: string | null;
  due_at: string;
  status: "pending" | "in_progress" | "completed" | "cancelled";
  priority: "low" | "normal" | "high" | "urgent";
  estimated_minutes: number | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
  courses?: { title: string; course_url: string | null } | null;
};

export type Note = {
  id: string;
  user_id: string;
  course_id: string | null;
  course_task_id: string | null;
  title: string;
  body: string;
  is_pinned: boolean;
  created_at: string;
  updated_at: string;
  courses?: { title: string } | null;
};

export type StudyReminderPreferences = {
  user_id: string;
  timezone: string;
  reminder_mode: "hours_before" | "study_time" | "both";
  remind_hours_before: number;
  study_time: string | null;
  quiet_hours_start: string | null;
  quiet_hours_end: string | null;
  whatsapp_enabled: boolean;
  daily_digest_enabled: boolean;
  daily_digest_time: string | null;
  whatsapp_last_inbound_at: string | null;
};

export type UniversityApp = {
  id: string;
  slug: string;
  name: string;
  provider: string | null;
  summary: string;
  description: string | null;
  category: string;
  logo_url: string | null;
  website_url: string | null;
  registration_url: string | null;
  android_url: string | null;
  ios_url: string | null;
  pricing_model: "free" | "freemium" | "paid" | "student_discount" | "unknown";
  price_note: string | null;
  university_years: string[];
  faculties: string[];
  /** Stage this helpful-app row belongs to (default university pre-migration). */
  stage?: "youth" | "secondary" | "university" | null;
  grades?: string[] | null;
  tracks?: string[] | null;
  /** Optional governorate restriction (empty/absent = nationwide). */
  governorates?: string[] | null;
  education_systems: string[];
  registration_steps: string[];
  requirements: string[];
  source_url: string | null;
  verified: boolean;
  last_verified_at: string | null;
  status: "draft" | "published" | "archived";
  sort_order: number;
  /** Present when the admin select includes it (concurrency guard). */
  updated_at?: string;
};

export const courseColumns =
  "id,user_id,title,provider,course_url,goal,status,starts_on,ends_on,created_at,updated_at";
export const taskColumns =
  "id,user_id,course_id,title,description,task_url,due_at,status,priority,estimated_minutes,completed_at,created_at,updated_at,courses(title,course_url)";
export const noteColumns =
  "id,user_id,course_id,course_task_id,title,body,is_pinned,created_at,updated_at,courses(title)";
export const preferenceColumns =
  "user_id,timezone,reminder_mode,remind_hours_before,study_time,quiet_hours_start,quiet_hours_end,whatsapp_enabled,daily_digest_enabled,daily_digest_time,whatsapp_last_inbound_at";
export const universityAppColumns =
  "id,slug,name,provider,summary,description,category,logo_url,website_url,registration_url,android_url,ios_url,pricing_model,price_note,university_years,faculties,education_systems,registration_steps,requirements,source_url,verified,last_verified_at,status,sort_order";

export function isUniversityProfile(profile: Profile | null) {
  return Boolean(
    profile?.onboarding_completed &&
      profile.stage === "university" &&
      profile.grade &&
      profile.education_system &&
      profile.track,
  );
}

/**
 * Client-side defense in depth. RLS is authoritative for students, but an
 * admin can read every university-app row for management; the student page
 * must therefore re-apply the admin's own exact year, faculty/track, and
 * university system before rendering. An empty eligibility array means
 * "all values within the university stage only", never another stage.
 */
export function universityAppMatchesProfile(
  app: UniversityApp,
  profile: Profile | null,
) {
  if (
    !profile?.onboarding_completed ||
    !profile.stage ||
    !profile.grade ||
    app.status !== "published"
  ) {
    return false;
  }
  // Strict stage isolation: each row belongs to exactly one stage.
  const appStage = app.stage ?? "university";
  if (appStage !== profile.stage) return false;
  const governorates = Array.isArray(app.governorates) ? app.governorates : [];
  if (
    governorates.length > 0 &&
    !(profile.governorate && governorates.includes(profile.governorate))
  )
    return false;
  if (appStage !== "university") {
    const grades = Array.isArray(app.grades) ? app.grades : [];
    const tracks = Array.isArray(app.tracks) ? app.tracks : [];
    const systems = Array.isArray(app.education_systems)
      ? app.education_systems
      : [];
    if (grades.length > 0 && !grades.includes(profile.grade)) return false;
    if (
      appStage === "secondary" &&
      tracks.length > 0 &&
      !tracks.includes(profile.track ?? "")
    )
      return false;
    return (
      systems.length === 0 ||
      systems.includes(profile.education_system ?? "")
    );
  }
  if (!isUniversityProfile(profile)) return false;
  const years = Array.isArray(app.university_years) ? app.university_years : [];
  const faculties = Array.isArray(app.faculties) ? app.faculties : [];
  const systems = Array.isArray(app.education_systems)
    ? app.education_systems
    : [];
  if (years.length > 0 && !years.includes(profile?.grade ?? "")) {
    return false;
  }
  if (faculties.length > 0 && !faculties.includes(profile?.track ?? "")) {
    return false;
  }
  // University rows may also carry faculty restrictions in `tracks`
  // (seeded that way by some SQL); honor both so a pharmacy-only row
  // never renders for an engineering student.
  const tracks = Array.isArray(app.tracks) ? app.tracks : [];
  if (tracks.length > 0 && !tracks.includes(profile?.track ?? "")) {
    return false;
  }
  return (
    systems.length === 0 ||
    systems.includes(profile?.education_system ?? "")
  );
}

export function friendlyWorkspaceError(error: unknown, fallback: string) {
  const message =
    error && typeof error === "object" && "message" in error
      ? String((error as { message?: unknown }).message ?? "")
      : "";
  const normalized = message.toLowerCase();
  if (
    normalized.includes("does not exist") ||
    normalized.includes("schema cache") ||
    normalized.includes("could not find the table")
  ) {
    return "الميزة جاهزة في التطبيق، لكن جداولها لسه محتاجة تفعيل في قاعدة البيانات. جرّب بعد تشغيل تحديث قاعدة البيانات.";
  }
  if (normalized.includes("row-level security") || normalized.includes("permission denied")) {
    return "مش مسموح بتنفيذ العملية دي على الحساب الحالي.";
  }
  if (normalized.includes("check constraint") || normalized.includes("invalid input")) {
    return "راجع البيانات المدخلة، خصوصًا الروابط والتواريخ، وحاول تاني.";
  }
  return fallback;
}

export function formatDateTime(value: string, locale = "ar-EG") {
  return new Intl.DateTimeFormat(locale, {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
}

export function formatDate(value: string | null, locale = "ar-EG") {
  if (!value) return locale.startsWith("ar") ? "غير محدد" : "Not set";
  return new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(`${value}T12:00:00`));
}

export function timeRemainingLabel(dueAt: string, now = new Date(), language: "ar" | "en" = "ar") {
  const diffMs = new Date(dueAt).getTime() - now.getTime();
  const absMinutes = Math.max(1, Math.round(Math.abs(diffMs) / 60_000));
  const amount =
    absMinutes < 60
      ? language === "ar" ? `${absMinutes} دقيقة` : `${absMinutes} min`
      : absMinutes < 60 * 24
        ? language === "ar" ? `${Math.round(absMinutes / 60)} ساعة` : `${Math.round(absMinutes / 60)} hr`
        : language === "ar" ? `${Math.round(absMinutes / (60 * 24))} يوم` : `${Math.round(absMinutes / (60 * 24))} days`;
  if (language === "en") return diffMs < 0 ? `${amount} overdue` : `${amount} left`;
  return diffMs < 0 ? `متأخر من ${amount}` : `فاضل ${amount}`;
}

export function toDateTimeLocal(value: string) {
  const date = new Date(value);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

export function defaultDueDateTimeLocal() {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  date.setHours(20, 0, 0, 0);
  return toDateTimeLocal(date.toISOString());
}

export function validOptionalUrl(value: string) {
  const trimmed = value.trim();
  return !trimmed || /^https?:\/\//i.test(trimmed);
}

export const priorityLabels: Record<CourseTask["priority"], string> = {
  low: "منخفضة",
  normal: "عادية",
  high: "عالية",
  urgent: "عاجلة",
};

export const taskStatusLabels: Record<CourseTask["status"], string> = {
  pending: "لسه ما بدأتش",
  in_progress: "شغال عليها",
  completed: "خلصت",
  cancelled: "ملغية",
};

export const courseStatusLabels: Record<Course["status"], string> = {
  active: "شغال",
  paused: "متوقف مؤقتًا",
  completed: "خلص",
  archived: "مؤرشف",
};
