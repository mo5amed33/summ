"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Card } from "@/components/ui/card";
import {
  destinationForProfile,
  ensureProfile,
  friendlyAuthError,
  getCurrentUser,
} from "@/lib/profile";
import { useLanguage } from "@/lib/i18n";
import { supabase, withTimeout } from "@/lib/supabase";

export default function AuthCallbackPage() {
  const router = useRouter();
  const { language, tr } = useLanguage();
  const [message, setMessage] = useState<string | null>(null);
  const trRef = useRef(tr);
  trRef.current = tr;
  const languageRef = useRef(language);
  languageRef.current = language;

  useEffect(() => {
    let active = true;

    async function finish() {
      if (!supabase) {
        if (active) setMessage(trRef.current("خدمة الحسابات غير مضبوطة بعد.", "Accounts service is not configured yet."));
        return;
      }

      const params = new URLSearchParams(window.location.search);
      const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ""));
      const authError =
        params.get("error_description") ??
        params.get("error") ??
        hashParams.get("error_description") ??
        hashParams.get("error");
      if (authError) {
        if (active) setMessage(friendlyAuthError(authError, undefined, languageRef.current));
        return;
      }

      const tokenHash = params.get("token_hash") ?? hashParams.get("token_hash");
      const otpType = params.get("type") ?? hashParams.get("type");
      if (tokenHash && (otpType === "signup" || otpType === "email")) {
        const { error } = await withTimeout(
          supabase.auth.verifyOtp({ token_hash: tokenHash, type: otpType }),
        ).catch(() => ({ error: new Error("timeout") }));
        if (error) {
          if (active) setMessage(friendlyAuthError(error.message, undefined, languageRef.current));
          return;
        }
      }

      const code = params.get("code");
      if (code) {
        const { error } = await withTimeout(supabase.auth.exchangeCodeForSession(code)).catch(() => ({ error: new Error("timeout") }));
        if (error) {
          if (active) setMessage(friendlyAuthError(error.message, undefined, languageRef.current));
          return;
        }
      }

      const user = await getCurrentUser().catch(() => null);
      if (!user) {
        if (active) {
          setMessage(trRef.current("رابط التأكيد مش صالح أو انتهت صلاحيته. سجّل الدخول أو اطلب رسالة تأكيد جديدة.", "The confirmation link is invalid or expired. Log in or request a new confirmation email."));
        }
        return;
      }

      try {
        const profile = await ensureProfile(user);
        if (active) router.replace(destinationForProfile(profile));
      } catch {
        if (active) setMessage(trRef.current("تم تأكيد الحساب، لكن تعذر تجهيز ملفك. سجّل الدخول وحاول تاني.", "Account confirmed, but we could not prepare your profile. Log in and try again."));
      }
    }

    finish();
    return () => {
      active = false;
    };
  }, [router]);

  return (
    <section className="mx-auto max-w-md py-10">
      <Link href="/" className="inline-flex min-h-11 items-center font-bold text-violet-800">
        {tr("رجوع للرئيسية", "Back to home")}
      </Link>
      <Card className="mt-5 text-center">
        <h1 className="summ-page-title">{tr("تأكيد الحساب", "Confirming your account")}</h1>
        <p className="mt-4 leading-8 text-slate-600">{message ?? tr("جاري تأكيد حسابك وتجهيز ملفك...", "Confirming your account and preparing your profile...")}</p>
        <Link href="/login" className="mt-4 inline-flex min-h-11 items-center font-bold text-violet-800">
          {tr("الذهاب لتسجيل الدخول", "Go to log in")}
        </Link>
      </Card>
    </section>
  );
}
