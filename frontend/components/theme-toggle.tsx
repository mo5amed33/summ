"use client";

import { useEffect, useState } from "react";
import { useLanguage } from "@/lib/i18n";

export const THEME_STORAGE_KEY = "summ-theme";

type Theme = "light" | "dark";

function applyTheme(theme: Theme) {
  document.documentElement.classList.toggle("dark", theme === "dark");
  document.documentElement.style.colorScheme = theme;
}

/**
 * Moon/sun toggle for the header. The initial theme is applied before first
 * paint by the inline script in `app/layout.tsx` (saved `summ-theme` choice,
 * otherwise `prefers-color-scheme`); this component only flips and persists
 * it. Both icons are rendered and CSS shows the right one based on
 * `html.dark`, so there is no hydration flash or mismatch.
 */
export function ThemeToggle() {
  const { tr } = useLanguage();
  const [dark, setDark] = useState<boolean | null>(null);

  useEffect(() => {
    setDark(document.documentElement.classList.contains("dark"));
    function onStorage(event: StorageEvent) {
      if (event.key !== THEME_STORAGE_KEY) return;
      const theme: Theme = event.newValue === "dark" ? "dark" : "light";
      applyTheme(theme);
      setDark(theme === "dark");
    }
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  function toggle() {
    const next: Theme = document.documentElement.classList.contains("dark")
      ? "light"
      : "dark";
    applyTheme(next);
    setDark(next === "dark");
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Private mode / blocked storage: the theme still applies for this visit.
    }
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={dark ?? undefined}
      aria-label={
        dark
          ? tr("تفعيل الوضع الفاتح", "Switch to light mode")
          : tr("تفعيل الوضع الليلي", "Switch to dark mode")
      }
      title={tr("الوضع الليلي", "Dark mode")}
      className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl border border-violet-200 bg-white text-violet-900 shadow-sm transition hover:bg-violet-50"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="summ-theme-icon-moon h-5 w-5"
      >
        <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" />
      </svg>
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="summ-theme-icon-sun h-5 w-5"
      >
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
      </svg>
    </button>
  );
}
