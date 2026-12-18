import type { Profile } from "@/lib/profile";
import { supabase, withTimeout } from "@/lib/supabase";
import { cairoTodayKey } from "@/lib/dates";
import {
  educationSystemOptions,
  gradeOptions,
  opportunityTrackOptions,
  optionLabel,
  optionLabels,
  stageOptions,
  type Stage,
} from "@/lib/taxonomy";

/**
 * Shared helpers for the engagement bundle: share, success stories,
 * deadline calendar (.ics), unified search, badges, newsletter
 * preference, and yearly goals. Everything here respects the same
 * strict exact-segment isolation as فرصي: opportunities are only ever
 * fetched for the signed-in student's own stage + grade + system +
 * track + governorate, and re-checked client-side (an admin previewing
 * as a student must not see other segments or other governorates).
 */

export type MyOpportunity = {
  id: string;
  title: string;
  provider: string;
  description: string;
  category: string;
  deadline: string;
  application_url: string;
  source_url: string;
  verified: boolean;
  last_verified_at: string | null;
  education_systems: string[];
  tracks: string[];
  governorates: string[];
};

/** Exact-segment published opportunities for this profile (فرصي query). */
export async function fetchMyOpportunities(
  profile: Profile,
): Promise<MyOpportunity[]> {
  if (!supabase || !profile.stage || !profile.grade || !profile.education_system) {
    return [];
  }
  const today = cairoTodayKey();
  let queryBuilder = supabase
    .from("opportunities")
    .select(
      "id,title,provider,description,category,deadline,application_url,source_url,verified,last_verified_at,education_systems,tracks,governorates",
    )
    .eq("status", "published")
    .eq("stage", profile.stage)
    .contains("grades", [profile.grade])
    .gte("deadline", today)
    .or(
      `education_systems.eq.{},education_systems.cs.{${profile.education_system}}`,
    );
  queryBuilder = profile.track
    ? queryBuilder.or(`tracks.eq.{},tracks.cs.{${profile.track}}`)
    : queryBuilder.eq("tracks", "{}");
  const { data, error } = await withTimeout(
    queryBuilder.order("deadline", { ascending: true }),
  );
  if (error) throw error;
  return ((data ?? []) as MyOpportunity[]).filter(
    (opportunity) => opportunity.deadline.slice(0, 10) >= today,
  ).filter(
    (opportunity) =>
      (opportunity.education_systems.length === 0 ||
        opportunity.education_systems.includes(profile.education_system as string)) &&
      (opportunity.tracks.length === 0 ||
        (profile.track !== null && opportunity.tracks.includes(profile.track))) &&
      // Empty governorates = all governorates; a restricted opportunity
      // only matches the student's own governorate (never when unset).
      ((opportunity.governorates ?? []).length === 0 ||
        (profile.governorate !== null &&
          opportunity.governorates.includes(profile.governorate))),
  );
}

/** Arabic-friendly search normalization (diacritics, ة/ه, ي/ى, إ/ا). */
export function normalizeSearchText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[ً-ٰٟ]/g, "")
    .replace(/[إأآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Searchable eligibility terms for a directory app/opportunity: stage,
 * grades, education systems, and tracks/faculties as both raw values and
 * Arabic labels, so searching «هندسة» or «الصف الثالث الثانوي» finds the
 * apps eligible for that segment. An empty eligibility array means "all
 * values in this stage", so every label of that dimension is included.
 */
export function eligibilitySearchTerms(input: {
  stage: Stage | null | undefined;
  grades?: string[] | null;
  educationSystems?: string[] | null;
  tracks?: string[] | null;
  faculties?: string[] | null;
}): string[] {
  const stage = input.stage ?? "university";
  const grades = input.grades ?? [];
  const systems = input.educationSystems ?? [];
  const tracks = [...(input.tracks ?? []), ...(input.faculties ?? [])];
  const trackOptions = opportunityTrackOptions(stage, systems);
  return [
    stage,
    optionLabel(stageOptions, stage),
    ...grades,
    ...(grades.length > 0
      ? optionLabels(gradeOptions[stage], grades)
      : gradeOptions[stage].map((option) => option.label)),
    ...systems,
    ...(systems.length > 0
      ? optionLabels(educationSystemOptions[stage], systems)
      : educationSystemOptions[stage].map((option) => option.label)),
    ...tracks,
    ...(tracks.length > 0
      ? optionLabels(trackOptions, tracks)
      : trackOptions.map((option) => option.label)),
  ].filter(Boolean);
}

export function matchesSearch(query: string, fields: Array<string | null | undefined>) {
  const needle = normalizeSearchText(query);
  if (!needle) return true;
  const haystack = normalizeSearchText(fields.filter(Boolean).join(" "));
  return needle.split(" ").every((word) => haystack.includes(word));
}

/* ------------------------------------------------------------------ */
/* Success stories (site_settings key "success_stories")               */
/* ------------------------------------------------------------------ */

export type SuccessStory = {
  nameAr: string;
  nameEn: string;
  stageAr: string;
  stageEn: string;
  quoteAr: string;
  quoteEn: string;
  opportunityAr: string;
  opportunityEn: string;
};

export const SUCCESS_STORIES_KEY = "success_stories";

function storyText(value: unknown, maxLength = 600): string {
  return typeof value === "string" ? value.slice(0, maxLength) : "";
}

/** Untrusted JSON from site_settings → safe story list (may be empty). */
export function normalizeSuccessStories(value: unknown): SuccessStory[] {
  if (!value || typeof value !== "object" || Array.isArray(value)) return [];
  const stories = (value as { stories?: unknown }).stories;
  if (!Array.isArray(stories)) return [];
  return stories
    .slice(0, 24)
    .filter(
      (story): story is Record<string, unknown> =>
        Boolean(story && typeof story === "object" && !Array.isArray(story)),
    )
    .map((story) => ({
      nameAr: storyText(story.nameAr, 120),
      nameEn: storyText(story.nameEn, 120),
      stageAr: storyText(story.stageAr, 120),
      stageEn: storyText(story.stageEn, 120),
      quoteAr: storyText(story.quoteAr, 800),
      quoteEn: storyText(story.quoteEn, 800),
      opportunityAr: storyText(story.opportunityAr, 200),
      opportunityEn: storyText(story.opportunityEn, 200),
    }))
    .filter((story) => story.quoteAr.trim() || story.quoteEn.trim());
}

/** Null = load failed (distinct from an honestly empty list). */
export async function fetchSuccessStories(): Promise<SuccessStory[] | null> {
  if (!supabase) return [];
  try {
    const { data, error } = await withTimeout(
      supabase
        .from("site_settings")
        .select("value")
        .eq("key", SUCCESS_STORIES_KEY)
        .maybeSingle(),
    );
    if (error) return null;
    if (!data) return [];
    return normalizeSuccessStories(data.value);
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* Deadline calendar (.ics export)                                     */
/* ------------------------------------------------------------------ */

function icsEscape(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

function icsDate(date: string): string {
  return date.slice(0, 10).replace(/-/g, "");
}

function nextDay(date: string): string {
  const value = new Date(`${date.slice(0, 10)}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + 1);
  return value.toISOString().slice(0, 10);
}

/** All-day .ics events for opportunity closing deadlines. */
export function buildOpportunitiesIcs(opportunities: MyOpportunity[]): string {
  const stamp = new Date()
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//SUMM//Opportunity deadlines//AR",
    "CALSCALE:GREGORIAN",
  ];
  for (const opportunity of opportunities) {
    lines.push(
      "BEGIN:VEVENT",
      `UID:${opportunity.id}@summ`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${icsDate(opportunity.deadline)}`,
      `DTEND;VALUE=DATE:${icsDate(nextDay(opportunity.deadline))}`,
      `SUMMARY:${icsEscape(`آخر موعد للتقديم: ${opportunity.title}`)}`,
      `DESCRIPTION:${icsEscape(
        `${opportunity.provider}\nرابط التقديم: ${opportunity.application_url}\nالمصدر: ${opportunity.source_url}`,
      )}`,
      `URL:${opportunity.application_url}`,
      "BEGIN:VALARM",
      "TRIGGER:-P3D",
      "ACTION:DISPLAY",
      `DESCRIPTION:${icsEscape(`فاضل 3 أيام على إغلاق: ${opportunity.title}`)}`,
      "END:VALARM",
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.join("\r\n");
}

export function downloadTextFile(filename: string, content: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

/* ------------------------------------------------------------------ */
/* Achievement badges (computed from real user data)                   */
/* ------------------------------------------------------------------ */

export type BadgeStats = {
  coursesTotal: number;
  coursesCompleted: number;
  tasksCompleted: number;
  notesTotal: number;
  savedApps: number;
  goalsCompleted: number;
};

export type AchievementBadge = {
  id: string;
  icon: string;
  labelAr: string;
  labelEn: string;
  hintAr: string;
  hintEn: string;
  earned: boolean;
  progress: string;
};

export function computeBadges(stats: BadgeStats): AchievementBadge[] {
  const badge = (
    id: string,
    icon: string,
    labelAr: string,
    labelEn: string,
    hintAr: string,
    hintEn: string,
    current: number,
    target: number,
  ): AchievementBadge => ({
    id,
    icon,
    labelAr,
    labelEn,
    hintAr,
    hintEn,
    earned: current >= target,
    progress: `${Math.min(current, target)}/${target}`,
  });
  return [
    badge("first-course", "▦", "بدأت أول كورس", "First course started",
      "ضيف أول كورس في كورساتي", "Add your first course", stats.coursesTotal, 1),
    badge("course-finisher", "★", "خلصت كورس", "Course finisher",
      "علّم كورس واحد كمكتمل", "Mark one course completed", stats.coursesCompleted, 1),
    badge("task-starter", "✓", "أنجزت أول مهمة", "First task done",
      "خلّص مهمة واحدة في مواعيدي", "Complete one task", stats.tasksCompleted, 1),
    badge("task-pro", "◆", "منجز المهام", "Task pro",
      "خلّص 10 مهام", "Complete 10 tasks", stats.tasksCompleted, 10),
    badge("note-taker", "▤", "كاتب ملاحظات", "Note taker",
      "اكتب 5 ملاحظات", "Write 5 notes", stats.notesTotal, 5),
    badge("app-explorer", "⌂", "مستكشف التطبيقات", "App explorer",
      "احفظ 3 تطبيقات مفيدة", "Save 3 helpful apps", stats.savedApps, 3),
    badge("goal-achiever", "◎", "حققت هدف السنة", "Yearly goal achieved",
      "كمّل هدف واحد من أهداف السنة", "Complete one yearly goal", stats.goalsCompleted, 1),
  ];
}

async function countRows(
  table: string,
  filters: Array<[string, string]>,
): Promise<number> {
  if (!supabase) return 0;
  // user_id exists on every counted table (saved_* tables have no id).
  let query = supabase.from(table).select("user_id", { count: "exact", head: true });
  for (const [column, value] of filters) query = query.eq(column, value);
  const { count, error } = await query;
  return error ? 0 : count ?? 0;
}

export async function fetchBadgeStats(userId: string): Promise<BadgeStats> {
  const [
    coursesTotal,
    coursesCompleted,
    tasksCompleted,
    notesTotal,
    savedMinistry,
    savedUniversity,
    goalsCompleted,
  ] = await Promise.all([
    countRows("courses", [["user_id", userId]]),
    countRows("courses", [["user_id", userId], ["status", "completed"]]),
    countRows("course_tasks", [["user_id", userId], ["status", "completed"]]),
    countRows("notes", [["user_id", userId]]),
    countRows("saved_ministry_apps", [["user_id", userId]]),
    countRows("saved_university_apps", [["user_id", userId]]),
    // yearly_goals may not exist until its SQL runs; countRows returns 0.
    countRows("yearly_goals", [["user_id", userId], ["status", "completed"]]),
  ]);
  return {
    coursesTotal,
    coursesCompleted,
    tasksCompleted,
    notesTotal,
    savedApps: savedMinistry + savedUniversity,
    goalsCompleted,
  };
}

/* ------------------------------------------------------------------ */
/* Yearly goals                                                        */
/* ------------------------------------------------------------------ */

export type YearlyGoal = {
  id: string;
  user_id: string;
  title: string;
  description: string | null;
  target_date: string | null;
  progress: number;
  status: "active" | "completed" | "archived";
  created_at: string;
  updated_at: string;
};

export const yearlyGoalColumns =
  "id,user_id,title,description,target_date,progress,status,created_at,updated_at";
