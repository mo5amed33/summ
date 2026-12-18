"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  ChoiceCards,
  MessageBanner,
  StateCard,
  WorkspaceHeader,
  inputClass,
  labelClass,
  useWorkspaceProfile,
} from "@/components/workspace-ui";
import {
  friendlyWorkspaceError,
  preferenceColumns,
  type StudyReminderPreferences,
} from "@/lib/student-workspace";
import { ProfileSegmentSummary } from "@/components/profile-segment-summary";
import { AchievementBadges } from "@/components/achievement-badges";
import { NewsletterPreference } from "@/components/newsletter-preference";
import {
  localEgyptianWhatsappNumber,
  normalizeEgyptianWhatsappNumber,
} from "@/lib/profile";
import { supabase } from "@/lib/supabase";
import { useLanguage } from "@/lib/i18n";

type SettingsForm = {
  extra_channel: "email" | "whatsapp";
  whatsapp_number: string;
  whatsapp_opt_in: boolean;
  timezone: string;
  reminder_mode: StudyReminderPreferences["reminder_mode"];
  remind_hours_before: string;
  study_time: string;
  quiet_hours_start: string;
  quiet_hours_end: string;
  whatsapp_enabled: boolean;
  daily_digest_enabled: boolean;
  daily_digest_time: string;
};

const defaultForm: SettingsForm = {
  extra_channel: "email",
  whatsapp_number: "",
  whatsapp_opt_in: false,
  timezone: "Africa/Cairo",
  reminder_mode: "both",
  remind_hours_before: "24",
  study_time: "20:00",
  quiet_hours_start: "23:00",
  quiet_hours_end: "08:00",
  whatsapp_enabled: false,
  daily_digest_enabled: false,
  daily_digest_time: "09:00",
};

function timeValue(value: string | null, fallback: string) {
  return value ? value.slice(0, 5) : fallback;
}

export default function SettingsPage() {
  const { profile, setProfile, loadingProfile, profileError } = useWorkspaceProfile();
  const { tr } = useLanguage();
  const [form, setForm] = useState<SettingsForm>(defaultForm);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [messageTone, setMessageTone] = useState<"info" | "error" | "success">("info");

  useEffect(() => {
    if (!profile || !supabase) return;
    let active = true;
    async function load() {
      setLoading(true);
      const { data, error } = await supabase!
        .from("study_reminder_preferences")
        .select(preferenceColumns)
        .eq("user_id", profile!.id)
        .maybeSingle();
      if (!active) return;
      if (error) {
        setMessage(friendlyWorkspaceError(error, "تعذر تحميل إعدادات التذكير."));
        setMessageTone("error");
      } else {
        const preferences = data as StudyReminderPreferences | null;
        setForm({
          extra_channel: profile!.notification_channel === "whatsapp" ? "whatsapp" : "email",
          whatsapp_number: localEgyptianWhatsappNumber(profile!.whatsapp_number),
          whatsapp_opt_in: profile!.whatsapp_opt_in,
          timezone: preferences?.timezone ?? "Africa/Cairo",
          reminder_mode: preferences?.reminder_mode ?? "both",
          remind_hours_before: String(preferences?.remind_hours_before ?? 24),
          study_time: timeValue(preferences?.study_time ?? null, "20:00"),
          quiet_hours_start: timeValue(preferences?.quiet_hours_start ?? null, "23:00"),
          quiet_hours_end: timeValue(preferences?.quiet_hours_end ?? null, "08:00"),
          whatsapp_enabled: preferences?.whatsapp_enabled ?? false,
          daily_digest_enabled: preferences?.daily_digest_enabled ?? false,
          daily_digest_time: timeValue(preferences?.daily_digest_time ?? null, "09:00"),
        });
      }
      setLoading(false);
    }
    void load();
    return () => {
      active = false;
    };
  }, [profile]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!profile || !supabase || saving) return;

    const normalizedNumber = normalizeEgyptianWhatsappNumber(form.whatsapp_number);
    const wantsWhatsApp = form.extra_channel === "whatsapp" || form.whatsapp_enabled;
    if (wantsWhatsApp && !normalizedNumber) {
      setMessage("اكتب رقم WhatsApp مصري صحيح من غير كود الدولة، مثال: 10xxxxxxxx");
      setMessageTone("error");
      return;
    }
    if (wantsWhatsApp && !form.whatsapp_opt_in) {
      setMessage("وافق على استلام رسائل WhatsApp، أو اختار البريد الإلكتروني كوسيلة إضافية.");
      setMessageTone("error");
      return;
    }
    const hours = Number(form.remind_hours_before);
    if (!Number.isInteger(hours) || hours < 0 || hours > 720) {
      setMessage("عدد ساعات التذكير لازم يكون بين 0 و720.");
      setMessageTone("error");
      return;
    }
    if (form.reminder_mode !== "hours_before" && !form.study_time) {
      setMessage("اختر وقت المذاكرة اللي تحب التذكير يوصلك فيه.");
      setMessageTone("error");
      return;
    }
    if (
      (form.quiet_hours_start && !form.quiet_hours_end) ||
      (!form.quiet_hours_start && form.quiet_hours_end) ||
      (form.quiet_hours_start && form.quiet_hours_start === form.quiet_hours_end)
    ) {
      setMessage("راجع بداية ونهاية ساعات الهدوء.");
      setMessageTone("error");
      return;
    }

    setSaving(true);
    setMessage("");
    const profileResult = await supabase
      .from("profiles")
      .update({
        whatsapp_number: wantsWhatsApp ? normalizedNumber : null,
        whatsapp_opt_in: wantsWhatsApp && form.whatsapp_opt_in,
        notification_channel: form.extra_channel,
        reminder_days_before: Math.min(30, Math.ceil(hours / 24)),
      })
      .eq("id", profile.id);
    if (profileResult.error) {
      setSaving(false);
      setMessage(friendlyWorkspaceError(profileResult.error, "تعذر حفظ رقم WhatsApp."));
      setMessageTone("error");
      return;
    }

    const preferencesResult = await supabase.from("study_reminder_preferences").upsert(
      {
        user_id: profile.id,
        timezone: form.timezone,
        reminder_mode: form.reminder_mode,
        remind_hours_before: hours,
        study_time: form.reminder_mode === "hours_before" ? null : form.study_time,
        quiet_hours_start: form.quiet_hours_start || null,
        quiet_hours_end: form.quiet_hours_end || null,
        whatsapp_enabled: wantsWhatsApp && form.whatsapp_opt_in,
        daily_digest_enabled: form.daily_digest_enabled,
        daily_digest_time: form.daily_digest_enabled ? form.daily_digest_time : null,
      },
      { onConflict: "user_id" },
    );
    setSaving(false);
    if (preferencesResult.error) {
      setMessage(friendlyWorkspaceError(preferencesResult.error, "تعذر حفظ إعدادات التذكير."));
      setMessageTone("error");
      return;
    }

    setProfile({
      ...profile,
      whatsapp_number: wantsWhatsApp ? normalizedNumber : null,
      whatsapp_opt_in: wantsWhatsApp && form.whatsapp_opt_in,
      notification_channel: form.extra_channel,
    });
    setMessage(
      wantsWhatsApp
        ? "تم حفظ إعداداتك. التنبيه داخل الموقع مفعّل دائمًا، وWhatsApp هي الوسيلة الإضافية."
        : "تم حفظ إعداداتك. التنبيه داخل الموقع مفعّل دائمًا، والبريد الإلكتروني هو الوسيلة الإضافية.",
    );
    setMessageTone("success");
  }

  if (loadingProfile || loading) {
    return <StateCard title={tr("جاري تحميل الإعدادات...", "Loading settings...")} description={tr("بنراجع تفضيلات التذكير بتاعتك.", "Checking your reminder preferences.")} />;
  }
  if (profileError) return <StateCard title={tr("تعذر فتح الإعدادات", "Could not open Settings")} description={profileError} />;

  return (
    <section className="mx-auto max-w-3xl py-4 sm:py-6">
      <WorkspaceHeader
        title={tr("الإعدادات", "Settings")}
        description={tr("ظبط وقت المذاكرة وتذكيرات الديدلاين على WhatsApp. مش هنبعت أي رسالة من غير موافقتك، وتقدر توقفها في أي وقت.", "Set your study time and WhatsApp deadline reminders. Nothing is sent without your consent, and you can stop it anytime.")}
      />
      <MessageBanner message={message} tone={messageTone} />

      <Card className="mt-4 p-4 sm:p-5">
        <h2 className="text-xl font-extrabold">
          {tr("بياناتك الأكاديمية", "Your academic details")}
        </h2>
        <p className="mb-3 mt-1 text-[15px] leading-6 text-slate-600">
          {tr(
            "دي البيانات اللي فرصك معزولة على أساسها بالضبط.",
            "These are the exact details your opportunities are isolated by.",
          )}
        </p>
        <ProfileSegmentSummary profile={profile} />
        <p className="mt-2 text-[14px] leading-6 text-slate-600">
          {tr(
            "اهتماماتك تقدر تغيّرها بحرية من «فرصي»؛ البيانات الأكاديمية بس هي المقفولة.",
            "Your interests can be changed freely from My opportunities; only the academic details are locked.",
          )}
        </p>
      </Card>

      <Card className="mt-3 p-4 sm:p-5">
        <h2 className="text-xl font-extrabold">تذكيرات الكورسات والمهام</h2>
        <form className="mt-4 grid min-w-0 gap-4" onSubmit={submit}>
          <div className="rounded-2xl border border-violet-200 bg-violet-50 p-4">
            <p className="font-black text-violet-950">{tr("داخل الموقع: مفعّل دائمًا", "In-site: always on")}</p>
            <p className="mt-1 text-sm leading-6 text-violet-900">{tr("اختار وسيلة إضافية واحدة للتنبيهات.", "Choose one extra alert channel.")}</p>
          </div>
          <ChoiceCards
            label={tr("الوسيلة الإضافية", "Extra channel")}
            value={form.extra_channel}
            onChange={(extra_channel) => setForm({
              ...form,
              extra_channel,
              whatsapp_enabled: extra_channel === "whatsapp" ? form.whatsapp_enabled : false,
              whatsapp_opt_in: extra_channel === "whatsapp" ? form.whatsapp_opt_in : false,
            })}
            options={[
              { value: "email", label: tr("البريد الإلكتروني", "Email") },
              { value: "whatsapp", label: "WhatsApp" },
            ]}
          />
          {form.extra_channel === "whatsapp" && (
          <label className={labelClass}>
            {tr("رقم WhatsApp", "WhatsApp number")}
            <span className="mt-2 flex overflow-hidden rounded-xl border border-slate-300 bg-white focus-within:border-violet-600" dir="ltr">
              <span className="flex items-center border-r border-slate-200 bg-slate-50 px-3 font-black text-slate-700">+20</span>
              <input
                className="min-w-0 flex-1 p-3 text-base outline-none"
                type="tel"
                inputMode="tel"
                autoComplete="tel-national"
                value={form.whatsapp_number}
                onChange={(event) => setForm({ ...form, whatsapp_number: localEgyptianWhatsappNumber(event.target.value).slice(0, 10) })}
                placeholder="10xxxxxxxx"
              />
            </span>
          </label>
          )}

          {form.extra_channel === "whatsapp" && (<>
          <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-[15px] font-bold leading-7">
            <input
              type="checkbox"
              className="mt-1 h-5 w-5 shrink-0 accent-violet-700"
              checked={form.whatsapp_enabled}
              onChange={(event) =>
                setForm({
                  ...form,
                  whatsapp_enabled: event.target.checked,
                  whatsapp_opt_in: event.target.checked ? form.whatsapp_opt_in : false,
                })
              }
            />
            تفعيل تذكيرات WhatsApp للمهام والديدلاين
          </label>
          <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-[15px] font-bold leading-7">
            <input
              type="checkbox"
              className="mt-1 h-5 w-5 shrink-0 accent-violet-700"
              checked={form.whatsapp_opt_in}
              disabled={form.extra_channel !== "whatsapp"}
              onChange={(event) => setForm({ ...form, whatsapp_opt_in: event.target.checked })}
            />
            أوافق على استلام رسائل تذكير مخصصة من SUMM على الرقم ده
          </label>
          </>)}

          <ChoiceCards
            label={tr("إمتى نفكرك؟", "When should we remind you?")}
            value={form.reminder_mode}
            onChange={(reminder_mode) => setForm({ ...form, reminder_mode })}
            options={[
              { value: "hours_before", label: "قبل الموعد", hint: "بعد عدد ساعات" },
              { value: "study_time", label: "وقت المذاكرة", hint: "في يوم الاستحقاق" },
              { value: "both", label: "الاتنين", hint: "تذكيرين" },
            ]}
          />

          <div className="grid min-w-0 gap-4 sm:grid-cols-2">
            <label className={labelClass}>
              {tr("التذكير قبل الموعد بكام ساعة؟", "Remind me how many hours before?")}
              <input
                className={inputClass}
                type="number"
                inputMode="numeric"
                min="0"
                max="720"
                value={form.remind_hours_before}
                onChange={(event) => setForm({ ...form, remind_hours_before: event.target.value })}
              />
            </label>
            <label className={labelClass}>
              {tr("وقت المذاكرة", "Study time")}
              <input
                className={inputClass}
                type="time"
                value={form.study_time}
                onChange={(event) => setForm({ ...form, study_time: event.target.value })}
              />
            </label>
          </div>

          <div className="grid min-w-0 gap-4 sm:grid-cols-2">
            <label className={labelClass}>
              {tr("بداية ساعات الهدوء", "Quiet hours start")}
              <input
                className={inputClass}
                type="time"
                value={form.quiet_hours_start}
                onChange={(event) => setForm({ ...form, quiet_hours_start: event.target.value })}
              />
            </label>
            <label className={labelClass}>
              {tr("نهاية ساعات الهدوء", "Quiet hours end")}
              <input
                className={inputClass}
                type="time"
                value={form.quiet_hours_end}
                onChange={(event) => setForm({ ...form, quiet_hours_end: event.target.value })}
              />
            </label>
          </div>

          <ChoiceCards
            label={tr("المنطقة الزمنية", "Time zone")}
            value={form.timezone}
            onChange={(timezone) => setForm({ ...form, timezone })}
            options={[
              { value: "Africa/Cairo", label: tr("القاهرة", "Cairo"), hint: "Africa/Cairo" },
              { value: "Asia/Riyadh", label: tr("الرياض", "Riyadh"), hint: "Asia/Riyadh" },
              { value: "Asia/Dubai", label: tr("دبي", "Dubai"), hint: "Asia/Dubai" },
              { value: "Europe/London", label: tr("لندن", "London"), hint: "Europe/London" },
              { value: "UTC", label: "UTC" },
            ]}
          />

          <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-[15px] font-bold leading-7">
            <input
              type="checkbox"
              className="mt-1 h-5 w-5 shrink-0 accent-violet-700"
              checked={form.daily_digest_enabled}
              onChange={(event) => setForm({ ...form, daily_digest_enabled: event.target.checked })}
            />
            ملخص يومي بالمطلوب النهارده
          </label>
          {form.daily_digest_enabled && (
            <label className={labelClass}>
              {tr("وقت الملخص اليومي", "Daily summary time")}
              <input
                className={inputClass}
                type="time"
                value={form.daily_digest_time}
                onChange={(event) => setForm({ ...form, daily_digest_time: event.target.value })}
              />
            </label>
          )}

          <Button type="submit" disabled={saving} className="w-full min-[430px]:w-auto">
            {saving ? tr("جاري الحفظ...", "Saving...") : tr("حفظ الإعدادات", "Save settings")}
          </Button>
        </form>
      </Card>

      {profile && <NewsletterPreference userId={profile.id} />}
      {profile && <AchievementBadges userId={profile.id} />}
    </section>
  );
}
