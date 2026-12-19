import type { User } from "@supabase/supabase-js";
import { supabase, withTimeout } from "@/lib/supabase";
import { isSegmentComplete, type Segment, type Stage } from "@/lib/taxonomy";

export { profileCompleteness } from "@/lib/profile-completeness";
export { emailDomainSuggestion, friendlyAuthError, normalizeAuthEmail } from "@/lib/auth-errors";

export type Profile = {
  id: string;
  email: string | null;
  first_name: string;
  last_name: string;
  role: "student" | "provider" | "support" | "admin";
  stage: Stage | null;
  grade: string | null;
  education_system: string | null;
  track: string | null;
  governorate: string | null;
  city: string | null;
  birth_year: number | null;
  goal: string | null;
  interests: string[];
  whatsapp_number: string | null;
  whatsapp_opt_in: boolean;
  notification_channel: "web" | "whatsapp" | "email";
  reminder_days_before: number;
  onboarding_completed: boolean;
  institution_name?: string | null;
  skills?: string[];
  avatar_style?: string | null;
  /** Photo URL (Supabase Storage `avatars` bucket) or compressed data URL. */
  avatar_url?: string | null;
  bio?: string | null;
  /** Up to three public links (LinkedIn/GitHub/portfolio...). */
  links?: string[];
};

/**
 * The student's photo, if any. `avatar_url` is the real column; before its
 * SQL runs, the profile page falls back to storing the photo URL/data URL
 * in `avatar_style` (otherwise a plain initials-color name), so both are
 * checked here and every surface renders the same photo.
 */
export function profileAvatarUrl(
  profile: Pick<Profile, "avatar_url" | "avatar_style"> | null | undefined,
): string | null {
  if (profile?.avatar_url) return profile.avatar_url;
  const style = profile?.avatar_style ?? "";
  return style.startsWith("data:image/") || /^https?:\/\//.test(style) ? style : null;
}

/** Initials-color name, or null when `avatar_style` holds a photo instead. */
export function profileAvatarColor(
  profile: Pick<Profile, "avatar_style"> | null | undefined,
): string | null {
  const style = profile?.avatar_style ?? "";
  return style && !style.startsWith("data:") && !/^https?:\/\//.test(style)
    ? style
    : null;
}

/** Goals are stored as up to three canonical codes in the existing text column. */
export function parseProfileGoals(goal: string | null | undefined): string[] {
  if (!goal) return [];
  return [...new Set(goal.split(",").map((value) => value.trim()).filter(Boolean))].slice(0, 3);
}

export function serializeProfileGoals(goals: string[]): string {
  return [...new Set(goals)].slice(0, 3).join(",");
}

/** Local Egyptian mobile digits for display beside a fixed +20 prefix. */
export function localEgyptianWhatsappNumber(value: string | null | undefined): string {
  const digits = (value ?? "").replace(/\D/g, "");
  if (digits.startsWith("20")) return digits.slice(2);
  if (digits.startsWith("0")) return digits.slice(1);
  return digits;
}

/** Normalize an Egyptian WhatsApp number to +201xxxxxxxxx, or null if invalid/empty. */
export function normalizeEgyptianWhatsappNumber(value: string): string | null {
  const local = localEgyptianWhatsappNumber(value);
  return /^1\d{9}$/.test(local) ? `+20${local}` : null;
}

export const profileColumns =
  "id,email,first_name,last_name,role,stage,grade,education_system,track,governorate,city,birth_year,goal,interests,whatsapp_number,whatsapp_opt_in,notification_channel,reminder_days_before,onboarding_completed";

export function profileSegment(profile: Profile | null): Segment {
  return {
    stage: profile?.stage ?? "",
    grade: profile?.grade ?? "",
    educationSystem: profile?.education_system ?? "",
    track: profile?.track ?? "",
  };
}

export async function getCurrentUser(): Promise<User | null> {
  if (!supabase) return null;
  // A stalled auth request must not hang every page's loading state.
  const { data, error } = await withTimeout(supabase.auth.getUser());
  if (error) return null;
  return data.user;
}

export const profileExtendedColumns = `${profileColumns},institution_name,skills,avatar_style`;
/** Newest tier: photo/bio/links. Needs its SQL (avatar_url, bio, links). */
export const profileFullColumns = `${profileExtendedColumns},avatar_url,bio,links`;

export async function fetchProfile(userId: string): Promise<Profile | null> {
  if (!supabase) return null;
  // Columns arrive in tiers via SQL files Mohamed runs by hand. Try the
  // fullest set first and degrade tier by tier, so a not-yet-run migration
  // never breaks the app or hides fields from an earlier tier.
  for (const columns of [profileFullColumns, profileExtendedColumns, profileColumns]) {
    const { data, error } = await withTimeout(
      supabase.from("profiles").select(columns).eq("id", userId).maybeSingle(),
    );
    if (!error) return (data as Profile | null) ?? null;
    if (columns === profileColumns) throw error;
  }
  return null;
}

/**
 * Creates the student's profile row on first authenticated access.
 * This also covers email-confirmation signups, where no session exists at
 * signup time and therefore RLS correctly prevents an immediate insert.
 */
export async function ensureProfile(user: User): Promise<Profile> {
  if (!supabase) throw new Error("Supabase غير مضبوط بعد.");
  const existing = await fetchProfile(user.id);
  if (existing) return existing;

  const metadata = user.user_metadata ?? {};
  const { data, error } = await withTimeout(
    supabase
      .from("profiles")
      .insert({
      id: user.id,
      email: user.email ?? null,
      first_name: typeof metadata.first_name === "string" ? metadata.first_name : "",
      last_name: typeof metadata.last_name === "string" ? metadata.last_name : "",
      role: "student",
    })
      .select(profileColumns)
      .single(),
  );

  if (error) {
    // A parallel tab/request may have created the row first.
    const raced = await fetchProfile(user.id);
    if (raced) return raced;
    throw error;
  }
  return data as Profile;
}

export function destinationForProfile(profile: Profile | null) {
  // Mandatory study/university data: onboarding_completed alone is not
  // enough — the exact segment must be present and valid.
  if (
    !profile ||
    !profile.onboarding_completed ||
    !isSegmentComplete(profileSegment(profile))
  ) {
    return "/onboarding";
  }
  return "/dashboard";
}

export async function routeAfterAuth(): Promise<string> {
  const user = await getCurrentUser();
  if (!user) return "/login";
  const profile = await ensureProfile(user);
  return destinationForProfile(profile);
}

