"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { SummMark } from "@/components/summ-logo";
import { supabase } from "@/lib/supabase";

/**
 * Small floating SUMM Assistant logo button. Sits just above the mobile
 * bottom navigation (safe-area aware), hides on the assistant page
 * itself, and also hides while the homepage hero video card is on
 * screen so it never covers the video or its caption. Page footers keep
 * enough bottom padding for content to scroll clear of it.
 */
export function AssistantFab() {
  const pathname = usePathname();
  const { tr } = useLanguage();
  const [heroVisible, setHeroVisible] = useState(false);
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    void supabase.auth.getSession().then(({ data }) => {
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

  useEffect(() => {
    const hero = document.querySelector("[data-summ-hero-video]");
    if (!hero || typeof IntersectionObserver === "undefined") {
      setHeroVisible(false);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => setHeroVisible(entries.some((entry) => entry.isIntersecting)),
      { threshold: 0.15 },
    );
    observer.observe(hero);
    return () => observer.disconnect();
  }, [pathname]);

  if (!signedIn) return null;
  if (pathname === "/assistant" || pathname.startsWith("/assistant/")) {
    return null;
  }
  const label = tr("مساعد SUMM", "SUMM Assistant");
  return (
    <Link
      href="/assistant"
      aria-label={label}
      title={label}
      aria-hidden={heroVisible || undefined}
      tabIndex={heroVisible ? -1 : undefined}
      className={`fixed end-3 z-40 inline-flex h-11 w-11 items-center justify-center rounded-full border border-violet-200 bg-white shadow-lg shadow-violet-700/25 transition duration-200 [bottom:calc(5.75rem+env(safe-area-inset-bottom))] sm:end-4 lg:[bottom:calc(1.5rem+env(safe-area-inset-bottom))] ${
        heroVisible
          ? "pointer-events-none translate-y-2 opacity-0"
          : "translate-y-0 opacity-100"
      }`}
    >
      <SummMark className="h-7 w-7" />
      <span className="sr-only">{label}</span>
    </Link>
  );
}
