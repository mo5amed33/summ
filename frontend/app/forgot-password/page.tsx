"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { emailDomainSuggestion, friendlyAuthError, normalizeAuthEmail } from "@/lib/profile";
import { useLanguage } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";

const neutralMessage = {
  ar: "لو في حساب مرتبط بالبريد ده، هتوصلك رسالة فيها رابط لتعيين كلمة مرور جديدة. شوف الـInbox وSpam/Junk كمان.",
  en: "If an account exists for this email, you will receive a message with a link to set a new password. Check your Inbox and Spam/Junk too.",
};

export default function ForgotPasswordPage() {
  const { language, tr } = useLanguage();
  const [email, setEmail] = useState("");
  const emailSuggestion = emailDomainSuggestion(email);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (loading) return;
    setMessage("");
    if (!supabase) {
      setMessage(tr("خدمة الحسابات غير مضبوطة بعد. حاول تاني بعد شوية.", "Accounts service is not configured yet. Try again later."));
      return;
    }

    setLoading(true);
    let error;
    try {
      ({ error } = await supabase.auth.resetPasswordForEmail(normalizeAuthEmail(email), {
        redirectTo: `${window.location.origin}/reset-password`,
      }));
    } catch (caught) {
      setLoading(false);
      setMessage(friendlyAuthError(caught instanceof Error ? caught.message : "network", undefined, language));
      return;
    }
    setLoading(false);

    if (
      error &&
      (error.code === "over_email_send_rate_limit" ||
        error.message.toLowerCase().includes("rate limit") ||
        error.message.toLowerCase().includes("for security purposes"))
    ) {
      setMessage(friendlyAuthError(error.message, error.code, language));
      return;
    }

    // Keep the response neutral so this page does not disclose whether an
    // account exists for the submitted address.
    setMessage(neutralMessage[language]);
  }

  return (
    <section className="mx-auto max-w-md py-10">
      <Link href="/" className="inline-flex min-h-11 items-center font-bold text-violet-800">
        {tr("رجوع للرئيسية", "Back to home")}
      </Link>
      <Card className="mt-5">
        <h1 className="summ-page-title">{tr("نسيت كلمة المرور؟", "Forgot your password?")}</h1>
        <p className="mt-3 leading-7 text-slate-600">
          {tr("اكتب البريد اللي سجلت بيه، وهنبعتلك رابط آمن لتعيين كلمة مرور جديدة.", "Enter the email you registered with and we will send you a secure link to set a new password.")}
        </p>
        <form onSubmit={submit}>
          <label className="mt-6 block font-bold">
            {tr("البريد الإلكتروني", "Email")}
            <input
              className="mt-2 w-full rounded-xl border border-slate-300 p-3"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="email"
              dir="ltr"
              required
            />
          </label>
          {emailSuggestion && (
            <p className="mt-2 text-sm font-bold text-amber-800">
              {tr(`تقصد ${emailSuggestion}؟ راجع البريد قبل الإرسال.`, `Did you mean ${emailSuggestion}? Check the email before sending.`)}
            </p>
          )}
          <Button className="mt-6 w-full" type="submit" disabled={loading}>
            {loading ? tr("جاري إرسال الرابط...", "Sending the link...") : tr("إرسال رابط الاستعادة", "Send recovery link")}
          </Button>
        </form>
        {message && (
          <p className="mt-4 rounded-xl bg-amber-50 p-3 leading-7 text-amber-900">
            {message}
          </p>
        )}
        <p className="mt-6 text-slate-600">
          {tr("افتكرت كلمة المرور؟", "Remembered your password?")}{" "}
          <Link href="/login" className="inline-flex min-h-11 items-center font-bold text-violet-800">
            {tr("تسجيل الدخول", "Log in")}
          </Link>
        </p>
      </Card>
      <Link href="/" className="mt-2 inline-flex min-h-11 items-center font-bold text-violet-800">
        {tr("رجوع للرئيسية", "Back to home")}
      </Link>
    </section>
  );
}
