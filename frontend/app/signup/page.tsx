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
import { supabase } from "@/lib/supabase";

export default function SignupPage() {
  const router = useRouter();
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
        if (active) setMessage("تعذر تجهيز ملفك. حدّث الصفحة وحاول تاني.");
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
      setMessage("Supabase Auth غير مضبوط بعد. أضف متغيرات البيئة العامة لتفعيل إنشاء الحساب.");
      return;
    }
    if (password.length < 8) {
      setMessage("كلمة المرور لازم تكون 8 أحرف على الأقل.");
      return;
    }
    if (password !== confirmPassword) {
      setMessage("كلمتا المرور مش متطابقتين.");
      return;
    }
    if (!acceptedTerms) {
      setMessage("لازم توافق على شروط الاستخدام وسياسة الخصوصية عشان تكمل.");
      return;
    }

    setLoading(true);
    const { data, error } = await supabase.auth.signUp({
      email: normalizeAuthEmail(email),
      password,
      options: {
        emailRedirectTo: `${window.location.origin}/auth/callback`,
        data: {
          first_name: firstName.trim(),
          last_name: lastName.trim(),
        },
      },
    });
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
      setMessage(friendlyAuthError(error.message, error.code));
      return;
    }

    // Supabase may return an obfuscated user with no identities when the
    // email is already registered and email confirmation is enabled.
    if (data.user && data.user.identities?.length === 0) {
      // Existing account may simply be unconfirmed (login would then be
      // blocked), so keep code entry/resend available instead of a dead end.
      setNeedsConfirmation(true);
      setMessage(
        "في حساب مسجل بالبريد ده. لو لسه ما أكدتش بريدك، اكتب كود التأكيد هنا أو اطلب كود جديد. لو أكدته قبل كده، سجّل الدخول أو استعيد كلمة المرور.",
      );
      return;
    }

    if (data.session && data.user) {
      try {
        const profile = await ensureProfile(data.user);
        router.replace(destinationForProfile(profile));
      } catch {
        setMessage("تم إنشاء الحساب، لكن تعذر تجهيز ملفك. سجّل الدخول وحاول تاني.");
      }
      return;
    }

    setNeedsConfirmation(true);
    setResendCooldown(60);
    setMessage(
      "تم إنشاء الحساب وبعتنا كود التأكيد. راجع البريد الوارد وSpam والعروض الترويجية، واكتب الكود المكون من 8 أرقام هنا. تقدر كمان تضغط رابط التأكيد في نفس الرسالة.",
    );
  }

  async function resendConfirmation() {
    if (!supabase || !normalizeAuthEmail(email) || resending || loading || resendCooldown > 0) return;
    setResending(true);
    const { error } = await supabase.auth.resend({
      type: "signup",
      email: normalizeAuthEmail(email),
      options: {
        emailRedirectTo: `${window.location.origin}/auth/callback`,
      },
    });
    setResending(false);
    const seconds = error
      ? Number(error.message.match(/after (\d+) seconds?/i)?.[1] ?? 60)
      : 60;
    setResendCooldown(Number.isFinite(seconds) ? seconds : 60);
    setMessage(
      error
        ? friendlyAuthError(error.message, error.code)
        : "بعتنا كود تأكيد جديد. راجع البريد الوارد وSpam والعروض الترويجية، واستنى دقيقة قبل أي إعادة إرسال تانية.",
    );
  }

  async function verifyConfirmationCode(event: React.FormEvent) {
    event.preventDefault();
    if (!supabase || verifyingCode) return;
    const token = confirmationCode.replace(/\D/g, "");
    if (token.length !== 6 && token.length !== 8) {
      setMessage("اكتب كود التأكيد المكون من 8 أرقام زي ما وصلك في الإيميل.");
      return;
    }
    setVerifyingCode(true);
    setMessage("");
    const { data, error } = await supabase.auth.verifyOtp({
      email: normalizeAuthEmail(email),
      token,
      type: "signup",
    });
    setVerifyingCode(false);
    if (error) {
      setMessage(friendlyAuthError(error.message, error.code));
      return;
    }
    const user = data.user ?? (await getCurrentUser());
    if (!user) {
      setMessage("تم تأكيد البريد. سجّل الدخول عشان تكمل بياناتك.");
      router.replace("/login");
      return;
    }
    try {
      const profile = await ensureProfile(user);
      router.replace(destinationForProfile(profile));
    } catch {
      setMessage("تم تأكيد البريد، لكن تعذر تجهيز ملفك. سجّل الدخول وحاول تاني.");
    }
  }

  return (
    <section className="mx-auto max-w-md py-10">
      <Link href="/" className="inline-flex min-h-11 items-center font-bold text-violet-800">
        رجوع للرئيسية
      </Link>
      <Card className="mt-5">
        <h1 className="summ-page-title">إنشاء حساب</h1>
        <p className="mt-3 text-slate-600">
          بعد إنشاء الحساب هنسألك عن مرحلتك وصفك ونظام تعليمك عشان تشوف الفرص المناسبة ليك بس.
        </p>
        <form onSubmit={submit}>
          <div className="mt-6 grid gap-4 sm:grid-cols-2">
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
          </div>
          <label className="mt-4 block font-bold">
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
              تقصد {emailSuggestion}؟ راجع البريد عشان كود التأكيد يوصلك.
            </p>
          )}
          <label className="mt-4 block font-bold">
            كلمة المرور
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
            تأكيد كلمة المرور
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
              <span>أوافق على</span>
            </label>
            <span>
              <Link href="/terms" target="_blank" className="inline-flex min-h-11 items-center text-violet-800 underline underline-offset-4">
                شروط الاستخدام
              </Link>{" "}
              و{" "}
              <Link href="/privacy" target="_blank" className="inline-flex min-h-11 items-center text-violet-800 underline underline-offset-4">
                سياسة الخصوصية
              </Link>
              .
            </span>
          </div>
          <Button className="mt-6 w-full" type="submit" disabled={loading}>
            {loading ? "جاري إنشاء الحساب..." : "إنشاء حساب"}
          </Button>
        </form>

        {message && (
          <p className="mt-4 rounded-xl bg-amber-50 p-3 leading-7 text-amber-900">{message}</p>
        )}
        {needsConfirmation && (
          <form onSubmit={verifyConfirmationCode} className="mt-5 rounded-2xl border border-violet-200 bg-violet-50 p-4">
            <label className="block font-bold">
              كود تأكيد البريد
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
                aria-label="كود تأكيد البريد المكون من 8 أرقام"
              />
            </label>
            <Button className="mt-4 w-full" type="submit" disabled={verifyingCode || (confirmationCode.length !== 6 && confirmationCode.length !== 8)}>
              {verifyingCode ? "جاري التأكيد..." : "تأكيد الكود"}
            </Button>
            <p className="mt-3 text-sm leading-6 text-slate-600">
              لو الكود موصلش، راجع Spam والعروض الترويجية. وتقدر تضغط رابط التأكيد في نفس الرسالة بدل الكود.
            </p>
            <button
              type="button"
              onClick={resendConfirmation}
              disabled={resending || resendCooldown > 0}
              className="mt-2 inline-flex min-h-11 items-center font-bold text-violet-800 disabled:cursor-not-allowed disabled:text-slate-500"
            >
              {resending
                ? "جاري الإرسال..."
                : resendCooldown > 0
                  ? `إعادة إرسال الكود بعد ${resendCooldown} ثانية`
                  : "إعادة إرسال كود التأكيد"}
            </button>
          </form>
        )}
        <p className="mt-6 text-slate-600">
          عندك حساب بالفعل؟{" "}
          <Link href="/login" className="inline-flex min-h-11 items-center font-bold text-violet-800">
            سجّل الدخول
          </Link>
        </p>
      </Card>
      <Link href="/" className="mt-2 inline-flex min-h-11 items-center font-bold text-violet-800">
        رجوع للرئيسية
      </Link>
    </section>
  );
}
