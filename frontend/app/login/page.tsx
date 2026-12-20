"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  destinationForProfile,
  ensureProfile,
  emailDomainSuggestion,
  friendlyAuthError,
  normalizeAuthEmail,
  getCurrentUser,
} from "@/lib/profile";
import { useLanguage } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";

export default function LoginPage() {
  const router = useRouter();
  const { language, tr } = useLanguage();
  const [email, setEmail] = useState("");
  const emailSuggestion = emailDomainSuggestion(email);
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [needsConfirmation, setNeedsConfirmation] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    getCurrentUser()
      .then(async (user) => {
        if (!active || !user) return;
        const profile = await ensureProfile(user);
        if (active) router.replace(destinationForProfile(profile));
      })
      .catch(() => {
        if (active) setMessage(tr("تعذر تجهيز ملفك. حدّث الصفحة وحاول تاني.", "We could not prepare your profile. Refresh the page and try again."));
      });
    return () => {
      active = false;
    };
  }, [router]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (loading) return;
    setMessage("");
    setNeedsConfirmation(false);
    if (!supabase) {
      setMessage(tr("خدمة الحسابات غير مضبوطة بعد. حاول تاني بعد شوية.", "Accounts service is not configured yet. Try again later."));
      return;
    }
    setLoading(true);
    let data;
    let error;
    try {
      ({ data, error } = await supabase.auth.signInWithPassword({
        email: normalizeAuthEmail(email),
        password,
      }));
    } catch (caught) {
      setLoading(false);
      setMessage(friendlyAuthError(caught instanceof Error ? caught.message : "network", undefined, language));
      return;
    }
    if (error || !data.user) {
      setLoading(false);
      // Unconfirmed accounts must not dead-end here: /confirm-email is
      // the resend + code-entry path and accepts the typed email.
      setNeedsConfirmation(
        error?.code === "email_not_confirmed" ||
          (error?.message ?? "").toLowerCase().includes("email not confirmed"),
      );
      setMessage(friendlyAuthError(error?.message ?? "login failed", error?.code, language));
      return;
    }
    try {
      const profile = await ensureProfile(data.user);
      router.replace(destinationForProfile(profile));
    } catch {
      setLoading(false);
      setMessage(tr("تم تسجيل الدخول، لكن تعذر تجهيز ملفك. حاول تاني.", "You are logged in, but we could not prepare your profile. Try again."));
    }
  }

  return (
    <section className="mx-auto max-w-md py-10">
      <Link href="/" className="inline-flex min-h-11 items-center font-bold text-violet-800">
        {tr("رجوع للرئيسية", "Back to home")}
      </Link>
      <Card className="mt-5">
        <h1 className="summ-page-title">{tr("تسجيل الدخول", "Log in")}</h1>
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
              {tr(`تقصد ${emailSuggestion}؟ راجع البريد قبل الدخول.`, `Did you mean ${emailSuggestion}? Check the email before logging in.`)}
            </p>
          )}
          <label className="mt-4 block font-bold">
            {tr("كلمة المرور", "Password")}
            <input
              className="mt-2 w-full rounded-xl border border-slate-300 p-3"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="current-password"
              dir="ltr"
              required
            />
          </label>
          <Button className="mt-6 w-full" type="submit" disabled={loading}>
            {loading ? tr("جاري تسجيل الدخول...", "Logging in...") : tr("دخول", "Log in")}
          </Button>
        </form>
        <p className="mt-4">
          <Link href="/forgot-password" className="inline-flex min-h-11 items-center font-bold text-violet-800">
            {tr("نسيت كلمة المرور؟", "Forgot your password?")}
          </Link>
        </p>
        {message && (
          <p role="alert" className="mt-4 rounded-xl bg-amber-50 p-3 leading-7 text-amber-900">{message}</p>
        )}
        {needsConfirmation && (
          <p className="mt-3">
            <Link
              href={`/confirm-email?email=${encodeURIComponent(normalizeAuthEmail(email))}`}
              className="inline-flex min-h-11 items-center rounded-full bg-violet-700 px-5 py-2 font-bold text-white"
            >
              {tr("تأكيد البريد أو طلب كود جديد", "Confirm email or request a new code")}
            </Link>
          </p>
        )}
        <p className="mt-6 text-slate-600">
          {tr("لسه معندكش حساب؟", "Don't have an account yet?")}{" "}
          <Link href="/signup" className="inline-flex min-h-11 items-center font-bold text-violet-800">
            {tr("إنشاء حساب", "Create account")}
          </Link>
        </p>
      </Card>
      <Link href="/" className="mt-2 inline-flex min-h-11 items-center font-bold text-violet-800">
        {tr("رجوع للرئيسية", "Back to home")}
      </Link>
    </section>
  );
}
