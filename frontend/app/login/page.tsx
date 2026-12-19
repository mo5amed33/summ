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

export default function LoginPage() {
  const router = useRouter();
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
        if (active) setMessage("تعذر تجهيز ملفك. حدّث الصفحة وحاول تاني.");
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
      setMessage("Supabase Auth غير مضبوط بعد. أضف متغيرات البيئة العامة لتفعيل الدخول الحقيقي.");
      return;
    }
    setLoading(true);
    const { data, error } = await supabase.auth.signInWithPassword({
      email: normalizeAuthEmail(email),
      password,
    });
    if (error || !data.user) {
      setLoading(false);
      if (
        error?.code === "email_not_confirmed" ||
        (error?.message ?? "").toLowerCase().includes("email not confirmed")
      ) {
        setNeedsConfirmation(true);
      }
      setMessage(friendlyAuthError(error?.message ?? "تعذر تسجيل الدخول.", error?.code));
      return;
    }
    try {
      const profile = await ensureProfile(data.user);
      router.replace(destinationForProfile(profile));
    } catch {
      setLoading(false);
      setMessage("تم تسجيل الدخول، لكن تعذر تجهيز ملفك. حاول تاني.");
    }
  }

  return (
    <section className="mx-auto max-w-md py-10">
      <Link href="/" className="inline-flex min-h-11 items-center font-bold text-violet-800">
        رجوع للرئيسية
      </Link>
      <Card className="mt-5">
        <h1 className="summ-page-title">تسجيل الدخول</h1>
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
              تقصد {emailSuggestion}؟ راجع البريد قبل الدخول.
            </p>
          )}
          <label className="mt-4 block font-bold">
            كلمة المرور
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
            {loading ? "جاري تسجيل الدخول..." : "دخول"}
          </Button>
        </form>
        <p className="mt-4">
          <Link href="/forgot-password" className="inline-flex min-h-11 items-center font-bold text-violet-800">
            نسيت كلمة المرور؟
          </Link>
        </p>
        <p>
          <Link
            href={
              normalizeAuthEmail(email)
                ? `/confirm-email?email=${encodeURIComponent(normalizeAuthEmail(email))}`
                : "/confirm-email"
            }
            className="inline-flex min-h-11 items-center font-bold text-violet-800"
          >
            لسه ما أكدتش بريدك؟ إعادة إرسال كود التأكيد
          </Link>
        </p>
        {needsConfirmation && (
          <p role="alert" className="mt-2 rounded-xl border border-amber-300 bg-amber-50 p-3 leading-7 text-amber-950">
            حسابك موجود لكن بريدك لسه مش مؤكد، وعشان كده الدخول واقف.{" "}
            <Link
              href={`/confirm-email?email=${encodeURIComponent(normalizeAuthEmail(email))}`}
              className="inline-flex min-h-11 items-center font-extrabold text-violet-800 underline"
            >
              أكّد بريدك من هنا
            </Link>{" "}
            وهنبعتلك كود جديد لو الكود القديم ضاع.
          </p>
        )}
        {message && (
          <p className="mt-4 rounded-xl bg-amber-50 p-3 leading-7 text-amber-900">{message}</p>
        )}
        <p className="mt-6 text-slate-600">
          لسه معندكش حساب؟{" "}
          <Link href="/signup" className="inline-flex min-h-11 items-center font-bold text-violet-800">
            إنشاء حساب
          </Link>
        </p>
      </Card>
      <Link href="/" className="mt-2 inline-flex min-h-11 items-center font-bold text-violet-800">
        رجوع للرئيسية
      </Link>
    </section>
  );
}
