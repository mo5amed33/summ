"use client";

import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { useLanguage } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { friendlyWorkspaceError } from "@/lib/student-workspace";

/**
 * «نشرة أسبوعية»: stores the student's opt-in preference only.
 * No email is sent from here — sending starts once custom SMTP is
 * configured and enabled; the copy says so honestly.
 */
export function NewsletterPreference({ userId }: { userId: string }) {
  const { tr } = useLanguage();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      if (!supabase) {
        if (active) setUnavailable(true);
        return;
      }
      const { data, error } = await supabase
        .from("study_reminder_preferences")
        .select("newsletter_enabled")
        .eq("user_id", userId)
        .maybeSingle();
      if (!active) return;
      if (error) {
        // Column arrives with the engagement SQL; stay honest until then.
        setUnavailable(true);
      } else {
        setEnabled(Boolean(data?.newsletter_enabled));
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [userId]);

  async function toggle(next: boolean) {
    if (!supabase || saving) return;
    setSaving(true);
    setMessage("");
    const { error } = await supabase.from("study_reminder_preferences").upsert(
      {
        user_id: userId,
        newsletter_enabled: next,
        newsletter_opted_in_at: next ? new Date().toISOString() : null,
      },
      { onConflict: "user_id" },
    );
    setSaving(false);
    if (error) {
      setMessage(
        friendlyWorkspaceError(
          error,
          tr("تعذر حفظ اختيار النشرة. حاول تاني.", "Couldn't save your newsletter choice. Try again."),
        ),
      );
      return;
    }
    setEnabled(next);
    setMessage(
      next
        ? tr("تمام، اختيارك اتسجل. النشرة لسه معاينة والإرسال ما بدأش، فمفيش بريد هيوصلك دلوقتي.", "Saved. The newsletter is still a preview and sending has not started, so no email will arrive yet.")
        : tr("تمام، ألغينا تسجيلك في النشرة.", "Your newsletter opt-in has been removed."),
    );
  }

  return (
    <Card className="mt-3 p-4 sm:p-5">
      <h2 className="text-[15px] font-extrabold">
        {tr("نشرة SUMM الأسبوعية (معاينة — الإرسال لسه ما بدأش)", "SUMM weekly newsletter (preview — sending not started yet)")}
      </h2>
      <p className="mt-1 text-[15px] leading-6 text-slate-600">
        {tr(
          "ملخص أسبوعي بأحدث الفرص المناسبة لمرحلتك وصفك بالظبط، هيوصل على بريدك الإلكتروني أول ما إرسال النشرة يبدأ.",
          "A weekly digest of the latest opportunities matched exactly to your stage and grade, to be sent to your email once newsletter sending starts.",
        )}
      </p>
      <p className="mt-2 rounded-2xl bg-amber-50 p-3 text-sm leading-6 text-amber-900">
        {tr(
          "دي معاينة بس: الإرسال لسه ما بدأش ومفيش نشرة بتتبعت دلوقتي. اختيارك بيتسجل من دلوقتي عشان توصلك أول نشرة أول ما الإرسال يتفعّل فعلًا.",
          "This is a preview only: sending has not started and no newsletter is being sent yet. Your choice is saved now so you receive the first issue once sending is actually enabled.",
        )}
      </p>
      {unavailable ? (
        <p className="mt-3 rounded-2xl bg-slate-50 p-4 leading-7 text-slate-600">
          {tr(
            "الميزة جاهزة في التطبيق، لكن تفعيلها في قاعدة البيانات لسه ما تمش. جرّب بعد تشغيل تحديث قاعدة البيانات.",
            "This feature is ready in the app, but its database activation has not run yet. Try again after the database update.",
          )}
        </p>
      ) : enabled === null ? (
        <p className="mt-3 text-[15px] font-bold text-slate-500">
          {tr("جاري التحميل...", "Loading...")}
        </p>
      ) : (
        <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label={tr("اشتراك النشرة", "Newsletter subscription")}>
          <button
            type="button"
            aria-pressed={enabled}
            disabled={saving}
            onClick={() => toggle(true)}
            className={`min-h-11 rounded-full border px-5 py-2.5 font-bold transition disabled:opacity-60 ${
              enabled
                ? "border-violet-700 bg-violet-700 text-white"
                : "border-slate-200 bg-white text-slate-800 hover:border-violet-400"
            }`}
          >
            {tr("سجّلني لأول نشرة", "Sign me up for the first issue")}
          </button>
          <button
            type="button"
            aria-pressed={!enabled}
            disabled={saving}
            onClick={() => toggle(false)}
            className={`min-h-11 rounded-full border px-5 py-2.5 font-bold transition disabled:opacity-60 ${
              !enabled
                ? "border-violet-700 bg-violet-700 text-white"
                : "border-slate-200 bg-white text-slate-800 hover:border-violet-400"
            }`}
          >
            {tr("مش عايز النشرة", "No newsletter")}
          </button>
        </div>
      )}
      {message && (
        <p role="status" className="mt-3 rounded-xl bg-teal-50 p-3 text-sm font-bold leading-6 text-teal-900">
          {message}
        </p>
      )}
    </Card>
  );
}
