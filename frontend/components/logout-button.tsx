"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { supabase } from "@/lib/supabase";
import { useLanguage } from "@/lib/i18n";

export function LogoutButton({ className = "" }: { className?: string }) {
  const router = useRouter();
  const { tr } = useLanguage();
  const [loading, setLoading] = useState(false);

  async function logout() {
    if (!supabase || loading) return;
    setLoading(true);
    await supabase.auth.signOut();
    router.replace("/");
    router.refresh();
  }

  return (
    <button
      type="button"
      onClick={logout}
      disabled={loading}
      className={`font-bold text-violet-800 disabled:cursor-not-allowed disabled:text-slate-500 ${className}`}
    >
      {loading ? tr("جاري تسجيل الخروج...", "Logging out...") : tr("تسجيل الخروج", "Log out")}
    </button>
  );
}
