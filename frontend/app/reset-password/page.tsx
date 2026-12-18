"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { friendlyAuthError } from "@/lib/profile";
import { supabase } from "@/lib/supabase";

type PageState = "checking" | "ready" | "invalid" | "done";

export default function ResetPasswordPage() {
  const [state, setState] = useState<PageState>("checking");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;

    async function prepareRecoverySession() {
      if (!supabase) {
        if (active) {
          setState("invalid");
          setMessage("خدمة الحسابات غير مضبوطة بعد. حاول تاني بعد شوية.");
        }
        return;
      }

      const search = new URLSearchParams(window.location.search);
      const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
      const authError =
        search.get("error_description") ??
        search.get("error") ??
        hash.get("error_description") ??
        hash.get("error");
      if (authError) {
        if (active) {
          setState("invalid");
          setMessage(
            "رابط الاستعادة مش صالح أو انتهت صلاحيته. اطلب رابط جديد من صفحة نسيت كلمة المرور.",
          );
        }
        return;
      }

      const code = search.get("code");
      if (code) {
        const { error } = await supabase.auth.exchangeCodeForSession(code);
        if (error) {
          if (active) {
            setState("invalid");
            setMessage(
              "رابط الاستعادة مش صالح أو انتهت صلاحيته. اطلب رابط جديد من صفحة نسيت كلمة المرور.",
            );
          }
          return;
        }
      }

      // With the implicit flow, supabase-js consumes the recovery tokens in
      // the URL hash and establishes the session. getSession waits for that
      // initialization; the PASSWORD_RECOVERY listener below covers the
      // event arriving after this first check.
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!active) return;
      if (session) {
        setState("ready");
      } else {
        setState("invalid");
        setMessage(
          "رابط الاستعادة مش صالح أو انتهت صلاحيته. اطلب رابط جديد من صفحة نسيت كلمة المرور.",
        );
      }
    }

    prepareRecoverySession();

    const subscription = supabase?.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === "PASSWORD_RECOVERY" && session) {
        setMessage("");
        setState("ready");
      }
    }).data.subscription;

    return () => {
      active = false;
      subscription?.unsubscribe();
    };
  }, []);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setMessage("");
    if (!supabase) return;
    if (password.length < 8) {
      setMessage("كلمة المرور لازم تكون 8 حروف أو أكتر.");
      return;
    }
    if (password !== confirmation) {
      setMessage("كلمة المرور وتأكيدها مش متطابقين.");
      return;
    }

    setLoading(true);
    const { error } = await supabase.auth.updateUser({ password });
    if (error) {
      setLoading(false);
      setMessage(friendlyAuthError(error.message));
      return;
    }

    // End the recovery session so the new password is proven through the
    // normal login flow.
    await supabase.auth.signOut();
    setLoading(false);
    setPassword("");
    setConfirmation("");
    setState("done");
    setMessage("تم تعيين كلمة المرور الجديدة بنجاح. سجّل الدخول بيها دلوقتي.");
  }

  return (
    <section className="mx-auto max-w-md py-10">
      <Link href="/" className="inline-flex min-h-11 items-center font-bold text-violet-800">
        رجوع للرئيسية
      </Link>
      <Card className="mt-5">
        <h1 className="summ-page-title">تعيين كلمة مرور جديدة</h1>

        {state === "checking" && (
          <p className="mt-4 leading-7 text-slate-600">
            جاري التأكد من رابط الاستعادة...
          </p>
        )}

        {state === "ready" && (
          <form onSubmit={submit}>
            <label className="mt-6 block font-bold">
              كلمة المرور الجديدة
              <input
                className="mt-2 w-full rounded-xl border border-slate-300 p-3"
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="new-password"
                dir="ltr"
                minLength={8}
                required
              />
            </label>
            <label className="mt-4 block font-bold">
              تأكيد كلمة المرور الجديدة
              <input
                className="mt-2 w-full rounded-xl border border-slate-300 p-3"
                type="password"
                value={confirmation}
                onChange={(event) => setConfirmation(event.target.value)}
                autoComplete="new-password"
                dir="ltr"
                minLength={8}
                required
              />
            </label>
            <Button className="mt-6 w-full" type="submit" disabled={loading}>
              {loading ? "جاري الحفظ..." : "حفظ كلمة المرور الجديدة"}
            </Button>
          </form>
        )}

        {message && (
          <p
            className={`mt-4 rounded-xl p-3 leading-7 ${
              state === "done"
                ? "bg-emerald-50 text-emerald-900"
                : "bg-amber-50 text-amber-900"
            }`}
          >
            {message}
          </p>
        )}

        <div className="mt-6 flex flex-wrap gap-4 font-bold">
          <Link href="/login" className="text-violet-800">
            تسجيل الدخول
          </Link>
          {state === "invalid" && (
            <Link href="/forgot-password" className="text-violet-800">
              طلب رابط استعادة جديد
            </Link>
          )}
        </div>
      </Card>
      <Link href="/" className="mt-2 inline-flex min-h-11 items-center font-bold text-violet-800">
        رجوع للرئيسية
      </Link>
    </section>
  );
}
