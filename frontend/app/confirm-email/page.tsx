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

/**
 * «تأكيد البريد»: standalone resend + code-entry screen for students who
 * created an account earlier (or on another device) and never confirmed
 * their email, so login is blocked with "email not confirmed". Mirrors
 * the signup confirmation step: resend with cooldown, 8-digit code
 * entry (6 also accepted), or the link in the same email.
 */
export default function ConfirmEmailPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const emailSuggestion = emailDomainSuggestion(email);
  const [confirmationCode, setConfirmationCode] = useState("");
  const [message, setMessage] = useState("");
  const [resending, setResending] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [verifyingCode, setVerifyingCode] = useState(false);

  // Prefill from /confirm-email?email=… (login page passes what was typed).
  useEffect(() => {
    const preset = new URLSearchParams(window.location.search).get("email");
    if (preset) setEmail(preset);
  }, []);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setTimeout(
      () => setResendCooldown((value) => Math.max(0, value - 1)),
      1000,
    );
    return () => window.clearTimeout(timer);
  }, [resendCooldown]);

  async function resendConfirmation() {
    if (!supabase) {
      setMessage("المنصة غير مضبوطة بعد. حاول تاني بعد شوية.");
      return;
    }
    if (!normalizeAuthEmail(email)) {
      setMessage("اكتب البريد الإلكتروني اللي سجلت بيه الأول.");
      return;
    }
    if (resending || resendCooldown > 0) return;
    setResending(true);
    setMessage("");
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
        : "بعتنا كود تأكيد جديد. راجع البريد الوارد وSpam والعروض الترويجية، واكتب الكود المكون من 8 أرقام هنا أو اضغط رابط التأكيد في نفس الرسالة. استنى دقيقة قبل أي إعادة إرسال تانية.",
    );
  }

  async function verifyConfirmationCode(event: React.FormEvent) {
    event.preventDefault();
    if (!supabase || verifyingCode) return;
    if (!normalizeAuthEmail(email)) {
      setMessage("اكتب البريد الإلكتروني اللي سجلت بيه الأول.");
      return;
    }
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
        <h1 className="summ-page-title">تأكيد البريد الإلكتروني</h1>
        <p className="mt-3 leading-7 text-slate-600">
          لو عملت حساب ولسه ما أكدتش بريدك، اكتب نفس البريد هنا وهنبعتلك كود
          تأكيد جديد، أو اكتب الكود اللي وصلك قبل كده. راجع البريد الوارد
          وSpam والعروض الترويجية.
        </p>
        <label className="mt-6 block font-bold">
          البريد الإلكتروني
          <input
            className="mt-2 min-h-11 w-full rounded-xl border border-slate-300 p-3"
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
            تقصد {emailSuggestion}؟ راجع البريد قبل إعادة الإرسال.
          </p>
        )}
        <button
          type="button"
          onClick={resendConfirmation}
          disabled={resending || resendCooldown > 0}
          className="mt-4 inline-flex min-h-11 w-full items-center justify-center rounded-full border border-violet-700 px-4 py-2 font-bold text-violet-800 transition hover:bg-violet-50 disabled:cursor-not-allowed disabled:border-slate-300 disabled:text-slate-500"
        >
          {resending
            ? "جاري الإرسال..."
            : resendCooldown > 0
              ? `إعادة إرسال الكود بعد ${resendCooldown} ثانية`
              : "إعادة إرسال كود التأكيد"}
        </button>

        <form
          onSubmit={verifyConfirmationCode}
          className="mt-5 rounded-2xl border border-violet-200 bg-violet-50 p-4"
        >
          <label className="block font-bold">
            كود تأكيد البريد
            <input
              className="mt-2 min-h-11 w-full rounded-xl border border-slate-300 bg-white p-3 text-center text-2xl font-black tracking-[0.35em]"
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
          <Button
            className="mt-4 min-h-11 w-full"
            type="submit"
            disabled={
              verifyingCode ||
              (confirmationCode.length !== 6 && confirmationCode.length !== 8)
            }
          >
            {verifyingCode ? "جاري التأكيد..." : "تأكيد الكود"}
          </Button>
          <p className="mt-3 text-sm leading-6 text-slate-600">
            تقدر كمان تضغط رابط التأكيد في نفس الرسالة بدل الكود. لو طلبت
            كود جديد، استخدم أحدث رسالة وصلتك بس.
          </p>
        </form>

        {message && (
          <p role="status" className="mt-4 rounded-xl bg-amber-50 p-3 leading-7 text-amber-900">
            {message}
          </p>
        )}
        <p className="mt-6 text-slate-600">
          أكدت بريدك خلاص؟{" "}
          <Link href="/login" className="inline-flex min-h-11 items-center font-bold text-violet-800">
            سجّل الدخول
          </Link>
        </p>
        <p className="text-slate-600">
          لسه معندكش حساب؟{" "}
          <Link href="/signup" className="inline-flex min-h-11 items-center font-bold text-violet-800">
            إنشاء حساب
          </Link>
        </p>
      </Card>
    </section>
  );
}
