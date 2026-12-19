// Pure profile-completeness logic (no Supabase/React imports) so it can be
// unit-tested with Node's test runner. `lib/profile.ts` re-exports it.
//
// A field only counts when it holds a real, valid value: whitespace-only
// text, blank array entries, an incomplete/invalid study segment (e.g. a
// university student with no faculty/track), an unknown governorate, or an
// impossible birth year must not inflate the percentage.

import {
  governorateOptions,
  isSegmentComplete,
  type Segment,
  type Stage,
  // @ts-expect-error -- Node ESM tests need the explicit .ts extension.
} from "./taxonomy.ts";
// @ts-expect-error -- Node ESM tests need the explicit .ts extension.
import { cairoYear } from "./dates.ts";

export type ProfileCompletenessInput = {
  first_name?: string | null;
  last_name?: string | null;
  stage?: string | null;
  grade?: string | null;
  education_system?: string | null;
  track?: string | null;
  institution_name?: string | null;
  governorate?: string | null;
  city?: string | null;
  birth_year?: number | null;
  interests?: string[] | null;
  skills?: string[] | null;
  avatar_url?: string | null;
  avatar_style?: string | null;
  goal?: string | null;
  bio?: string | null;
};

/** Initials colors the UI actually offers (see components/personal-details). */
const AVATAR_COLORS = new Set(["violet", "teal", "orange", "pink", "blue", "green"]);
const STAGES = new Set(["youth", "secondary", "university"]);

function hasText(value: string | null | undefined): boolean {
  return typeof value === "string" && value.trim().length > 0;
}

function hasItem(values: string[] | null | undefined): boolean {
  return Array.isArray(values) && values.some((value) => hasText(value));
}

function hasAvatar(profile: ProfileCompletenessInput): boolean {
  if (hasText(profile.avatar_url)) return true;
  const style = profile.avatar_style?.trim() ?? "";
  return (
    style.startsWith("data:image/") ||
    /^https?:\/\//i.test(style) ||
    AVATAR_COLORS.has(style)
  );
}

function hasValidSegment(profile: ProfileCompletenessInput): boolean {
  if (!profile.stage || !STAGES.has(profile.stage)) return false;
  const segment: Segment = {
    stage: profile.stage as Stage,
    grade: profile.grade ?? "",
    educationSystem: profile.education_system ?? "",
    track: profile.track ?? "",
  };
  return isSegmentComplete(segment);
}

/** Clamp any computed/stored value to a displayable whole percent. */
export function clampProfileCompleteness(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, Math.round(value)));
}

/** Profile completeness % (0–100) from real filled fields only. */
export function profileCompleteness(
  profile: ProfileCompletenessInput | null | undefined,
  currentYear: number = cairoYear(),
): number {
  if (!profile) return 0;
  const checks = [
    hasText(profile.first_name) && hasText(profile.last_name),
    hasValidSegment(profile),
    hasText(profile.institution_name),
    Boolean(
      profile.governorate &&
        governorateOptions.some((option) => option.value === profile.governorate),
    ),
    hasText(profile.city),
    Boolean(
      typeof profile.birth_year === "number" &&
        Number.isInteger(profile.birth_year) &&
        profile.birth_year >= 1950 &&
        profile.birth_year <= currentYear,
    ),
    hasItem(profile.interests),
    hasItem(profile.skills),
    hasAvatar(profile),
    // Goals are stored comma-separated; "," or " , " is not a goal.
    hasText(profile.goal) &&
      (profile.goal ?? "").split(",").some((goal) => goal.trim().length > 0),
    hasText(profile.bio),
  ];
  return clampProfileCompleteness(
    (checks.filter(Boolean).length / checks.length) * 100,
  );
}
