"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { SegmentPicker } from "@/components/segment-picker";
import { useLanguage } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  ensureProfile,
  getCurrentUser,
  parseProfileGoals,
  serializeProfileGoals,
  profileSegment,
  type Profile,
} from "@/lib/profile";
import { supabase, withTimeout } from "@/lib/supabase";
import { cairoYear } from "@/lib/dates";
import {
  emptySegment,
  goalOptions,
  interestOptions,
  isSegmentComplete,
  normalizeGovernorate,
  defaultEducationSystem,
  validBirthYearForSegment,
  type Option,
  type Segment,
} from "@/lib/taxonomy";

function ChoiceChips({
  title,
  options,
  value,
  onChange,
  multiple = false,
  hint,
}: {
  title: string;
  hint?: string;
  options: Option[];
  value: string | string[];
  onChange: (value: string) => void;
  multiple?: boolean;
}) {
  return (
    <fieldset className="mt-8">
      <legend className="text-xl font-black">{title}</legend>
      {hint && <p className="mt-1 text-sm font-bold text-slate-500">{hint}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        {options.map((option) => {
          const selected = multiple
            ? Array.isArray(value) && value.includes(option.value)
            : value === option.value;
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={selected}
              onClick={() => onChange(option.value)}
              className={`min-h-11 rounded-full border px-4 py-2 font-bold transition ${
                selected
                  ? "border-violet-700 bg-violet-700 text-white"
                  : "border-slate-200 bg-white text-slate-800 hover:border-violet-400 hover:bg-violet-50"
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

export default function OnboardingPage() {
  const router = useRouter();
  const { tr } = useLanguage();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [segment, setSegment] = useState<Segment>(emptySegment);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [governorate, setGovernorate] = useState("");
  const [city, setCity] = useState("");
  const [institution, setInstitution] = useState("");
  const [faculty, setFaculty] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [goals, setGoals] = useState<string[]>([]);
  const [interests, setInterests] = useState<string[]>([]);
  const [otherInterest, setOtherInterest] = useState("");
  // In-site notifications are always on; this is the one extra channel.
  const notificationChannel = "email" as const;
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const user = await getCurrentUser();
        if (!user) {
          router.replace("/login");
          return;
        }
        const loaded = await ensureProfile(user);
        if (!active) return;
        if (loaded.onboarding_completed && isSegmentComplete(profileSegment(loaded))) {
          router.replace("/dashboard");
          return;
        }
        setProfile(loaded);
        setSegment(profileSegment(loaded));
        setFirstName(loaded.first_name);
        setLastName(loaded.last_name);
        setGovernorate(loaded.governorate ?? "");
        setCity(loaded.city ?? "");
        const [savedInstitution, savedFaculty] = (loaded.institution_name ?? "").split(" — ");
        setInstitution(savedInstitution ?? "");
        setFaculty(savedFaculty ?? "");
        setBirthDate(loaded.birth_year ? `${loaded.birth_year}-01-01` : "");
        setGoals(parseProfileGoals(loaded.goal));
        const savedInterests = loaded.interests ?? [];
        setInterests(savedInterests.filter((item) => !item.startsWith("other:")));
        const savedOther = savedInterests.find((item) => item.startsWith("other:"));
        if (savedOther) {
          setInterests((current) => [...current, "other"]);
          setOtherInterest(savedOther.slice("other:".length));
        }
      } catch {
        if (active) setMessage(tr("تعذر تحميل ملفك. حدّث الصفحة وحاول تاني.", "Couldn't load your profile. Refresh and try again."));
      } finally {
        if (active) setLoadingProfile(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [router]);

  const progress = useMemo(() => {
    const checks = [
      Boolean(segment.stage),
      Boolean(segment.grade),
      isSegmentComplete(segment),
      Boolean(firstName.trim() && lastName.trim()),
      Boolean(normalizeGovernorate(governorate) && city.trim()),
      institution.trim().length >= 3,
      Boolean(birthDate),
      goals.length > 0,
      interests.length > 0,
    ];
    return Math.round((checks.filter(Boolean).length / checks.length) * 100);
  }, [birthDate, city, firstName, goals.length, governorate, institution, interests.length, lastName, segment]);

  function toggleGoal(value: string) {
    setGoals((current) =>
      current.includes(value)
        ? current.filter((item) => item !== value)
        : current.length >= 3
          ? current
          : [...current, value],
    );
  }

  function toggleInterest(value: string) {
    setInterests((current) =>
      current.includes(value)
        ? current.filter((item) => item !== value)
        : [...current, value],
    );
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setMessage("");
    if (!supabase || !profile) return;
    if (!firstName.trim() || !lastName.trim() || !city.trim()) {
      setMessage(
        tr(
          "اكتب الاسم الأول واسم العائلة والمدينة أو المركز.",
          "Enter your first name, last name, and city or district.",
        ),
      );
      return;
    }
    // Study/university data is mandatory — never optional.
    if (!isSegmentComplete(segment) || !segment.stage) {
      setMessage(
        tr(
          "بيانات الدراسة إلزامية: اختار المرحلة والصف أو السنة والمسار أو الكلية المناسبة لمرحلتك.",
          "Study details are required: choose your stage, grade or year, and the track or faculty for your stage.",
        ),
      );
      return;
    }
    if (institution.trim().length < 3) {
      setMessage(tr(
        segment.stage === "university" ? "اسم الجامعة إلزامي، اكتبه كامل." : "اسم المدرسة إلزامي، اكتبه كامل.",
        segment.stage === "university" ? "University name is required." : "School name is required.",
      ));
      return;
    }
    const canonicalGovernorate = normalizeGovernorate(governorate);
    if (!canonicalGovernorate) {
      setMessage(tr("اكتب اسم محافظة صحيح.", "Enter a valid governorate name."));
      return;
    }
    if (segment.stage === "university" && faculty.trim().length < 3) {
      setMessage(tr("اسم الكلية إلزامي، اكتبه كامل.", "Faculty name is required."));
      return;
    }
    const parsedBirthYear = validBirthYearForSegment(birthDate, segment, cairoYear());
    if (!parsedBirthYear) {
      setMessage(tr("تاريخ الميلاد غير صحيح بالنسبة لمرحلتك وصفك. اكتب تاريخ ميلادك كامل.", "Birth date does not match your stage and grade. Enter your full birth date."));
      return;
    }
    if (interests.includes("other") && otherInterest.trim().length < 2) {
      setMessage(tr("ياريت توضح اهتماماتك الأخرى.", "Please clarify your other interests."));
      return;
    }
    if (goals.length === 0) {
      setMessage(tr("اختار هدفًا واحدًا على الأقل، ولحد 3 أهداف.", "Choose at least one goal, up to three."));
      return;
    }
    if (interests.length === 0) {
      setMessage(tr("اختار اهتمامًا واحدًا على الأقل.", "Choose at least one interest."));
      return;
    }

    setSaving(true);
    const payload = {
          first_name: firstName.trim(),
          last_name: lastName.trim(),
          stage: segment.stage,
          grade: segment.grade,
          education_system: defaultEducationSystem(segment),
          track: segment.track || null,
          governorate: canonicalGovernorate,
          city: city.trim(),
          birth_year: parsedBirthYear,
          goal: serializeProfileGoals(goals),
          interests: interests.includes("other")
            ? [...interests.filter((item) => item !== "other"), `other:${otherInterest.trim()}`]
            : interests,
          whatsapp_opt_in: false,
          notification_channel: notificationChannel,
          onboarding_completed: true,
    };
    const institutionName =
      segment.stage === "university"
        ? `${institution.trim()} — ${faculty.trim()}`
        : institution.trim();
    let error: { message?: string; code?: string } | null = null;
    // Root-cause-proof save: re-read the signed-in user (a stale profile
    // id after delete/re-register made update match 0 rows and .single()
    // fail as "تعذر حفظ بياناتك"), ensure the row exists, update with
    // maybeSingle, insert if missing, and retry once on timeout.
    const client = supabase;
    const saveOnce = async (withInstitution: boolean) => {
      const user = await getCurrentUser();
      if (!user) return { message: "no-session", code: "no-session" };
      const existing = await ensureProfile(user);
      // P0001 root cause: prevent_locked_profile_change() raises when a
      // profile already marked onboarding_completed is updated with any
      // locked segment field (even re-saving from a bounced onboarding
      // visit). For such rows only non-locked fields may be written;
      // segment changes go through the stage-change request flow.
      const {
        stage: _stage,
        grade: _grade,
        education_system: _system,
        track: _track,
        onboarding_completed: _done,
        ...unlockedPayload
      } = payload;
      const effectivePayload = existing.onboarding_completed
        ? unlockedPayload
        : payload;
      const body = withInstitution
        ? { ...effectivePayload, institution_name: institutionName }
        : effectivePayload;
      const updated = await withTimeout(
        client
          .from("profiles")
          .update(body)
          .eq("id", user.id)
          .select("id,onboarding_completed")
          .maybeSingle(),
      );
      if (updated.error) return updated.error;
      if (updated.data?.onboarding_completed) return null;
      const inserted = await withTimeout(
        client
          .from("profiles")
          .insert({ ...body, id: user.id, email: user.email ?? profile.email, role: "student" })
          .select("id")
          .maybeSingle(),
      );
      return inserted.error;
    };
    try {
      error = await saveOnce(true);
      if (error && /institution_name/.test(error.message ?? "")) {
        error = await saveOnce(false);
      }
      if (error && /timeout|fetch|network/i.test(error.message ?? "")) {
        error = await saveOnce(true);
      }
    } catch (caught) {
      error = { message: caught instanceof Error ? caught.message : "timeout" };
    }
    setSaving(false);

    if (error) {
      const detail = [error.code, error.message].filter(Boolean).join(": ");
      setMessage(
        tr(
          `تعذر حفظ بياناتك (${detail}). راجع الاختيارات وحاول تاني.`,
          `Couldn't save your details (${detail}). Review your choices and try again.`,
        ),
      );
      return;
    }
    router.replace("/dashboard");
    router.refresh();
  }

  if (loadingProfile) {
    return (
      <section className="mx-auto max-w-3xl py-10">
        <Card>
          <p className="font-bold">جاري تجهيز بياناتك...</p>
        </Card>
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-4xl px-1 py-4 sm:py-8">
      <div>
        <Link href="/" className="inline-flex min-h-11 items-center font-bold text-violet-800">
          رجوع للرئيسية
        </Link>
      </div>

      <Card className="mt-5">
        <p className="font-bold text-violet-700">إكمال الملف</p>
        <h1 className="summ-page-title mt-2">خلّينا نعرف الفرص المناسبة ليك</h1>
        <p className="mt-3 leading-8 text-slate-600">
          {tr(
            "بيانات الدراسة أو الجامعة إلزامية ومش اختيارية: المرحلة والصف أو السنة والمسار أو الكلية. هتتقفل بعد الحفظ، وتغييرها بعد كده بيكون بطلب تغيير مرحلة وموافقة الإدارة. اهتماماتك تقدر تغيّرها في أي وقت.",
            "Study or university details are required, not optional: stage, grade or year, and track or faculty. They lock after saving; changing them later needs a reviewed stage-change request. Interests can be changed anytime.",
          )}
        </p>
        <div className="mt-6 h-3 overflow-hidden rounded-full bg-slate-100" aria-label={`اكتمل ${progress}%`}>
          <div className="h-full bg-violet-700 transition-all" style={{ width: `${progress}%` }} />
        </div>
        <p className="mt-2 text-sm font-bold text-slate-500">اكتمل {progress}%</p>

        <form onSubmit={submit}>
          <SegmentPicker compact value={segment} onChange={setSegment} />


          <h2 className="mt-10 text-2xl font-black">بياناتك الأساسية</h2>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <label className="block font-bold">
              الاسم الأول <span aria-hidden="true" className="text-violet-700">*</span>
              <input
                className="mt-2 w-full rounded-xl border border-slate-300 p-3"
                value={firstName}
                onChange={(event) => setFirstName(event.target.value)}
                autoComplete="given-name"
                required
              />
            </label>
            <label className="block font-bold">
              اسم العائلة <span aria-hidden="true" className="text-violet-700">*</span>
              <input
                className="mt-2 w-full rounded-xl border border-slate-300 p-3"
                value={lastName}
                onChange={(event) => setLastName(event.target.value)}
                autoComplete="family-name"
                required
              />
            </label>
            <label className="block font-bold">
              المحافظة <span aria-hidden="true" className="text-violet-700">*</span>
              <input
                className="mt-2 w-full rounded-xl border border-slate-300 p-3"
                value={governorate}
                onChange={(event) => setGovernorate(event.target.value)}
                onBlur={() => {
                  const canonical = normalizeGovernorate(governorate);
                  if (canonical) setGovernorate(canonical);
                }}
                placeholder="مثال: الدقهلية"
                required
              />
            </label>
            <label className="block font-bold">
              المركز أو المدينة <span aria-hidden="true" className="text-violet-700">*</span>
              <input
                className="mt-2 w-full rounded-xl border border-slate-300 p-3"
                value={city}
                onChange={(event) => setCity(event.target.value)}
                autoComplete="address-level2"
                required
              />
            </label>
            <label className="block font-bold">
              {segment.stage === "university" ? "اسم الجامعة" : "اسم المدرسة"} <span aria-hidden="true" className="text-violet-700">*</span>
              <input
                className="mt-2 min-h-11 w-full rounded-xl border border-slate-300 p-3 text-base"
                value={institution}
                onChange={(event) => setInstitution(event.target.value)}
                autoComplete="organization"
                placeholder={segment.stage === "university" ? "مثال: جامعة المنصورة الأهلية" : "مثال: مدرسة النور الثانوية"}
                required
              />
            </label>
            {segment.stage === "university" && (
              <label className="block font-bold">
                اسم الكلية <span aria-hidden="true" className="text-violet-700">*</span>
                <input
                  className="mt-2 min-h-11 w-full rounded-xl border border-slate-300 p-3 text-base"
                  value={faculty}
                  onChange={(event) => setFaculty(event.target.value)}
                  placeholder="مثال: كلية الهندسة"
                  required
                />
              </label>
            )}
            <label className="block font-bold">
              تاريخ الميلاد <span aria-hidden="true" className="text-violet-700">*</span>
              <input
                className="mt-2 w-full rounded-xl border border-slate-300 p-3"
                type="date"
                value={birthDate}
                onChange={(event) => setBirthDate(event.target.value)}
                required
              />
            </label>
          </div>

          <ChoiceChips
            title="هدفك الحالي إيه؟"
            hint={tr(`اختار لحد 3 أهداف (${goals.length}/3)`, `Choose up to 3 goals (${goals.length}/3)`)}
            options={goalOptions}
            value={goals}
            onChange={toggleGoal}
            multiple
          />
          <ChoiceChips
            title="اهتماماتك إيه؟"
            options={interestOptions}
            value={interests}
            onChange={toggleInterest}
            multiple
          />
          {interests.includes("other") && (
            <label className="mt-4 block font-bold">
              ياريت توضح اهتماماتك الأخرى
              <input
                className="mt-2 w-full rounded-xl border border-slate-300 p-3"
                value={otherInterest}
                onChange={(event) => setOtherInterest(event.target.value)}
                placeholder="اكتب اهتماماتك"
              />
            </label>
          )}

          {message && (
            <p className="mt-6 rounded-xl bg-amber-50 p-3 leading-7 text-amber-900">{message}</p>
          )}
          <Button className="mt-8 w-full" type="submit" disabled={saving}>
            {saving ? "جاري الحفظ..." : "حفظ وبدء رؤية فرصي"}
          </Button>
        </form>
      </Card>
    </section>
  );
}
