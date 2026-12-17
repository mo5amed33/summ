"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { LogoutButton } from "@/components/logout-button";
import { supabase } from "@/lib/supabase";

export function AuthNav() {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    if (!supabase) {
      setSignedIn(false);
      return;
    }
    let active = true;

    async function syncRole(userId: string | undefined) {
      if (!userId) {
        if (active) setIsAdmin(false);
        return;
      }
      const { data } = await supabase!
        .from("profiles")
        .select("role")
        .eq("id", userId)
        .maybeSingle();
      if (active) setIsAdmin(data?.role === "admin");
    }

    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setSignedIn(Boolean(data.session));
      void syncRole(data.session?.user.id);
    });
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setSignedIn(Boolean(session));
      void syncRole(session?.user.id);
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
      {signedIn && isAdmin && (
        <Link href="/admin" className="text-violet-800">
          الإدارة
        </Link>
      )}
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
