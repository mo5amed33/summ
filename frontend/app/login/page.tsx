"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { supabase } from "@/lib/supabase";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");

  async function submit() {
    if (!supabase) {
      setMessage("Supabase Auth غير مضبوط بعد. أضف متغيرات البيئة العامة لتفعيل الدخول الحقيقي.");
      return;
    }
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    setMessage(error ? error.message : "تم تسجيل الدخول بنجاح.");
  }

  return (
    <section className="mx-auto max-w-md py-10">
      <Link href="/" className="font-bold text-violet-800">
        رجوع للرئيسية
      </Link>
      <Card className="mt-5">
        <h1 className="text-3xl font-black">تسجيل الدخول</h1>
        <label className="mt-6 block font-bold">
          البريد الإلكتروني
          <input
            className="mt-2 w-full rounded-xl border border-slate-300 p-3"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            dir="ltr"
          />
        </label>
        <label className="mt-4 block font-bold">
          كلمة المرور
          <input
            className="mt-2 w-full rounded-xl border border-slate-300 p-3"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            dir="ltr"
          />
        </label>
        <Button className="mt-6 w-full" onClick={submit}>
          دخول
        </Button>
        {message && <p className="mt-4 rounded-xl bg-amber-50 p-3 text-amber-900">{message}</p>}
      </Card>
    </section>
  );
}
