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
  localEgyptianWhatsappNumber,
  normalizeEgyptianWhatsappNumber,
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
  governorateOptions,
  interestOptions,
  isSegmentComplete,
  segmentLabels,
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
  const [birthYear, setBirthYear] = useState("");
  const [goals, setGoals] = useState<string[]>([]);
  const [interests, setInterests] = useState<string[]>([]);
  const [whatsappNumber, setWhatsappNumber] = useState("");
  const [whatsappOptIn, setWhatsappOptIn] = useState(false);
  // In-site notifications are always on; this is the one extra channel.
  const [notificationChannel, setNotificationChannel] = useState<
    Exclude<Profile["notification_channel"], "web">
  >("email");
  const [reminderDaysBefore, setReminderDaysBefore] = useState(1);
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
        setInstitution(loaded.institution_name ?? "");
        setBirthYear(loaded.birth_year ? String(loaded.birth_year) : "");
        setGoals(parseProfileGoals(loaded.goal));
        setInterests(loaded.interests ?? []);
        setWhatsappNumber(localEgyptianWhatsappNumber(loaded.whatsapp_number));
        setWhatsappOptIn(loaded.whatsapp_opt_in);
        setNotificationChannel(
          loaded.notification_channel === "whatsapp" ? "whatsapp" : "email",
        );
        setReminderDaysBefore(loaded.reminder_days_before);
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
      Boolean(segment.educationSystem),
      isSegmentComplete(segment),
      Boolean(firstName.trim() && lastName.trim()),
      Boolean(governorate && city.trim()),
      institution.trim().length >= 3,
      Boolean(birthYear),
      goals.length > 0,
      interests.length > 0,
    ];
    return Math.round((checks.filter(Boolean).length / checks.length) * 100);
  }, [birthYear, city, firstName, goals.length, governorate, institution, interests.length, lastName, segment]);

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
          "بيانات الدراسة إلزامية: اختار المرحلة والصف أو السنة ونظام التعليم أو نوع الجامعة والمسار أو الكلية المناسبة لمرحلتك.",
          "Study details are required: choose your stage, grade or year, education system or university type, and the track or faculty for your stage.",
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
    if (!governorate) {
      setMessage(tr("اختار محافظتك.", "Choose your governorate."));
      return;
    }
    const parsedBirthYear = Number(birthYear);
    const currentYear = cairoYear();
    if (
      !Number.isInteger(parsedBirthYear) ||
      parsedBirthYear < 1950 ||
      parsedBirthYear > currentYear
    ) {
      setMessage(tr("اكتب سنة ميلاد صحيحة.", "Enter a valid birth year."));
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
    const wantsWhatsapp = notificationChannel === "whatsapp";
    const normalizedWhatsapp = normalizeEgyptianWhatsappNumber(whatsappNumber);
    if (wantsWhatsapp && !normalizedWhatsapp) {
      setMessage(tr("اكتب رقم واتساب مصري صحيح من غير كود الدولة، مثل 10xxxxxxxx.", "Enter a valid Egyptian WhatsApp number without the country code, e.g. 10xxxxxxxx."));
      return;
    }
    if (wantsWhatsapp && !whatsappOptIn) {
      setMessage(tr("وافق على استلام تنبيهات واتساب، أو اختار البريد الإلكتروني.", "Consent to WhatsApp alerts, or choose email instead."));
      return;
    }

    setSaving(true);
    const payload = {
          id: profile.id,
          email: profile.email,
          first_name: firstName.trim(),
          last_name: lastName.trim(),
          // Preserve an existing role: an admin finishing onboarding
          // must not be demoted to student by this upsert.
          role: profile.role ?? "student",
          stage: segment.stage,
          grade: segment.grade,
          education_system: segment.educationSystem,
          track: segment.track || null,
          governorate,
          city: city.trim(),
          birth_year: parsedBirthYear,
          goal: serializeProfileGoals(goals),
          interests,
          whatsapp_number: wantsWhatsapp ? normalizedWhatsapp : null,
          whatsapp_opt_in: wantsWhatsapp && whatsappOptIn,
          notification_channel: notificationChannel,
          reminder_days_before: reminderDaysBefore,
          onboarding_completed: true,
    };
    let error: { message?: string } | null = null;
    try {
      ({ error } = await withTimeout(
        supabase
          .from("profiles")
          .upsert({ ...payload, institution_name: institution.trim() }, { onConflict: "id" })
          .select("id")
          .single(),
      ));
    } catch {
      error = { message: "timeout" };
    }
    if (error && /institution_name/.test(error.message ?? "")) {
      // Column arrives via SUMM-profile-personal.sql; until it runs, do
      // not block signup — Settings prompts for the name afterwards.
      try {
        ({ error } = await withTimeout(
          supabase
            .from("profiles")
            .upsert(payload, { onConflict: "id" })
            .select("id")
            .single(),
        ));
      } catch {
        error = { message: "timeout" };
      }
    }
    setSaving(false);

    if (error) {
      setMessage(tr("تعذر حفظ بياناتك. راجع الاختيارات وحاول تاني.", "Couldn't save your details. Review your choices and try again."));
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
            "بيانات الدراسة أو الجامعة إلزامية ومش اختيارية: المرحلة والصف أو السنة ونظام التعليم أو نوع الجامعة والمسار أو الكلية. هتتقفل بعد الحفظ، وتغييرها بعد كده بيكون بطلب تغيير مرحلة وموافقة الإدارة. اهتماماتك تقدر تغيّرها في أي وقت.",
            "Study or university details are required, not optional: stage, grade or year, education system or university type, and track or faculty. They lock after saving; changing them later needs a reviewed stage-change request. Interests can be changed anytime.",
          )}
        </p>
        <div className="mt-6 h-3 overflow-hidden rounded-full bg-slate-100" aria-label={`اكتمل ${progress}%`}>
          <div className="h-full bg-violet-700 transition-all" style={{ width: `${progress}%` }} />
        </div>
        <p className="mt-2 text-sm font-bold text-slate-500">اكتمل {progress}%</p>

        <form onSubmit={submit}>
          <SegmentPicker value={segment} onChange={setSegment} />

          {isSegmentComplete(segment) && (
            <div className="mt-8 rounded-2xl bg-violet-50 p-5">
              <h2 className="font-black">ملخص مساحتك</h2>
              <p className="mt-2 font-bold text-violet-900">
                {segmentLabels(segment).join(" • ")}
              </p>
            </div>
          )}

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
              المدينة أو المركز <span aria-hidden="true" className="text-violet-700">*</span>
              <input
                className="mt-2 w-full rounded-xl border border-slate-300 p-3"
                value={city}
                onChange={(event) => setCity(event.target.value)}
                autoComplete="address-level2"
                required
              />
            </label>
            <label className="block font-bold sm:col-span-2">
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
              سنة الميلاد <span aria-hidden="true" className="text-violet-700">*</span>
              <input
                className="mt-2 w-full rounded-xl border border-slate-300 p-3"
                type="number"
                inputMode="numeric"
                min="1950"
                max={cairoYear()}
                value={birthYear}
                onChange={(event) => setBirthYear(event.target.value)}
                required
              />
            </label>
          </div>

          <ChoiceChips
            title="محافظتك إيه؟"
            options={governorateOptions}
            value={governorate}
            onChange={setGovernorate}
          />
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

          <h2 className="mt-10 text-2xl font-black">التنبيهات</h2>
          <div className="mt-4 rounded-2xl border border-violet-200 bg-violet-50 p-4">
            <p className="font-black text-violet-950">
              {tr("داخل الموقع: مفعّل دائمًا", "In-site: always on")}
            </p>
            <p className="mt-1 text-sm leading-6 text-violet-900">
              {tr("اختار وسيلة إضافية واحدة توصلك عليها التنبيهات كمان.", "Choose one extra channel for alerts as well.")}
            </p>
          </div>
          <ChoiceChips
            title="الوسيلة الإضافية"
            options={[
              { value: "email", label: "البريد الإلكتروني" },
              { value: "whatsapp", label: "واتساب" },
            ]}
            value={notificationChannel}
            onChange={(value) => {
              const channel = value as Exclude<Profile["notification_channel"], "web">;
              setNotificationChannel(channel);
              if (channel !== "whatsapp") setWhatsappOptIn(false);
            }}
          />
          <ChoiceChips
            title="ننبهك قبل الموعد النهائي بكام يوم؟"
            options={[
              { value: "0", label: "نفس اليوم" },
              { value: "1", label: "قبلها بيوم" },
              { value: "3", label: "قبلها بـ3 أيام" },
              { value: "7", label: "قبلها بأسبوع" },
            ]}
            value={String(reminderDaysBefore)}
            onChange={(value) => setReminderDaysBefore(Number(value))}
          />

          {notificationChannel === "whatsapp" && (
            <>
              <label className="mt-8 block font-bold">
                رقم واتساب
                <span className="mt-2 flex overflow-hidden rounded-xl border border-slate-300 bg-white focus-within:border-violet-600" dir="ltr">
                  <span className="flex items-center border-r border-slate-200 bg-slate-50 px-3 font-black text-slate-700">+20</span>
                  <input
                    className="min-w-0 flex-1 p-3 text-base outline-none"
                    type="tel"
                    inputMode="tel"
                    value={whatsappNumber}
                    onChange={(event) => setWhatsappNumber(localEgyptianWhatsappNumber(event.target.value).slice(0, 10))}
                    autoComplete="tel-national"
                    placeholder="10xxxxxxxx"
                  />
                </span>
              </label>
              <label className="mt-5 flex items-start gap-3 font-bold">
                <input
                  type="checkbox"
                  className="mt-1 h-5 w-5 accent-violet-700"
                  checked={whatsappOptIn}
                  onChange={(event) => setWhatsappOptIn(event.target.checked)}
                />
                <span>أوافق على استلام تنبيهات الفرص والمواعيد النهائية عبر واتساب.</span>
              </label>
            </>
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
