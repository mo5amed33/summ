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

export default function SignupPage() {
  const router = useRouter();
  const { language, tr } = useLanguage();
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const emailSuggestion = emailDomainSuggestion(email);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [message, setMessage] = useState("");
  const [needsConfirmation, setNeedsConfirmation] = useState(false);
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [confirmationCode, setConfirmationCode] = useState("");
  const [verifyingCode, setVerifyingCode] = useState(false);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setTimeout(
      () => setResendCooldown((value) => Math.max(0, value - 1)),
      1000,
    );
    return () => window.clearTimeout(timer);
  }, [resendCooldown]);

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
    if (loading || resending) return;
    setMessage("");
    if (!supabase) {
      setMessage(tr("خدمة الحسابات غير مضبوطة بعد. حاول تاني بعد شوية.", "Accounts service is not configured yet. Try again later."));
      return;
    }
    if (!firstName.trim() || !lastName.trim()) {
      setMessage(tr("اكتب الاسم الأول واسم العائلة.", "Enter your first and last name."));
      return;
    }
    if (password.length < 8) {
      setMessage(tr("كلمة المرور لازم تكون 8 أحرف على الأقل.", "Password must be at least 8 characters."));
      return;
    }
    if (password !== confirmPassword) {
      setMessage(tr("كلمتا المرور مش متطابقتين.", "The two passwords do not match."));
      return;
    }
    if (!acceptedTerms) {
      setMessage(tr("لازم توافق على شروط الاستخدام وسياسة الخصوصية عشان تكمل.", "You must agree to the Terms of Use and Privacy Policy to continue."));
      return;
    }

    setLoading(true);
    let data;
    let error;
    try {
      ({ data, error } = await supabase.auth.signUp({
      email: normalizeAuthEmail(email),
      password,
      options: {
        emailRedirectTo: `${window.location.origin}/auth/callback`,
        data: {
          first_name: firstName.trim(),
          last_name: lastName.trim(),
        },
      },
      }));
    } catch (caught) {
      setLoading(false);
      setMessage(friendlyAuthError(caught instanceof Error ? caught.message : "network", undefined, language));
      return;
    }
    setLoading(false);

    if (error) {
      // A cooldown usually means an earlier signup/resend already created
      // the unconfirmed user, so keep the resend path visible.
      if (
        error.code === "over_email_send_rate_limit" ||
        error.message.toLowerCase().includes("for security purposes")
      ) {
        setNeedsConfirmation(true);
        const seconds = Number(error.message.match(/after (\d+) seconds?/i)?.[1] ?? 60);
        setResendCooldown(Number.isFinite(seconds) ? seconds : 60);
      }
      setMessage(friendlyAuthError(error.message, error.code, language));
      return;
    }

    // Supabase may return an obfuscated user with no identities when the
    // email is already registered and email confirmation is enabled.
    if (data.user && data.user.identities?.length === 0) {
      // Existing account may simply be unconfirmed (login would then be
      // blocked), so keep code entry/resend available instead of a dead end.
      setNeedsConfirmation(true);
      setMessage(
        tr(
          "في حساب مسجل بالبريد ده. لو لسه ما أكدتش بريدك، اكتب كود التأكيد هنا أو اطلب كود جديد. لو أكدته قبل كده، سجّل الدخول أو استعيد كلمة المرور.",
          "An account already exists for this email. If you have not confirmed it yet, enter the confirmation code here or request a new one. If you already confirmed it, log in or recover your password.",
        ),
      );
      return;
    }

    if (data.session && data.user) {
      try {
        const profile = await ensureProfile(data.user);
        router.replace(destinationForProfile(profile));
      } catch {
        setMessage(tr("تم إنشاء الحساب، لكن تعذر تجهيز ملفك. سجّل الدخول وحاول تاني.", "Account created, but we could not prepare your profile. Log in and try again."));
      }
      return;
    }

    setNeedsConfirmation(true);
    setResendCooldown(60);
    setMessage(
      tr(
        "بعتنا كود التأكيد على بريدك. اكتبه هنا عشان تكمل.",
        "We sent a confirmation code to your email. Enter it here to continue.",
      ),
    );
  }

  async function resendConfirmation() {
    if (!supabase || !normalizeAuthEmail(email) || resending || loading || resendCooldown > 0) return;
    setResending(true);
    let error;
    try {
      ({ error } = await supabase.auth.resend({
      type: "signup",
      email: normalizeAuthEmail(email),
      options: {
        emailRedirectTo: `${window.location.origin}/auth/callback`,
      },
      }));
    } catch (caught) {
      setResending(false);
      setMessage(friendlyAuthError(caught instanceof Error ? caught.message : "network", undefined, language));
      return;
    }
    setResending(false);
    const seconds = error
      ? Number(error.message.match(/after (\d+) seconds?/i)?.[1] ?? 60)
      : 60;
    setResendCooldown(Number.isFinite(seconds) ? seconds : 60);
    setMessage(
      error
        ? friendlyAuthError(error.message, error.code, language)
        : tr("بعتنا كود تأكيد جديد.", "We sent a new confirmation code."),
    );
  }

  async function verifyConfirmationCode(event: React.FormEvent) {
    event.preventDefault();
    if (!supabase || verifyingCode) return;
    const token = confirmationCode.replace(/\D/g, "");
    if (token.length !== 6 && token.length !== 8) {
      setMessage(tr("اكتب كود التأكيد المكون من 8 أرقام زي ما وصلك في الإيميل.", "Enter the 8-digit confirmation code exactly as it arrived in your email."));
      return;
    }
    setVerifyingCode(true);
    setMessage("");
    let data;
    let error;
    try {
      ({ data, error } = await supabase.auth.verifyOtp({
        email: normalizeAuthEmail(email),
        token,
        type: "signup",
      }));
    } catch (caught) {
      setVerifyingCode(false);
      setMessage(friendlyAuthError(caught instanceof Error ? caught.message : "network", undefined, language));
      return;
    }
    setVerifyingCode(false);
    if (error) {
      setMessage(friendlyAuthError(error.message, error.code, language));
      return;
    }
    const user = data.user ?? (await getCurrentUser().catch(() => null));
    if (!user) {
      setMessage(tr("تم تأكيد البريد. سجّل الدخول عشان تكمل بياناتك.", "Email confirmed. Log in to complete your details."));
      router.replace("/login");
      return;
    }
    try {
      const profile = await ensureProfile(user);
      router.replace(destinationForProfile(profile));
    } catch {
      setMessage(tr("تم تأكيد البريد، لكن تعذر تجهيز ملفك. سجّل الدخول وحاول تاني.", "Email confirmed, but we could not prepare your profile. Log in and try again."));
    }
  }

  return (
    <section className="mx-auto max-w-md py-10">
      <Link href="/" className="inline-flex min-h-11 items-center font-bold text-violet-800">
        {tr("رجوع للرئيسية", "Back to home")}
      </Link>
      <Card className="mt-5">
        <h1 className="summ-page-title">{tr("إنشاء حساب", "Create account")}</h1>
        <p className="mt-3 text-slate-600">
          {tr("بعد إنشاء الحساب هنسألك عن مرحلتك وصفك عشان تشوف الفرص المناسبة ليك بس.", "After creating your account we will ask about your stage and grade so you only see opportunities that fit you.")}
        </p>
        <form onSubmit={submit}>
          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            <label className="block font-bold">
              {tr("الاسم الأول", "First name")}
              <input
                className="mt-2 w-full rounded-xl border border-slate-300 p-3"
                value={firstName}
                onChange={(event) => setFirstName(event.target.value)}
                autoComplete="given-name"
                required
              />
            </label>
            <label className="block font-bold">
              {tr("اسم العائلة", "Last name")}
              <input
                className="mt-2 w-full rounded-xl border border-slate-300 p-3"
                value={lastName}
                onChange={(event) => setLastName(event.target.value)}
                autoComplete="family-name"
                required
              />
            </label>
          </div>
          <label className="mt-4 block font-bold">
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
            <p className="mt-2 text-sm font-bold text-violet-800">
              {tr(`تقصد ${emailSuggestion}؟ راجع البريد عشان كود التأكيد يوصلك.`, `Did you mean ${emailSuggestion}? Check the email so the confirmation code reaches you.`)}
            </p>
          )}
          <label className="mt-4 block font-bold">
            {tr("كلمة المرور", "Password")}
            <input
              className="mt-2 w-full rounded-xl border border-slate-300 p-3"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="new-password"
              minLength={8}
              dir="ltr"
              required
            />
          </label>
          <label className="mt-4 block font-bold">
            {tr("تأكيد كلمة المرور", "Confirm password")}
            <input
              className="mt-2 w-full rounded-xl border border-slate-300 p-3"
              type="password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              autoComplete="new-password"
              minLength={8}
              dir="ltr"
              required
            />
          </label>
          <div className="mt-3 flex min-h-11 items-center gap-3 font-bold">
            <label className="flex min-h-11 cursor-pointer items-center gap-3">
              <input
                type="checkbox"
                className="h-5 w-5 shrink-0 accent-violet-700"
                checked={acceptedTerms}
                onChange={(event) => setAcceptedTerms(event.target.checked)}
              />
              <span>{tr("أوافق على", "I agree to the")}</span>
            </label>
            <span>
              <Link href="/terms" target="_blank" className="inline-flex min-h-11 items-center text-violet-800 underline underline-offset-4">
                {tr("شروط الاستخدام", "Terms of Use")}
              </Link>{" "}
              {tr("و", "and")}{" "}
              <Link href="/privacy" target="_blank" className="inline-flex min-h-11 items-center text-violet-800 underline underline-offset-4">
                {tr("سياسة الخصوصية", "Privacy Policy")}
              </Link>
              .
            </span>
          </div>
          <Button className="mt-6 w-full" type="submit" disabled={loading}>
            {loading ? tr("جاري إنشاء الحساب...", "Creating account...") : tr("إنشاء حساب", "Create account")}
          </Button>
        </form>

        {message && (
          <p className="mt-4 rounded-xl bg-violet-50 p-3 leading-7 text-violet-900">{message}</p>
        )}
        {needsConfirmation && (
          <form onSubmit={verifyConfirmationCode} className="mt-5 rounded-2xl border border-violet-200 bg-violet-50 p-4">
            <label className="block font-bold">
              {tr("كود تأكيد البريد", "Email confirmation code")}
              <input
                className="mt-2 w-full rounded-xl border border-slate-300 bg-white p-3 text-center text-2xl font-black tracking-[0.35em]"
                value={confirmationCode}
                onChange={(event) =>
                  setConfirmationCode(event.target.value.replace(/\D/g, "").slice(0, 8))
                }
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6,8}"
                maxLength={8}
                dir="ltr"
                placeholder="00000000"
                aria-label={tr("كود تأكيد البريد المكون من 8 أرقام", "8-digit email confirmation code")}
              />
            </label>
            <Button className="mt-4 w-full" type="submit" disabled={verifyingCode || (confirmationCode.length !== 6 && confirmationCode.length !== 8)}>
              {verifyingCode ? tr("جاري التأكيد...", "Confirming...") : tr("تأكيد الكود", "Confirm code")}
            </Button>
            <button
              type="button"
              onClick={resendConfirmation}
              disabled={resending || resendCooldown > 0}
              className="mt-2 inline-flex min-h-11 items-center font-bold text-violet-800 disabled:cursor-not-allowed disabled:text-slate-500"
            >
              {resending
                ? tr("جاري الإرسال...", "Sending...")
                : resendCooldown > 0
                  ? tr(
                      `إعادة إرسال الكود بعد ${resendCooldown} ثانية`,
                      `Resend code in ${resendCooldown} seconds`,
                    )
                  : tr("إعادة إرسال كود التأكيد", "Resend confirmation code")}
            </button>
          </form>
        )}
        <p className="mt-6 text-slate-600">
          {tr("عندك حساب بالفعل؟", "Already have an account?")}{" "}
          <Link href="/login" className="inline-flex min-h-11 items-center font-bold text-violet-800">
            {tr("سجّل الدخول", "Log in")}
          </Link>
        </p>
      </Card>
      <Link href="/" className="mt-2 inline-flex min-h-11 items-center font-bold text-violet-800">
        {tr("رجوع للرئيسية", "Back to home")}
      </Link>
    </section>
  );
}
