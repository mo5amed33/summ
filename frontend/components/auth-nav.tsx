"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { LogoutButton } from "@/components/logout-button";
import { ShareSummButton } from "@/components/share-summ-button";
import { ThemeToggle } from "@/components/theme-toggle";
import { SummLogo, SummMark } from "@/components/summ-logo";
import { PastelIcon, type PastelIconName, type PastelTone } from "@/components/pastel-icon";

const navIcons: Record<string, {name: PastelIconName; tone: PastelTone}> = {
  profile:{name:"user",tone:"violet"}, dashboard:{name:"target",tone:"violet"}, assistant:{name:"sparkles",tone:"violet"}, search:{name:"search",tone:"sky"}, calendar:{name:"calendar",tone:"amber"}, notes:{name:"note",tone:"sky"}, deadlines:{name:"clock",tone:"rose"}, courses:{name:"book",tone:"emerald"}, "university-apps":{name:"apps",tone:"teal"}, "ministry-apps":{name:"building",tone:"sky"}, stories:{name:"heart",tone:"rose"}, settings:{name:"settings",tone:"violet"}, "stage-change":{name:"shield",tone:"amber"}, admin:{name:"layout",tone:"violet"},
};
import { supabase } from "@/lib/supabase";
import { useLanguage } from "@/lib/i18n";
import { normalizeFooterSettings } from "@/lib/site-settings";
import {
  bottomNavigationItemIds,
  defaultHeaderItemIds,
  filterNavigationItems,
  maxHeaderItems,
  normalizeHeaderItemIds,
  type NavigationContext,
  type NavigationItem,
  type NavigationItemId,
} from "@/lib/navigation";

export function AuthNav() {
  const pathname = usePathname();
  const { language, setLanguage, tr } = useLanguage();
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isUniversity, setIsUniversity] = useState(false);
  const [isOnboarded, setIsOnboarded] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [contactOpen, setContactOpen] = useState(false);
  const [contact, setContact] = useState({
    whatsapp: "https://wa.me/201024929170",
    email: "mohamedawadallah563@gmail.com",
  });
  const [mounted, setMounted] = useState(false);
  // Admin-chosen desktop header order (site_settings key "header"). Starts
  // from the bundled default so the header is correct before the fetch, and
  // stays on it when the table/row does not exist yet or the read fails.
  const [headerItemIds, setHeaderItemIds] = useState<readonly NavigationItemId[]>(
    defaultHeaderItemIds,
  );

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    supabase
      .from("site_settings")
      .select("value")
      .eq("key", "header")
      .maybeSingle()
      .then(({ data, error }) => {
        if (!active || error || !data) return;
        const normalized = normalizeHeaderItemIds(data.value);
        if (normalized) setHeaderItemIds(normalized);
      });
    supabase
      .from("site_settings")
      .select("value")
      .eq("key", "footer")
      .maybeSingle()
      .then(({ data, error }) => {
        if (!active || error || !data) return;
        const footer = normalizeFooterSettings(data.value);
        setContact({ whatsapp: footer.whatsapp, email: footer.email });
      });
    return () => {
      active = false;
    };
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

  const context = useMemo<NavigationContext>(
    () => ({
      signedIn: Boolean(signedIn),
      isAdmin,
      isUniversity,
      isOnboarded,
    }),
    [signedIn, isAdmin, isUniversity, isOnboarded],
  );

  // Drawer: full catalog in catalog order, filtered for this user. For a
  // guest this yields only the guest-visible entry points. Profile is
  // always the FIRST drawer item; for an admin, Admin follows it (it is
  // last in the catalog, which buried it below every student section).
  const drawerItems = useMemo(() => {
    const items = filterNavigationItems(context);
    const rank = (item: NavigationItem) =>
      item.id === "profile" ? 0 : item.id === "admin" ? 1 : 2;
    return [...items].sort((a, b) => rank(a) - rank(b));
  }, [context]);
  // Desktop header: the saved order (max 5), still filtered for this user.
  const headerItems = useMemo(
    () => filterNavigationItems(context, headerItemIds).slice(0, maxHeaderItems),
    [context, headerItemIds],
  );
  const bottomItems = useMemo(
    () =>
      filterNavigationItems(
        { ...context, signedIn: true, isOnboarded: true, isUniversity: true },
        bottomNavigationItemIds,
        { includeMenuHidden: true },
      ),
    [context],
  );

  function isActive(href: string) {
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  function drawerLink(item: NavigationItem) {
    return (
      <Link
        key={item.id}
        href={item.href}
        aria-current={isActive(item.href) ? "page" : undefined}
        className={`flex min-h-11 items-center gap-2.5 rounded-2xl border px-2.5 py-1.5 text-[15px] font-bold transition ${
          isActive(item.href)
            ? "border-violet-200 bg-violet-50 text-violet-900"
            : "border-slate-100 bg-white text-slate-800 hover:bg-violet-50"
        }`}
      >
        {item.id === "assistant" ? (
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-violet-100"><SummMark className="h-5 w-5" /></span>
        ) : (
          <PastelIcon name={navIcons[item.id]?.name ?? "apps"} tone={navIcons[item.id]?.tone} />
        )}
        <span className="min-w-0 break-words">{tr(item.labelAr, item.labelEn)}</span>
      </Link>
    );
  }

  const contactSection = (
    <section aria-label={tr("تواصل معنا", "Contact us")} className="mt-5 border-t border-slate-100 pt-4">
      <button
        type="button"
        aria-expanded={contactOpen}
        onClick={() => setContactOpen((open) => !open)}
        className="flex min-h-11 w-full items-center justify-between gap-2 rounded-full bg-slate-50 px-3.5 py-2 text-[15px] font-bold text-slate-800 transition hover:bg-violet-50"
      >
        <span>{tr("تواصل معنا", "Contact us")}</span>
        <span aria-hidden="true">{contactOpen ? "▴" : "▾"}</span>
      </button>
      {contactOpen && (
        <div className="mt-2 grid gap-2">
          {contact.whatsapp && (
            <a
              href={contact.whatsapp}
              target="_blank"
              rel="noreferrer"
              className="flex min-h-11 items-center gap-2.5 rounded-full border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-[15px] font-bold text-emerald-900"
            >
              <span aria-hidden="true" className="w-6 text-center text-xl leading-none">☎</span>
              {tr("واتساب", "WhatsApp")}
            </a>
          )}
          {contact.email && (
            <a
              href={`mailto:${contact.email}`}
              className="flex min-h-11 min-w-0 items-center gap-2.5 rounded-full border border-violet-200 bg-violet-50 px-3.5 py-2 text-[15px] font-bold text-violet-900"
            >
              <span aria-hidden="true" className="w-6 shrink-0 text-center text-xl leading-none">✉</span>
              <span className="min-w-0 break-all" dir="ltr">{contact.email}</span>
            </a>
          )}
        </div>
      )}
    </section>
  );

  const languageSection = (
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
  );

  return (
    <>
      <div className="flex items-center gap-2">
        {/* Desktop header items only; on mobile the header is logo + theme
            toggle + hamburger, and navigation lives in the drawer/bottom nav. */}
        <nav aria-label={tr("التنقل الرئيسي", "Main navigation")} className="hidden items-center gap-1 font-bold lg:flex">
          {signedIn === true &&
            headerItems.map((item) => (
              <Link
                key={item.id}
                href={item.href}
                aria-current={isActive(item.href) ? "page" : undefined}
                className={`inline-flex min-h-11 items-center rounded-xl px-3 py-2 transition hover:bg-violet-50 ${
                  isActive(item.href) ? "bg-violet-100 text-violet-900" : ""
                }`}
              >
                {tr(item.labelAr, item.labelEn)}
              </Link>
            ))}
          {signedIn === false && (
            <>
              <Link href="/login" className="inline-flex min-h-11 items-center rounded-xl px-3 py-2 hover:bg-violet-50">
                {tr("تسجيل الدخول", "Log in")}
              </Link>
              <Link
                href="/signup"
                className="inline-flex min-h-11 items-center rounded-xl bg-violet-700 px-4 py-2 text-white hover:bg-violet-800"
              >
                {tr("إنشاء حساب", "Create account")}
              </Link>
            </>
          )}
        </nav>

        <ThemeToggle />

        <button
          type="button"
          aria-label={tr("فتح القائمة", "Open menu")}
          aria-expanded={drawerOpen}
          aria-controls="summ-mobile-drawer"
          onClick={() => setDrawerOpen(true)}
          className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl border border-violet-200 bg-white text-violet-900 shadow-sm transition hover:bg-violet-50"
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
              <SummLogo className="text-violet-800" />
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
                  {drawerItems.map(drawerLink)}
                </nav>
                <div className="mt-2">
                  <ShareSummButton />
                </div>
                {contactSection}
                {languageSection}
                <div className="mt-auto pt-6">
                  <div className="flex items-center gap-2 rounded-full border-2 border-red-300 bg-red-50 px-4">
                    <span aria-hidden="true" className="text-lg leading-none text-red-700">
                      ⏻
                    </span>
                    <LogoutButton className="flex min-h-12 flex-1 items-center justify-center text-[15px] [color:var(--danger)_!important]" />
                  </div>
                </div>
              </>
            ) : (
              <>
                <nav aria-label={tr("الدخول إلى SUMM", "Access SUMM")} className="mt-4 grid gap-2">
                  {drawerItems.map(drawerLink)}
                  <Link href="/login" className="flex min-h-11 items-center rounded-full text-[15px] border border-violet-700 px-4 py-3 font-bold text-violet-800">
                    {tr("تسجيل الدخول", "Log in")}
                  </Link>
                  <Link href="/signup" className="flex min-h-11 items-center rounded-full text-[15px] bg-violet-700 px-4 py-3 font-bold text-white">
                    {tr("إنشاء حساب", "Create account")}
                  </Link>
                </nav>
                <div className="mt-2">
                  <ShareSummButton />
                </div>
                {contactSection}
                {languageSection}
              </>
            )}
          </aside>
          </div>,
          document.body,
        )}

      {mounted &&
        signedIn === true &&
        createPortal(
          <nav
            aria-label={tr("التنقل السفلي", "Bottom navigation")}
        className="summ-bottom-nav fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 shadow-[0_-8px_30px_rgba(15,23,42,0.08)] backdrop-blur lg:hidden [padding-bottom:env(safe-area-inset-bottom)]"
      >
        <div className="mx-auto grid max-w-xl grid-cols-5 px-1">
          {bottomItems.map((item) => (
            <Link
              key={item.id}
              href={item.href}
              aria-current={isActive(item.href) ? "page" : undefined}
              className={`relative flex min-h-14 min-w-0 flex-col items-center justify-center gap-0.5 px-1 py-2 text-center text-xs font-bold leading-4 after:absolute after:top-1 after:h-1 after:rounded-full after:bg-violet-700 after:transition-all ${
                isActive(item.href) ? "text-violet-800 after:w-6 after:opacity-100" : "text-slate-600 after:w-0 after:opacity-0"
              }`}
            >
              {item.id === "assistant" ? (
                <span className={`flex h-8 w-8 items-center justify-center rounded-[10px] ${isActive(item.href) ? "bg-violet-100" : "bg-slate-100"}`}><SummMark className="h-[18px] w-[18px]" /></span>
              ) : (
                <PastelIcon size="sm" name={navIcons[item.id]?.name ?? "apps"} tone={isActive(item.href) ? navIcons[item.id]?.tone : "sky"} />
              )}
              <span className="max-w-full break-words">
                {tr(item.shortLabelAr ?? item.labelAr, item.shortLabelEn ?? item.labelEn)}
              </span>
            </Link>
          ))}
            </div>
          </nav>,
          document.body,
        )}
    </>
  );
}
