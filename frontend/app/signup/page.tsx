"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  destinationForProfile,
  ensureProfile,
  friendlyAuthError,
  getCurrentUser,
} from "@/lib/profile";
import { supabase } from "@/lib/supabase";

export default function SignupPage() {
  const router = useRouter();
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [message, setMessage] = useState("");
  const [needsConfirmation, setNeedsConfirmation] = useState(false);
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);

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
      email: email.trim(),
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
      setMessage(friendlyAuthError(error.message));
      return;
    }

    // Supabase may return an obfuscated user with no identities when the
    // email is already registered and email confirmation is enabled.
    if (data.user && data.user.identities?.length === 0) {
      setMessage("في حساب مسجل بالبريد ده. جرّب تسجيل الدخول أو استعادة كلمة المرور.");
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
    setMessage(
      "تم إنشاء الحساب. افتح بريدك الإلكتروني واضغط رابط التأكيد، وبعدها هنكمل بياناتك هنا.",
    );
  }

  async function resendConfirmation() {
    if (!supabase || !email.trim() || resending) return;
    setResending(true);
    const { error } = await supabase.auth.resend({
      type: "signup",
      email: email.trim(),
      options: {
        emailRedirectTo: `${window.location.origin}/auth/callback`,
      },
    });
    setResending(false);
    setMessage(
      error
        ? friendlyAuthError(error.message)
        : "بعتنا رسالة تأكيد جديدة. راجع البريد الوارد والرسائل غير المرغوبة.",
    );
  }

  return (
    <section className="mx-auto max-w-md py-10">
      <Link href="/" className="font-bold text-violet-800">
        رجوع للرئيسية
      </Link>
      <Card className="mt-5">
        <h1 className="text-3xl font-black">إنشاء حساب</h1>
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
          <label className="mt-4 block font-bold">
            كلمة المرور
            <input
              className="mt-2 w-full rounded-xl border border-slate-300 p-3"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="new-password"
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
              dir="ltr"
              required
            />
          </label>
          <label className="mt-5 flex items-start gap-3 font-bold">
            <input
              type="checkbox"
              className="mt-1 h-5 w-5 accent-violet-700"
              checked={acceptedTerms}
              onChange={(event) => setAcceptedTerms(event.target.checked)}
            />
            <span>أوافق على شروط الاستخدام وسياسة الخصوصية.</span>
          </label>
          <Button className="mt-6 w-full" type="submit" disabled={loading}>
            {loading ? "جاري إنشاء الحساب..." : "إنشاء حساب"}
          </Button>
        </form>

        {message && (
          <p className="mt-4 rounded-xl bg-amber-50 p-3 leading-7 text-amber-900">{message}</p>
        )}
        {needsConfirmation && (
          <button
            type="button"
            onClick={resendConfirmation}
            disabled={resending}
            className="mt-4 font-bold text-violet-800 disabled:cursor-not-allowed disabled:text-slate-500"
          >
            {resending ? "جاري الإرسال..." : "إعادة إرسال رسالة التأكيد"}
          </button>
        )}
        <p className="mt-6 text-slate-600">
          عندك حساب بالفعل؟{" "}
          <Link href="/login" className="font-bold text-violet-800">
            سجّل الدخول
          </Link>
        </p>
      </Card>
      <Link href="/" className="mt-5 inline-block font-bold text-violet-800">
        رجوع للرئيسية
      </Link>
    </section>
  );
}
