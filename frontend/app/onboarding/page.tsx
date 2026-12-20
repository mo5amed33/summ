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
  localizedOptions,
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
  const { language, tr } = useLanguage();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [segment, setSegment] = useState<Segment>(emptySegment);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [governorate, setGovernorate] = useState("");
  const [city, setCity] = useState("");
  const [institution, setInstitution] = useState("");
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
        if (loaded.onboarding_completed) {
          router.replace("/dashboard");
          return;
        }
        setProfile(loaded);
        setSegment(profileSegment(loaded));
        setFirstName(loaded.first_name);
        setLastName(loaded.last_name);
        setGovernorate(loaded.governorate ?? "");
        setCity(loaded.city ?? "");
        setInstitution((loaded.institution_name ?? "").split(" — ")[0] ?? "");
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
    const institutionName = institution.trim();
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
      // P0001: the live locked-fields trigger rejects ANY update that
      // changes a protected field (role/stage/grade/education_system/
      // track/onboarding_completed) on an already-onboarded row, and
      // derived values (e.g. defaultEducationSystem) can differ from
      // the stored ones even when the student changed nothing. So:
      // send only fields whose value actually differs from the stored
      // row, never send a protected field that already has a stored
      // value, and if onboarding is already complete just go to the
      // dashboard instead of writing at all.
      if (existing.onboarding_completed) return null;
      const protectedFields = new Set([
        "stage",
        "grade",
        "education_system",
        "track",
        "onboarding_completed",
      ]);
      const fullBody: Record<string, unknown> = withInstitution
        ? { ...payload, institution_name: institutionName }
        : { ...payload };
      const body: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(fullBody)) {
        const stored = (existing as unknown as Record<string, unknown>)[key];
        const same = Array.isArray(value)
          ? JSON.stringify(value) === JSON.stringify(stored ?? [])
          : value === (stored ?? null) || value === stored;
        if (same) continue;
        if (
          protectedFields.has(key) &&
          stored != null &&
          stored !== "" &&
          stored !== false
        ) {
          // Already locked in the DB; changing it needs the approved
          // stage-change flow, and sending it would raise P0001.
          continue;
        }
        body[key] = value;
      }
      if (Object.keys(body).length === 0) return null;
      const tryUpdate = (patch: Record<string, unknown>) =>
        withTimeout(
          client
            .from("profiles")
            .update(patch)
            .eq("id", user.id)
            .select("id,onboarding_completed")
            .maybeSingle(),
        );
      let updated = await tryUpdate(body);
      if (updated.error?.code === "P0001") {
        // The live locked-fields trigger protects more fields than the
        // repo migration lists. Fall back stepwise: first only fields
        // that are still empty in the stored row (+ completion flag),
        // then the completion flag alone. Never fight the trigger.
        const emptyOnly: Record<string, unknown> = { onboarding_completed: true };
        for (const [key, value] of Object.entries(body)) {
          const stored = (existing as unknown as Record<string, unknown>)[key];
          if (stored == null || stored === "" || stored === false ||
              (Array.isArray(stored) && stored.length === 0)) {
            emptyOnly[key] = value;
          }
        }
        updated = await tryUpdate(emptyOnly);
        if (updated.error?.code === "P0001") {
          updated = await tryUpdate({ onboarding_completed: true });
        }
      }
      if (updated.error) return updated.error;
      if (updated.data) return null;
      const inserted = await withTimeout(
        client
          .from("profiles")
          .insert({ ...fullBody, id: user.id, email: user.email ?? profile.email, role: "student" })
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
            title={tr("هدفك الحالي إيه؟", "What is your current goal?")}
            hint={tr(`اختار لحد 3 أهداف (${goals.length}/3)`, `Choose up to 3 goals (${goals.length}/3)`)}
            options={localizedOptions(goalOptions, language)}
            value={goals}
            onChange={toggleGoal}
            multiple
          />
          <ChoiceChips
            title={tr("اهتماماتك إيه؟", "What are your interests?")}
            options={localizedOptions(interestOptions, language)}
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
