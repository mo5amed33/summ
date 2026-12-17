"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { LogoutButton } from "@/components/logout-button";
import { SegmentPicker } from "@/components/segment-picker";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  ensureProfile,
  getCurrentUser,
  profileSegment,
  type Profile,
} from "@/lib/profile";
import { supabase } from "@/lib/supabase";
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
}: {
  title: string;
  options: Option[];
  value: string | string[];
  onChange: (value: string) => void;
  multiple?: boolean;
}) {
  return (
    <fieldset className="mt-8">
      <legend className="text-xl font-black">{title}</legend>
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
              className={`rounded-full border px-4 py-2 font-bold transition ${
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
  const [profile, setProfile] = useState<Profile | null>(null);
  const [segment, setSegment] = useState<Segment>(emptySegment);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [governorate, setGovernorate] = useState("");
  const [city, setCity] = useState("");
  const [birthYear, setBirthYear] = useState("");
  const [goal, setGoal] = useState("");
  const [interests, setInterests] = useState<string[]>([]);
  const [whatsappNumber, setWhatsappNumber] = useState("");
  const [whatsappOptIn, setWhatsappOptIn] = useState(false);
  const [notificationChannel, setNotificationChannel] = useState<
    Profile["notification_channel"]
  >("web");
  const [reminderDaysBefore, setReminderDaysBefore] = useState(1);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      const user = await getCurrentUser();
      if (!user) {
        router.replace("/login");
        return;
      }
      try {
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
        setBirthYear(loaded.birth_year ? String(loaded.birth_year) : "");
        setGoal(loaded.goal ?? "");
        setInterests(loaded.interests ?? []);
        setWhatsappNumber(loaded.whatsapp_number ?? "");
        setWhatsappOptIn(loaded.whatsapp_opt_in);
        setNotificationChannel(loaded.notification_channel);
        setReminderDaysBefore(loaded.reminder_days_before);
      } catch {
        if (active) setMessage("تعذر تحميل ملفك. حدّث الصفحة وحاول تاني.");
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
      Boolean(birthYear),
      Boolean(goal),
      interests.length > 0,
    ];
    return Math.round((checks.filter(Boolean).length / checks.length) * 100);
  }, [birthYear, city, firstName, goal, governorate, interests.length, lastName, segment]);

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
    if (!isSegmentComplete(segment) || !segment.stage) {
      setMessage("اختار المرحلة والصف ونظام التعليم والمسار أو الكلية الأول.");
      return;
    }
    if (!governorate) {
      setMessage("اختار محافظتك.");
      return;
    }
    const parsedBirthYear = Number(birthYear);
    const currentYear = new Date().getFullYear();
    if (
      !Number.isInteger(parsedBirthYear) ||
      parsedBirthYear < 1990 ||
      parsedBirthYear > currentYear
    ) {
      setMessage("اكتب سنة ميلاد صحيحة.");
      return;
    }
    if (!goal) {
      setMessage("اختار هدفك الحالي.");
      return;
    }
    if (interests.length === 0) {
      setMessage("اختار اهتمامًا واحدًا على الأقل.");
      return;
    }
    const cleanWhatsapp = whatsappNumber.replace(/[\s()-]/g, "");
    if ((whatsappOptIn || notificationChannel === "whatsapp") && !/^\+?\d{10,15}$/.test(cleanWhatsapp)) {
      setMessage("اكتب رقم واتساب صحيح بصيغة دولية، مثل +2010xxxxxxxx.");
      return;
    }

    setSaving(true);
    const { error } = await supabase
      .from("profiles")
      .upsert(
        {
          id: profile.id,
          email: profile.email,
          first_name: firstName.trim(),
          last_name: lastName.trim(),
          role: "student",
          stage: segment.stage,
          grade: segment.grade,
          education_system: segment.educationSystem,
          track: segment.track || null,
          governorate,
          city: city.trim(),
          birth_year: parsedBirthYear,
          goal,
          interests,
          whatsapp_number: cleanWhatsapp || null,
          whatsapp_opt_in: whatsappOptIn,
          notification_channel: notificationChannel,
          reminder_days_before: reminderDaysBefore,
          onboarding_completed: true,
        },
        { onConflict: "id" },
      )
      .select("id")
      .single();
    setSaving(false);

    if (error) {
      setMessage("تعذر حفظ بياناتك. راجع الاختيارات وحاول تاني.");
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
    <section className="mx-auto max-w-4xl py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/" className="font-bold text-violet-800">
          رجوع للرئيسية
        </Link>
        <LogoutButton />
      </div>

      <Card className="mt-5">
        <p className="font-bold text-violet-700">إكمال الملف</p>
        <h1 className="mt-2 text-4xl font-black">خلّينا نعرف الفرص المناسبة ليك</h1>
        <p className="mt-3 leading-8 text-slate-600">
          اختيارات المرحلة والصف ونظام التعليم والمسار هتتقفل بعد الحفظ، وتغييرها بعد كده
          بيكون بطلب تغيير مرحلة وموافقة الإدارة. اهتماماتك تقدر تغيّرها في أي وقت.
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
              الاسم الأول
              <input
                className="mt-2 w-full rounded-xl border border-slate-300 p-3"
                value={firstName}
                onChange={(event) => setFirstName(event.target.value)}
                autoComplete="given-name"
                required
              />
            </label>
            <label className="block font-bold">
              اسم العائلة
              <input
                className="mt-2 w-full rounded-xl border border-slate-300 p-3"
                value={lastName}
                onChange={(event) => setLastName(event.target.value)}
                autoComplete="family-name"
                required
              />
            </label>
            <label className="block font-bold">
              المدينة أو المركز
              <input
                className="mt-2 w-full rounded-xl border border-slate-300 p-3"
                value={city}
                onChange={(event) => setCity(event.target.value)}
                autoComplete="address-level2"
                required
              />
            </label>
            <label className="block font-bold">
              سنة الميلاد
              <input
                className="mt-2 w-full rounded-xl border border-slate-300 p-3"
                type="number"
                inputMode="numeric"
                min="1990"
                max={new Date().getFullYear()}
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
            options={goalOptions}
            value={goal}
            onChange={setGoal}
          />
          <ChoiceChips
            title="اهتماماتك إيه؟"
            options={interestOptions}
            value={interests}
            onChange={toggleInterest}
            multiple
          />

          <h2 className="mt-10 text-2xl font-black">التنبيهات</h2>
          <ChoiceChips
            title="تحب التنبيه يوصلك إزاي؟"
            options={[
              { value: "web", label: "داخل الموقع" },
              { value: "email", label: "البريد الإلكتروني" },
              { value: "whatsapp", label: "واتساب" },
            ]}
            value={notificationChannel}
            onChange={(value) =>
              setNotificationChannel(value as Profile["notification_channel"])
            }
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

          <label className="mt-8 block font-bold">
            رقم واتساب (اختياري إلا لو اخترت تنبيهات واتساب)
            <input
              className="mt-2 w-full rounded-xl border border-slate-300 p-3"
              type="tel"
              value={whatsappNumber}
              onChange={(event) => setWhatsappNumber(event.target.value)}
              autoComplete="tel"
              dir="ltr"
              placeholder="+2010xxxxxxxx"
            />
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
