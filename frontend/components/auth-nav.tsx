"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { LogoutButton } from "@/components/logout-button";
import { supabase } from "@/lib/supabase";
import { useLanguage } from "@/lib/i18n";

type NavItem = {
  href: string;
  labelAr: string;
  labelEn: string;
  icon: string;
  universityOnly?: boolean;
  onboardedOnly?: boolean;
  adminOnly?: boolean;
};

const signedInItems: NavItem[] = [
  { href: "/dashboard", labelAr: "فرصي", labelEn: "My opportunities", icon: "◈" },
  { href: "/assistant", labelAr: "بوصلة", labelEn: "Bousala", icon: "◎" },
  { href: "/notes", labelAr: "ملاحظاتي", labelEn: "My notes", icon: "▤" },
  { href: "/deadlines", labelAr: "متابعة المواعيد", labelEn: "Deadlines", icon: "◷" },
  { href: "/courses", labelAr: "كورساتي", labelEn: "My courses", icon: "▦" },
  {
    href: "/ministry-apps",
    labelAr: "تطبيقات الوزارات", labelEn: "Ministry apps",
    icon: "▦",
    onboardedOnly: true,
  },
  {
    href: "/university-apps",
    labelAr: "دليل تطبيقات الجامعة", labelEn: "University apps",
    icon: "▣",
    universityOnly: true,
  },
  { href: "/settings", labelAr: "الإعدادات", labelEn: "Settings", icon: "⚙" },
  { href: "/admin", labelAr: "الإدارة", labelEn: "Admin", icon: "◆", adminOnly: true },
];

const bottomItems: NavItem[] = [
  { href: "/dashboard", labelAr: "فرصي", labelEn: "My opportunities", icon: "◈" },
  { href: "/assistant", labelAr: "بوصلة", labelEn: "Bousala", icon: "◎" },
  { href: "/deadlines", labelAr: "مواعيدي", labelEn: "Deadlines", icon: "◷" },
  { href: "/courses", labelAr: "كورساتي", labelEn: "My courses", icon: "▦" },
];

export function AuthNav() {
  const pathname = usePathname();
  const { language, setLanguage, tr } = useLanguage();
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isUniversity, setIsUniversity] = useState(false);
  const [isOnboarded, setIsOnboarded] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!supabase) {
      setSignedIn(false);
      return;
    }
    let active = true;

    async function syncProfile(userId: string | undefined) {
      if (!userId) {
        if (active) {
          setIsAdmin(false);
          setIsUniversity(false);
          setIsOnboarded(false);
        }
        return;
      }
      const { data } = await supabase!
        .from("profiles")
        .select("role,stage,onboarding_completed")
        .eq("id", userId)
        .maybeSingle();
      if (!active) return;
      setIsAdmin(data?.role === "admin");
      setIsUniversity(Boolean(data?.onboarding_completed && data?.stage === "university"));
      setIsOnboarded(Boolean(data?.onboarding_completed && data?.stage));
    }

    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setSignedIn(Boolean(data.session));
      void syncProfile(data.session?.user.id);
    });
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setSignedIn(Boolean(session));
      void syncProfile(session?.user.id);
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!drawerOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setDrawerOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [drawerOpen]);

  const visibleItems = useMemo(
    () =>
      signedInItems.filter(
        (item) =>
          (!item.universityOnly || isUniversity) &&
          (!item.onboardedOnly || isOnboarded) &&
          (!item.adminOnly || isAdmin),
      ),
    [isAdmin, isOnboarded, isUniversity],
  );

  function isActive(href: string) {
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  return (
    <>
      <div className="flex items-center gap-2">
        <nav aria-label={tr("التنقل الرئيسي", "Main navigation")} className="hidden items-center gap-1 font-bold lg:flex">
          {signedIn ? (
            <>
              {visibleItems.slice(0, 4).map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={isActive(item.href) ? "page" : undefined}
                  className={`inline-flex min-h-11 items-center rounded-xl px-3 py-2 transition hover:bg-violet-50 ${
                    isActive(item.href) ? "bg-violet-100 text-violet-900" : ""
                  }`}
                >
                  {tr(item.labelAr, item.labelEn)}
                </Link>
              ))}
              <LogoutButton className="inline-flex min-h-11 items-center rounded-xl px-3 py-2 hover:bg-violet-50" />
            </>
          ) : (
            <>
              <Link href="/login" className="inline-flex min-h-11 items-center rounded-xl px-3 py-2 hover:bg-violet-50">
                تسجيل الدخول
              </Link>
              <Link
                href="/signup"
                className="inline-flex min-h-11 items-center rounded-xl bg-violet-700 px-4 py-2 text-white hover:bg-violet-800"
              >
                إنشاء حساب
              </Link>
            </>
          )}
        </nav>

        <button
          type="button"
          aria-label={tr("فتح القائمة", "Open menu")}
          aria-expanded={drawerOpen}
          aria-controls="summ-mobile-drawer"
          onClick={() => setDrawerOpen(true)}
          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-violet-200 bg-white text-violet-900 shadow-sm transition hover:bg-violet-50"
        >
          <span aria-hidden="true" className="grid gap-1.5">
            <span className="block h-0.5 w-6 rounded bg-current" />
            <span className="block h-0.5 w-6 rounded bg-current" />
            <span className="block h-0.5 w-6 rounded bg-current" />
          </span>
        </button>
      </div>

      {mounted &&
        drawerOpen &&
        createPortal(
          <div className="fixed inset-0 z-50" role="presentation">
          <button
            type="button"
            aria-label={tr("إغلاق القائمة", "Close menu")}
            className="summ-backdrop-enter absolute inset-0 h-full w-full bg-slate-950/50"
            onClick={() => setDrawerOpen(false)}
          />
          <aside
            id="summ-mobile-drawer"
            aria-label={tr("قائمة SUMM", "SUMM menu")}
            className="summ-drawer-enter absolute inset-y-0 start-0 flex w-[min(86vw,320px)] max-w-full flex-col overflow-y-auto bg-white p-4 shadow-2xl [padding-bottom:calc(1rem+env(safe-area-inset-bottom))] [padding-top:calc(1rem+env(safe-area-inset-top))]"
          >
            <div className="flex items-center justify-between gap-3">
              <span className="text-xl font-extrabold text-violet-800">SUMM</span>
              <button
                type="button"
                aria-label={tr("إغلاق القائمة", "Close menu")}
                onClick={() => setDrawerOpen(false)}
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-slate-200 text-2xl leading-none"
              >
                ×
              </button>
            </div>

            {signedIn ? (
              <>
                <nav aria-label={tr("أقسام حسابي", "My account sections")} className="mt-4 grid gap-2">
                  {visibleItems.map((item) => (
                    <Link
                      key={item.href}
                      href={item.href}
                      aria-current={isActive(item.href) ? "page" : undefined}
                      className={`flex min-h-11 items-center gap-2.5 rounded-full px-3.5 py-2 text-[15px] font-bold transition ${
                        isActive(item.href)
                          ? "bg-violet-700 text-white"
                          : "bg-slate-50 text-slate-800 hover:bg-violet-50"
                      }`}
                    >
                      <span aria-hidden="true" className="w-6 text-center text-xl leading-none">
                        {item.icon}
                      </span>
                      <span className="min-w-0 break-words">{tr(item.labelAr, item.labelEn)}</span>
                    </Link>
                  ))}
                </nav>
                <div className="mt-auto pt-6">
                  <LogoutButton className="flex min-h-11 w-full items-center justify-center rounded-full text-[15px] border border-violet-700 px-4 py-3" />
                </div>
              </>
            ) : (
              <nav aria-label={tr("الدخول إلى SUMM", "Access SUMM")} className="mt-4 grid gap-2">
                <Link href="/dashboard" className="flex min-h-11 items-center rounded-full text-[15px] bg-slate-50 px-4 py-3 font-bold">
                  {tr("فرصي", "My opportunities")}
                </Link>
                <Link href="/assistant" className="flex min-h-11 items-center rounded-full text-[15px] bg-slate-50 px-4 py-3 font-bold">
                  {tr("بوصلة", "Bousala")}
                </Link>
                <Link href="/login" className="flex min-h-11 items-center rounded-full text-[15px] border border-violet-700 px-4 py-3 font-bold text-violet-800">
                  {tr("تسجيل الدخول", "Log in")}
                </Link>
                <Link href="/signup" className="flex min-h-11 items-center rounded-full text-[15px] bg-violet-700 px-4 py-3 font-bold text-white">
                  {tr("إنشاء حساب", "Create account")}
                </Link>
              </nav>
            )}
            <section aria-label="Language" className="mt-5 border-t border-slate-100 pt-4">
              <h2 className="px-1 text-sm font-extrabold text-slate-500">Language</h2>
              <div className="mt-2 grid grid-cols-2 gap-2" role="group" aria-label="Language">
                <button
                  type="button"
                  aria-pressed={language === "ar"}
                  onClick={() => setLanguage("ar")}
                  className={`min-h-11 rounded-full border px-3 py-2 text-[15px] font-bold ${language === "ar" ? "border-violet-700 bg-violet-700 text-white" : "border-slate-200 bg-white text-slate-800"}`}
                >
                  العربية
                </button>
                <button
                  type="button"
                  aria-pressed={language === "en"}
                  onClick={() => setLanguage("en")}
                  className={`min-h-11 rounded-full border px-3 py-2 text-[15px] font-bold ${language === "en" ? "border-violet-700 bg-violet-700 text-white" : "border-slate-200 bg-white text-slate-800"}`}
                >
                  English
                </button>
              </div>
            </section>
          </aside>
          </div>,
          document.body,
        )}

      {mounted &&
        createPortal(
          <nav
            aria-label={tr("التنقل السفلي", "Bottom navigation")}
        className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 shadow-[0_-8px_30px_rgba(15,23,42,0.08)] backdrop-blur lg:hidden [padding-bottom:env(safe-area-inset-bottom)]"
      >
        <div className="mx-auto grid max-w-xl grid-cols-4 px-1">
          {(signedIn
            ? bottomItems
            : [
                { href: "/dashboard", labelAr: "فرصي", labelEn: "My opportunities", icon: "◈" },
                { href: "/assistant", labelAr: "بوصلة", labelEn: "Bousala", icon: "◎" },
                { href: "/login", labelAr: "دخول", labelEn: "Log in", icon: "↪" },
                { href: "/signup", labelAr: "حساب جديد", labelEn: "Sign up", icon: "+" },
              ]
          ).map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isActive(item.href) ? "page" : undefined}
              className={`relative flex min-h-14 min-w-0 flex-col items-center justify-center gap-0.5 px-1 py-2 text-center text-xs font-bold leading-4 after:absolute after:top-1 after:h-1 after:rounded-full after:bg-violet-700 after:transition-all ${
                isActive(item.href) ? "text-violet-800 after:w-6 after:opacity-100" : "text-slate-600 after:w-0 after:opacity-0"
              }`}
            >
              <span aria-hidden="true" className="text-xl leading-none">
                {item.icon}
              </span>
              <span className="max-w-full break-words">{tr(item.labelAr, item.labelEn)}</span>
            </Link>
          ))}
            </div>
          </nav>,
          document.body,
        )}
    </>
  );
}
