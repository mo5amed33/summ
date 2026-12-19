"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { emailDomainSuggestion, friendlyAuthError, normalizeAuthEmail } from "@/lib/profile";
import { supabase } from "@/lib/supabase";

const neutralMessage =
  "لو في حساب مرتبط بالبريد ده، هتوصلك رسالة فيها رابط لتعيين كلمة مرور جديدة. شوف الـInbox وSpam/Junk كمان.";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const emailSuggestion = emailDomainSuggestion(email);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (loading) return;
    setMessage("");
    if (!supabase) {
      setMessage("خدمة الحسابات غير مضبوطة بعد. حاول تاني بعد شوية.");
      return;
    }

    setLoading(true);
    const { error } = await supabase.auth.resetPasswordForEmail(normalizeAuthEmail(email), {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    setLoading(false);

    if (
      error &&
      (error.code === "over_email_send_rate_limit" ||
        error.message.toLowerCase().includes("rate limit") ||
        error.message.toLowerCase().includes("for security purposes"))
    ) {
      setMessage(friendlyAuthError(error.message, error.code));
      return;
    }

    // Keep the response neutral so this page does not disclose whether an
    // account exists for the submitted address.
    setMessage(neutralMessage);
  }

  return (
    <section className="mx-auto max-w-md py-10">
      <Link href="/" className="inline-flex min-h-11 items-center font-bold text-violet-800">
        رجوع للرئيسية
      </Link>
      <Card className="mt-5">
        <h1 className="summ-page-title">نسيت كلمة المرور؟</h1>
        <p className="mt-3 leading-7 text-slate-600">
          اكتب البريد اللي سجلت بيه، وهنبعتلك رابط آمن لتعيين كلمة مرور جديدة.
        </p>
        <form onSubmit={submit}>
          <label className="mt-6 block font-bold">
            البريد الإلكتروني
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
              تقصد {emailSuggestion}؟ راجع البريد قبل الإرسال.
            </p>
          )}
          <Button className="mt-6 w-full" type="submit" disabled={loading}>
            {loading ? "جاري إرسال الرابط..." : "إرسال رابط الاستعادة"}
          </Button>
        </form>
        {message && (
          <p className="mt-4 rounded-xl bg-amber-50 p-3 leading-7 text-amber-900">
            {message}
          </p>
        )}
        <p className="mt-6 text-slate-600">
          افتكرت كلمة المرور؟{" "}
          <Link href="/login" className="inline-flex min-h-11 items-center font-bold text-violet-800">
            تسجيل الدخول
          </Link>
        </p>
      </Card>
      <Link href="/" className="mt-2 inline-flex min-h-11 items-center font-bold text-violet-800">
        رجوع للرئيسية
      </Link>
    </section>
  );
}
