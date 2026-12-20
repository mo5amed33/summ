"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  applyValidationMessage,
  clearValidationMessage,
} from "@/lib/validation";

export type Language = "ar" | "en";

type LanguageContextValue = {
  language: Language;
  locale: "ar-EG" | "en-US";
  dir: "rtl" | "ltr";
  setLanguage: (language: Language) => void;
  tr: (arabic: string, english: string) => string;
};

const STORAGE_KEY = "summ-language";
const LanguageContext = createContext<LanguageContextValue>({
  language: "ar",
  locale: "ar-EG",
  dir: "rtl",
  setLanguage: () => undefined,
  tr: (arabic) => arabic,
});

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<Language>("ar");

  useEffect(() => {
    // The pre-paint script in app/layout.tsx already applied the saved
    // language to <html lang/dir>; adopt it so state and DOM agree.
    const fromDocument = document.documentElement.lang;
    if (fromDocument === "en" || fromDocument === "ar") {
      setLanguageState(fromDocument);
      return;
    }
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === "en" || saved === "ar") setLanguageState(saved);
    } catch {
      // Blocked storage (private mode): Arabic default still applies.
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = language === "ar" ? "rtl" : "ltr";
  }, [language]);

  // Native validation bubbles follow the browser language, not the
  // page's; replace them with Arabic/English matching the UI language
  // for every form (auth, onboarding, workspace, admin) at once.
  useEffect(() => {
    const onInvalid = (event: Event) =>
      applyValidationMessage(event.target, language);
    const onEdit = (event: Event) => clearValidationMessage(event.target);
    document.addEventListener("invalid", onInvalid, true);
    document.addEventListener("input", onEdit, true);
    document.addEventListener("change", onEdit, true);
    return () => {
      document.removeEventListener("invalid", onInvalid, true);
      document.removeEventListener("input", onEdit, true);
      document.removeEventListener("change", onEdit, true);
    };
  }, [language]);

  const setLanguage = useCallback((next: Language) => {
    setLanguageState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Blocked storage: language still applies for this visit.
    }
  }, []);

  const value = useMemo<LanguageContextValue>(
    () => ({
      language,
      locale: language === "ar" ? "ar-EG" : "en-US",
      dir: language === "ar" ? "rtl" : "ltr",
      setLanguage,
      tr: (arabic, english) => (language === "ar" ? arabic : english),
    }),
    [language, setLanguage],
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  return useContext(LanguageContext);
}
