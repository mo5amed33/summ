"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { SuccessStoriesSection } from "@/components/success-stories";
import { useLanguage } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";

/**
 * «حكايات SUMM» page — signed-in only. Guests are prompted to log in or
 * create an account instead of seeing the stories.
 */
export default function StoriesPage() {
  const { tr } = useLanguage();
  const [signedIn, setSignedIn] = useState<boolean | null>(null);

  useEffect(() => {
    if (!supabase) {
      setSignedIn(false);
      return;
    }
    let active = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (active) setSignedIn(Boolean(data.session));
    });
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active) setSignedIn(Boolean(session));
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  return (
    <section className="mx-auto max-w-5xl py-4 sm:py-6">
      {signedIn === null ? (
        <p className="text-[15px] font-bold text-slate-500">
          {tr("جاري التحميل...", "Loading...")}
        </p>
      ) : signedIn ? (
        <SuccessStoriesSection />
      ) : (
        <div className="rounded-[20px] border border-violet-200 bg-violet-50 p-5 text-center sm:p-6">
          <p aria-hidden="true" className="text-2xl leading-none text-teal-600">
            ★
          </p>
          <h1 className="mt-2 text-xl font-extrabold sm:text-2xl">
            {tr("حكايات SUMM", "SUMM Stories")}
          </h1>
          <p className="mx-auto mt-2 max-w-md leading-7 text-slate-700">
            {tr(
              "حكايات طلابنا متاحة بعد تسجيل الدخول. سجّل دخولك أو اعمل حسابك عشان تقراها.",
              "Our students' stories are available after signing in. Log in or create your account to read them.",
            )}
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <Link
              href="/login"
              className="inline-flex min-h-11 items-center rounded-full bg-violet-600 px-5 font-extrabold text-white transition hover:bg-violet-700"
            >
              {tr("تسجيل الدخول", "Log in")}
            </Link>
            <Link
              href="/signup"
              className="inline-flex min-h-11 items-center rounded-full border border-violet-300 bg-white px-5 font-extrabold text-violet-800 transition hover:bg-violet-100"
            >
              {tr("إنشاء حساب", "Create account")}
            </Link>
          </div>
        </div>
      )}
    </section>
  );
}
