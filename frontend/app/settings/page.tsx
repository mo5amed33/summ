"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import {
  ChoiceCards,
  MessageBanner,
  StateCard,
  inputClass,
  labelClass,
  useWorkspaceProfile,
} from "@/components/workspace-ui";
import {
  friendlyWorkspaceError,
  preferenceColumns,
  type StudyReminderPreferences,
} from "@/lib/student-workspace";
import { CollapsibleSection } from "@/components/collapsible-section";
import { ProfileSegmentSummary } from "@/components/profile-segment-summary";
import { PersonalDetails } from "@/components/personal-details";
import { AchievementBadges } from "@/components/achievement-badges";
import { NewsletterPreference } from "@/components/newsletter-preference";
import { PrivacyDataControls } from "@/components/privacy-data-controls";
import { supabase, withTimeout } from "@/lib/supabase";
import { useLanguage } from "@/lib/i18n";

type SettingsForm = {
  timezone: string;
  reminder_mode: StudyReminderPreferences["reminder_mode"];
  remind_hours_before: string;
  study_time: string;
  quiet_hours_start: string;
  quiet_hours_end: string;
  daily_digest_enabled: boolean;
  daily_digest_time: string;
};

const defaultForm: SettingsForm = {
  timezone: "Africa/Cairo",
  reminder_mode: "both",
  remind_hours_before: "24",
  study_time: "20:00",
  quiet_hours_start: "23:00",
  quiet_hours_end: "08:00",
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
  const [loadFailed, setLoadFailed] = useState(false);
  const loadedForRef = useRef<string | null>(null);
  const [remindersOpen, setRemindersOpen] = useState(false);
  const [personalOpen, setPersonalOpen] = useState(false);
  useEffect(() => {
    const section = new URLSearchParams(window.location.search).get("section");
    if (section === "reminders" || window.location.hash === "#reminders") {
      setRemindersOpen(true);
      requestAnimationFrame(() => document.getElementById("reminders")?.scrollIntoView({ behavior: "smooth" }));
    }
    if (section === "personal" || window.location.hash === "#personal") {
      setPersonalOpen(true);
      requestAnimationFrame(() => document.getElementById("personal")?.scrollIntoView({ behavior: "smooth" }));
    }
  }, []);
  // Old onboarded profiles may still miss the now-mandatory institution
  // name: open the personal section for them instead of hiding the fix
  // behind a collapsed row. (undefined = column not migrated yet.)
  const missingInstitution = Boolean(
    profile &&
      profile.institution_name !== undefined &&
      !profile.institution_name?.trim(),
  );
  useEffect(() => {
    if (missingInstitution) setPersonalOpen(true);
  }, [missingInstitution]);

  useEffect(() => {
    if (!profile || !supabase) return;
    // Reloading on every profile object change (e.g. after saving
    // personal details) would flash the loading card and reset the
    // reminder form the student may be editing.
    if (loadedForRef.current === profile.id) return;
    loadedForRef.current = profile.id;
    let active = true;
    async function load() {
      setLoading(true);
      const { data, error } = await withTimeout(
        supabase!
          .from("study_reminder_preferences")
          .select(preferenceColumns)
          .eq("user_id", profile!.id)
          .maybeSingle(),
      ).catch(() => ({ data: null, error: new Error("timeout") }));
      if (!active) return;
      if (error) {
        // Saving now would overwrite stored preferences with defaults.
        setLoadFailed(true);
        setMessage(friendlyWorkspaceError(error, "تعذر تحميل إعدادات التذكير."));
        setMessageTone("error");
      } else {
        setLoadFailed(false);
        const preferences = data as StudyReminderPreferences | null;
        setForm({
          timezone: preferences?.timezone ?? "Africa/Cairo",
          reminder_mode: preferences?.reminder_mode ?? "both",
          remind_hours_before: String(preferences?.remind_hours_before ?? 24),
          study_time: timeValue(preferences?.study_time ?? null, "20:00"),
          quiet_hours_start: timeValue(preferences?.quiet_hours_start ?? null, "23:00"),
          quiet_hours_end: timeValue(preferences?.quiet_hours_end ?? null, "08:00"),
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
    if (loadFailed) {
      setMessage(tr("إعداداتك الحالية ما اتحملتش، فالحفظ مقفول عشان ما نمسحش تفضيلاتك. حدّث الصفحة وحاول تاني.", "Your current settings did not load, so saving is blocked to avoid overwriting them. Refresh and try again."));
      setMessageTone("error");
      return;
    }
    if (form.daily_digest_enabled && !form.daily_digest_time) {
      setMessage(tr("اختار وقت الملخص اليومي أو اقفله.", "Choose a daily summary time or turn it off."));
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
    // Save order: reminder preferences first, profile row second. An old
    // onboarded profile still missing the mandatory institution name can
    // have its profiles UPDATE rejected by that constraint; the student's
    // reminder choices must not be lost because of it.
    const preferencesResult = await withTimeout(
      supabase.from("study_reminder_preferences").upsert(
      {
        user_id: profile.id,
        timezone: form.timezone,
        reminder_mode: form.reminder_mode,
        remind_hours_before: hours,
        study_time: form.reminder_mode === "hours_before" ? null : form.study_time,
        quiet_hours_start: form.quiet_hours_start || null,
        quiet_hours_end: form.quiet_hours_end || null,
        whatsapp_enabled: false,
        daily_digest_enabled: form.daily_digest_enabled,
        daily_digest_time: form.daily_digest_enabled ? form.daily_digest_time : null,
      },
        { onConflict: "user_id" },
      ),
    ).catch(() => ({ error: new Error("timeout") }));
    if (preferencesResult.error) {
      setSaving(false);
      setMessage(friendlyWorkspaceError(preferencesResult.error, "تعذر حفظ إعدادات التذكير."));
      setMessageTone("error");
      return;
    }

    const profileResult = await withTimeout(
      supabase
        .from("profiles")
        .update({
          whatsapp_opt_in: false,
          notification_channel: "email",
          reminder_days_before: Math.min(30, Math.ceil(hours / 24)),
        })
        .eq("id", profile.id),
    ).catch(() => ({ error: new Error("timeout") }));
    setSaving(false);
    if (profileResult.error) {
      setMessage(
        missingInstitution
          ? tr(
              "اتحفظت تفضيلات التذكير، لكن وسيلة التنبيه لسه ما اتحفظتش: كمّل اسم الجامعة/المدرسة الإلزامي في قسم «البيانات الأكاديمية والشخصية» فوق الأول، وبعدين احفظ تاني.",
              "Reminder preferences saved, but the alert channel was not: add the required university/school name in the academic and personal details section above first, then save again.",
            )
          : friendlyWorkspaceError(profileResult.error, "اتحفظت تفضيلات التذكير، لكن تعذر حفظ وسيلة التنبيه."),
      );
      setMessageTone("error");
      if (missingInstitution) {
        setPersonalOpen(true);
        requestAnimationFrame(() => document.getElementById("personal")?.scrollIntoView({ behavior: "smooth" }));
      }
      return;
    }

    setProfile({
      ...profile,
      whatsapp_opt_in: false,
      notification_channel: "email",
    });
    setMessage(
      tr(
        "اتحفظت تفضيلاتك. ملحوظة: إرسال التذكيرات (البريد/الملخص اليومي) لسه ما اتفعّلش، فمفيش رسائل هتوصلك دلوقتي؛ تابع مواعيدك من «مواعيدي» و«فرصي» لحد ما الإرسال يبدأ.",
        "Preferences saved. Note: reminder sending (email/daily summary) is not active yet, so no messages will arrive for now; follow your deadlines in Deadlines and My Opportunities until sending starts.",
      ),
    );
    setMessageTone("success");
  }

  if (loadingProfile || loading) {
    return <StateCard title={tr("جاري تحميل الإعدادات...", "Loading settings...")} description={tr("بنراجع تفضيلات التذكير بتاعتك.", "Checking your reminder preferences.")} />;
  }
  if (profileError) return <StateCard title={tr("تعذر فتح الإعدادات", "Could not open Settings")} description={profileError} />;

  return (
    <section className="mx-auto max-w-3xl py-4 sm:py-6">
      <h1 className="mb-2 text-[22px] font-extrabold">{tr("الإعدادات", "Settings")}</h1>
      <MessageBanner message={message} tone={messageTone} />

      {missingInstitution && (
        <div role="alert" className="mt-2 flex flex-wrap items-center gap-2 rounded-2xl border border-amber-300 bg-amber-50 p-3 text-amber-950">
          <p className="min-w-0 flex-1 text-[14px] font-bold leading-6">
            {tr(
              profile?.stage === "university"
                ? "ملفك لسه ناقصه اسم الجامعة، وهو إلزامي دلوقتي. اكتبه في القسم اللي تحت واحفظ البيانات."
                : "ملفك لسه ناقصه اسم المدرسة، وهو إلزامي دلوقتي. اكتبه في القسم اللي تحت واحفظ البيانات.",
              profile?.stage === "university"
                ? "Your profile is missing your university name, which is now required. Add it in the section below and save."
                : "Your profile is missing your school name, which is now required. Add it in the section below and save.",
            )}
          </p>
          <button
            type="button"
            onClick={() => {
              setPersonalOpen(true);
              requestAnimationFrame(() => document.getElementById("personal")?.scrollIntoView({ behavior: "smooth" }));
            }}
            className="inline-flex min-h-11 shrink-0 items-center rounded-full bg-amber-600 px-4 py-2 text-[14px] font-extrabold text-white"
          >
            {tr("كمّل بياناتك", "Complete your details")}
          </button>
        </div>
      )}

      <CollapsibleSection icon="user" tone="sky" id="personal" title={tr("البيانات الأكاديمية والشخصية", "Academic and personal details")} open={personalOpen} onOpenChange={setPersonalOpen}>
        <div className="grid min-w-0 gap-3">
          <ProfileSegmentSummary profile={profile} compact />
          {profile && <PersonalDetails profile={profile} onSaved={setProfile} />}
        </div>
      </CollapsibleSection>

      <CollapsibleSection icon="bell" tone="amber" id="reminders" title={tr("التذكيرات", "Reminders")} open={remindersOpen} onOpenChange={setRemindersOpen}>
        <form className="grid min-w-0 gap-3" onSubmit={submit}>
          <div className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2">
            <p className="text-sm font-black text-amber-950">{tr("التذكيرات لسه ما اتفعّلتش — دي تفضيلاتك بس", "Reminders are not active yet — these are just your preferences")}</p>
            <p className="text-[13px] leading-5 text-amber-900">{tr("اختار التوقيت اللي تحبه، وهنستخدمه أول ما إرسال التذكيرات بالبريد يبدأ. لحد وقتها مفيش رسائل هتوصلك، وتابع مواعيدك من «مواعيدي» و«فرصي».", "Choose your preferred timing; we will use it once email reminder sending starts. Until then no messages will arrive — follow your deadlines in Deadlines and My Opportunities.")}</p>
          </div>
          <p className="mt-1 border-t border-slate-100 pt-3 text-[13px] font-black text-slate-500">التوقيت</p>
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

          <div className="grid min-w-0 grid-cols-2 gap-2">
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

          <p className="mt-1 border-t border-slate-100 pt-3 text-[13px] font-black text-slate-500">الهدوء والملخص</p>
          <div className="grid min-w-0 grid-cols-2 gap-2">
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

          <label className="flex min-h-11 cursor-pointer items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[13px] font-bold leading-5">
            <input
              type="checkbox"
              className="mt-0.5 h-4 w-4 shrink-0 accent-violet-700"
              checked={form.daily_digest_enabled}
              onChange={(event) => setForm({ ...form, daily_digest_enabled: event.target.checked })}
            />
            عايز ملخص يومي بالمطلوب النهارده أول ما يتفعّل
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

          <Button type="submit" disabled={saving} className="min-h-11 w-full px-4 py-1.5 text-sm min-[430px]:w-auto">
            {saving ? tr("جاري الحفظ...", "Saving...") : tr("حفظ الإعدادات", "Save settings")}
          </Button>
        </form>
      </CollapsibleSection>

      {profile && (<CollapsibleSection icon="mail" tone="teal" title={tr("نشرة SUMM الأسبوعية (معاينة — الإرسال لسه ما بدأش)", "SUMM weekly newsletter (preview — sending not started yet)")}><NewsletterPreference userId={profile.id} /></CollapsibleSection>)}
      {profile && (<CollapsibleSection icon="award" tone="rose" title={tr("الشارات التحفيزية", "Motivational badges")}><AchievementBadges userId={profile.id} /></CollapsibleSection>)}
      {profile && (
        <CollapsibleSection icon="shield" tone="rose" title={tr("الخصوصية وبياناتي", "Privacy and my data")}>
          <PrivacyDataControls userId={profile.id} email={profile.email} />
        </CollapsibleSection>
      )}
    </section>
  );
}
