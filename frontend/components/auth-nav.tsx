"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { LogoutButton } from "@/components/logout-button";
import { supabase } from "@/lib/supabase";

export function AuthNav() {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);

  useEffect(() => {
    if (!supabase) {
      setSignedIn(false);
      return;
    }
    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (active) setSignedIn(Boolean(data.session));
    });
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setSignedIn(Boolean(session));
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  return (
    <nav className="flex flex-wrap items-center gap-4 font-bold">
      <Link href="/dashboard">فرصي</Link>
      <Link href="/assistant">بوصلة</Link>
      {signedIn ? (
        <LogoutButton />
      ) : (
        <>
          <Link href="/login">تسجيل الدخول</Link>
          <Link href="/signup" className="text-violet-800">
            إنشاء حساب
          </Link>
        </>
      )}
    </nav>
  );
}
