"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import {
  destinationForProfile,
  ensureProfile,
  friendlyAuthError,
  getCurrentUser,
} from "@/lib/profile";
import { supabase } from "@/lib/supabase";

export default function AuthCallbackPage() {
  const router = useRouter();
  const [message, setMessage] = useState("جاري تأكيد حسابك وتجهيز ملفك...");

  useEffect(() => {
    let active = true;

    async function finish() {
      if (!supabase) {
        if (active) setMessage("Supabase Auth غير مضبوط بعد.");
        return;
      }

      const params = new URLSearchParams(window.location.search);
      const authError = params.get("error_description") ?? params.get("error");
      if (authError) {
        if (active) setMessage(friendlyAuthError(authError));
        return;
      }

      const code = params.get("code");
      if (code) {
        const { error } = await supabase.auth.exchangeCodeForSession(code);
        if (error) {
          if (active) setMessage(friendlyAuthError(error.message));
          return;
        }
      }

      const user = await getCurrentUser();
      if (!user) {
        if (active) {
          setMessage("رابط التأكيد مش صالح أو انتهت صلاحيته. سجّل الدخول أو اطلب رسالة تأكيد جديدة.");
        }
        return;
      }

      try {
        const profile = await ensureProfile(user);
        if (active) router.replace(destinationForProfile(profile));
      } catch {
        if (active) setMessage("تم تأكيد الحساب، لكن تعذر تجهيز ملفك. سجّل الدخول وحاول تاني.");
      }
    }

    finish();
    return () => {
      active = false;
    };
  }, [router]);

  return (
    <section className="mx-auto max-w-md py-10">
      <Link href="/" className="font-bold text-violet-800">
        رجوع للرئيسية
      </Link>
      <Card className="mt-5 text-center">
        <h1 className="text-3xl font-black">تأكيد الحساب</h1>
        <p className="mt-4 leading-8 text-slate-600">{message}</p>
        <Link href="/login" className="mt-6 inline-block font-bold text-violet-800">
          الذهاب لتسجيل الدخول
        </Link>
      </Card>
    </section>
  );
}
