import type { Profile } from "@/lib/profile";
import { trackRequired, type Stage } from "@/lib/taxonomy";

export type MinistryCode =
  | "education"
  | "higher_education"
  | "communications"
  | "youth_sports"
  | "health"
  | "manpower"
  | "culture"
  | "other_government";

export type MinistryCategory =
  | "learning"
  | "student_service"
  | "admissions"
  | "training"
  | "government_service"
  | "youth_programs"
  | "research"
  | "career"
  | "other";

export type MinistryApp = {
  id: string;
  slug: string;
  ministry_code: MinistryCode;
  name_ar: string;
  name_en: string | null;
  provider_ar: string | null;
  provider_en: string | null;
  summary_ar: string;
  summary_en: string | null;
  description_ar: string | null;
  description_en: string | null;
  category: MinistryCategory;
  logo_url: string | null;
  website_url: string | null;
  registration_url: string | null;
  android_url: string | null;
  ios_url: string | null;
  pricing_model: "free" | "freemium" | "paid" | "student_discount" | "unknown";
  price_note_ar: string | null;
  price_note_en: string | null;
  stage: Stage;
  grades: string[];
  /** Optional governorate restriction (empty/absent = nationwide). */
  governorates?: string[] | null;
  education_systems: string[];
  tracks: string[];
  registration_steps_ar: string[];
  registration_steps_en: string[];
  requirements_ar: string[];
  requirements_en: string[];
  source_url: string | null;
  verified: boolean;
  last_verified_at: string | null;
  status: "draft" | "published" | "archived";
  sort_order: number;
  updated_at?: string;
};

export const ministryAppColumns =
  "id,slug,ministry_code,name_ar,name_en,provider_ar,provider_en,summary_ar,summary_en,description_ar,description_en,category,logo_url,website_url,registration_url,android_url,ios_url,pricing_model,price_note_ar,price_note_en,stage,grades,education_systems,tracks,registration_steps_ar,registration_steps_en,requirements_ar,requirements_en,source_url,verified,last_verified_at,status,sort_order,updated_at";

export const ministryOptions: Array<{
  value: MinistryCode;
  labelAr: string;
  labelEn: string;
}> = [
  {
    value: "education",
    labelAr: "التربية والتعليم والتعليم الفني",
    labelEn: "Education and Technical Education",
  },
  {
    value: "higher_education",
    labelAr: "التعليم العالي والبحث العلمي",
    labelEn: "Higher Education and Scientific Research",
  },
  {
    value: "communications",
    labelAr: "الاتصالات وتكنولوجيا المعلومات",
    labelEn: "Communications and Information Technology",
  },
  {
    value: "youth_sports",
    labelAr: "الشباب والرياضة",
    labelEn: "Youth and Sports",
  },
  { value: "health", labelAr: "الصحة والسكان", labelEn: "Health and Population" },
  { value: "manpower", labelAr: "العمل", labelEn: "Labour" },
  { value: "culture", labelAr: "الثقافة", labelEn: "Culture" },
  {
    value: "other_government",
    labelAr: "جهة حكومية أخرى",
    labelEn: "Other government body",
  },
];

export const ministryCategoryOptions: Array<{
  value: MinistryCategory;
  labelAr: string;
  labelEn: string;
}> = [
  { value: "learning", labelAr: "تعلم ومناهج", labelEn: "Learning and curricula" },
  { value: "student_service", labelAr: "خدمة طلابية", labelEn: "Student service" },
  { value: "admissions", labelAr: "قبول وتنسيق", labelEn: "Admissions" },
  { value: "training", labelAr: "تدريب ومنح", labelEn: "Training and grants" },
  {
    value: "government_service",
    labelAr: "خدمة حكومية",
    labelEn: "Government service",
  },
  { value: "youth_programs", labelAr: "برامج شبابية", labelEn: "Youth programs" },
  { value: "research", labelAr: "بحث ومعرفة", labelEn: "Research and knowledge" },
  { value: "career", labelAr: "تأهيل مهني", labelEn: "Career readiness" },
  { value: "other", labelAr: "أخرى", labelEn: "Other" },
];

export function ministryLabel(code: MinistryCode, language: "ar" | "en") {
  const option = ministryOptions.find((item) => item.value === code);
  if (!option) return code;
  return language === "ar" ? option.labelAr : option.labelEn;
}

export function ministryCategoryLabel(
  category: MinistryCategory,
  language: "ar" | "en",
) {
  const option = ministryCategoryOptions.find((item) => item.value === category);
  if (!option) return category;
  return language === "ar" ? option.labelAr : option.labelEn;
}

export function localizedMinistryText(
  language: "ar" | "en",
  arabic: string | null | undefined,
  english: string | null | undefined,
) {
  return language === "ar" ? arabic || english || "" : english || arabic || "";
}

export function localizedMinistryList(
  language: "ar" | "en",
  arabic: string[] | null | undefined,
  english: string[] | null | undefined,
) {
  const primary = language === "ar" ? arabic : english;
  const fallback = language === "ar" ? english : arabic;
  return primary && primary.length > 0 ? primary : fallback ?? [];
}

export function isCompleteStudentProfile(profile: Profile | null) {
  return Boolean(
    profile?.onboarding_completed &&
      profile.stage &&
      profile.grade &&
      profile.education_system &&
      (!trackRequired(profile.stage) || profile.track),
  );
}

/**
 * Client-side defense in depth. RLS is authoritative for students, but an
 * admin can read the whole directory for management; the student page must
 * therefore re-apply the admin's own exact segment before rendering.
 * Empty eligibility arrays mean "all values within this row's stage only".
 */
export function ministryAppMatchesProfile(
  app: MinistryApp,
  profile: Profile | null,
) {
  if (!profile || !isCompleteStudentProfile(profile)) return false;
  // Ministry trainings/grants are opportunities: they reach students only
  // through discovery/admin review in فرصي, never as ministry-app rows.
  if (app.category === "training") return false;
  if (app.status !== "published" || app.stage !== profile.stage) return false;
  const governorates = Array.isArray(app.governorates) ? app.governorates : [];
  if (
    governorates.length > 0 &&
    !(profile.governorate && governorates.includes(profile.governorate))
  )
    return false;
  if (app.grades.length > 0 && !app.grades.includes(profile.grade ?? "")) {
    return false;
  }
  if (
    app.education_systems.length > 0 &&
    !app.education_systems.includes(profile.education_system ?? "")
  ) {
    return false;
  }
  if (profile.stage === "youth") return app.tracks.length === 0;
  return app.tracks.length === 0 || app.tracks.includes(profile.track ?? "");
}
