import type { User } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import { isSegmentComplete, type Segment, type Stage } from "@/lib/taxonomy";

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
};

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
  const { data, error } = await supabase.auth.getUser();
  if (error) return null;
  return data.user;
}

export async function fetchProfile(userId: string): Promise<Profile | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("profiles")
    .select(profileColumns)
    .eq("id", userId)
    .maybeSingle();
  if (error) throw error;
  return (data as Profile | null) ?? null;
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
  const { data, error } = await supabase
    .from("profiles")
    .insert({
      id: user.id,
      email: user.email ?? null,
      first_name: typeof metadata.first_name === "string" ? metadata.first_name : "",
      last_name: typeof metadata.last_name === "string" ? metadata.last_name : "",
      role: "student",
    })
    .select(profileColumns)
    .single();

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

export function friendlyAuthError(message: string) {
  const normalized = message.toLowerCase();
  if (normalized.includes("invalid login credentials")) {
    return "البريد الإلكتروني أو كلمة المرور غير صحيحة.";
  }
  if (normalized.includes("email not confirmed")) {
    return "لازم تأكد بريدك الإلكتروني الأول من الرسالة اللي وصلتك.";
  }
  if (normalized.includes("user already registered")) {
    return "في حساب مسجل بالبريد ده. جرّب تسجيل الدخول.";
  }
  if (normalized.includes("password")) {
    return "كلمة المرور مش مطابقة لشروط الأمان. اختر كلمة مرور أقوى.";
  }
  if (normalized.includes("rate limit")) {
    return "حصلت محاولات كتير في وقت قصير. استنى شوية وحاول تاني.";
  }
  return message;
}
