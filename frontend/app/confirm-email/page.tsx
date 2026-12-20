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

/**
 * «تأكيد البريد»: standalone resend + code-entry screen for students who
 * created an account earlier (or on another device) and never confirmed
 * their email, so login is blocked with "email not confirmed". Mirrors
 * the signup confirmation step: resend with cooldown, 8-digit code
 * entry (6 also accepted), or the link in the same email.
 */
export default function ConfirmEmailPage() {
  const router = useRouter();
  const { language, tr } = useLanguage();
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
      setMessage(tr("المنصة غير مضبوطة بعد. حاول تاني بعد شوية.", "The platform is not configured yet. Try again later."));
      return;
    }
    if (!normalizeAuthEmail(email)) {
      setMessage(tr("اكتب البريد الإلكتروني اللي سجلت بيه الأول.", "Enter the email you registered with first."));
      return;
    }
    if (resending || resendCooldown > 0) return;
    setResending(true);
    setMessage("");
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
        : tr(
            "بعتنا كود تأكيد جديد. راجع البريد الوارد وSpam والعروض الترويجية، واكتب الكود المكون من 8 أرقام هنا أو اضغط رابط التأكيد في نفس الرسالة. استنى دقيقة قبل أي إعادة إرسال تانية.",
            "We sent a new confirmation code. Check your inbox, Spam, and Promotions, then enter the 8-digit code here or use the confirmation link in the same email. Wait a minute before resending again.",
          ),
    );
  }

  async function verifyConfirmationCode(event: React.FormEvent) {
    event.preventDefault();
    if (!supabase || verifyingCode) return;
    if (!normalizeAuthEmail(email)) {
      setMessage(tr("اكتب البريد الإلكتروني اللي سجلت بيه الأول.", "Enter the email you registered with first."));
      return;
    }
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
        <h1 className="summ-page-title">{tr("تأكيد البريد الإلكتروني", "Confirm your email")}</h1>
        <p className="mt-3 leading-7 text-slate-600">
          {tr(
            "لو عملت حساب ولسه ما أكدتش بريدك، اكتب نفس البريد هنا وهنبعتلك كود تأكيد جديد، أو اكتب الكود اللي وصلك قبل كده. راجع البريد الوارد وSpam والعروض الترويجية.",
            "If you created an account and have not confirmed your email yet, enter the same email here and we will send a new confirmation code, or enter the code you already received. Check your inbox, Spam, and Promotions.",
          )}
        </p>
        <label className="mt-6 block font-bold">
          {tr("البريد الإلكتروني", "Email")}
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
            {tr(`تقصد ${emailSuggestion}؟ راجع البريد قبل إعادة الإرسال.`, `Did you mean ${emailSuggestion}? Check the email before resending.`)}
          </p>
        )}
        <button
          type="button"
          onClick={resendConfirmation}
          disabled={resending || resendCooldown > 0}
          className="mt-4 inline-flex min-h-11 w-full items-center justify-center rounded-full border border-violet-700 px-4 py-2 font-bold text-violet-800 transition hover:bg-violet-50 disabled:cursor-not-allowed disabled:border-slate-300 disabled:text-slate-500"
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

        <form
          onSubmit={verifyConfirmationCode}
          className="mt-5 rounded-2xl border border-violet-200 bg-violet-50 p-4"
        >
          <label className="block font-bold">
            {tr("كود تأكيد البريد", "Email confirmation code")}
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
              aria-label={tr("كود تأكيد البريد المكون من 8 أرقام", "8-digit email confirmation code")}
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
            {verifyingCode ? tr("جاري التأكيد...", "Confirming...") : tr("تأكيد الكود", "Confirm code")}
          </Button>
          <p className="mt-3 text-sm leading-6 text-slate-600">
            {tr(
              "تقدر كمان تضغط رابط التأكيد في نفس الرسالة بدل الكود. لو طلبت كود جديد، استخدم أحدث رسالة وصلتك بس.",
              "You can also use the confirmation link in the same email instead of the code. If you requested a new code, use only the latest email.",
            )}
          </p>
        </form>

        {message && (
          <p role="status" className="mt-4 rounded-xl bg-amber-50 p-3 leading-7 text-amber-900">
            {message}
          </p>
        )}
        <p className="mt-6 text-slate-600">
          {tr("أكدت بريدك خلاص؟", "Already confirmed your email?")}{" "}
          <Link href="/login" className="inline-flex min-h-11 items-center font-bold text-violet-800">
            {tr("سجّل الدخول", "Log in")}
          </Link>
        </p>
        <p className="text-slate-600">
          {tr("لسه معندكش حساب؟", "Don't have an account yet?")}{" "}
          <Link href="/signup" className="inline-flex min-h-11 items-center font-bold text-violet-800">
            {tr("إنشاء حساب", "Create account")}
          </Link>
        </p>
      </Card>
    </section>
  );
}
