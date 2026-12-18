"use client";

import { useState } from "react";
import { useLanguage } from "@/lib/i18n";

/**
 * «شارك SUMM»: Web Share API where available, copy-link fallback
 * elsewhere. Shares the site origin only — never user data.
 */
export function ShareSummButton({ className = "" }: { className?: string }) {
  const { tr } = useLanguage();
  const [feedback, setFeedback] = useState("");

  async function share() {
    const url =
      typeof window !== "undefined"
        ? window.location.origin
        : "https://summ-rose.vercel.app";
    const text = tr(
      "جرّب SUMM: فرص ومنح وتدريبات مجانية مناسبة لمرحلتك وصفك بالظبط.",
      "Try SUMM: free opportunities, scholarships, and training matched exactly to your stage and grade.",
    );
    try {
      if (navigator.share) {
        await navigator.share({ title: "SUMM", text, url });
        return;
      }
      throw new Error("share-unavailable");
    } catch (error) {
      // User dismissed the share sheet: stay silent.
      if (error instanceof DOMException && error.name === "AbortError") return;
      try {
        await navigator.clipboard.writeText(`${text}\n${url}`);
        setFeedback(tr("اتنسخ رابط الدعوة ✓", "Invite link copied ✓"));
      } catch {
        setFeedback(url);
      }
      window.setTimeout(() => setFeedback(""), 4000);
    }
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={share}
        className={`inline-flex min-h-11 items-center gap-2 rounded-full border border-teal-600 bg-white px-4 py-2 text-sm font-bold text-teal-800 transition hover:bg-teal-50 ${className}`}
      >
        <span aria-hidden="true">↗</span>
        {tr("شارك SUMM", "Share SUMM")}
      </button>
      {feedback && (
        <span role="status" className="text-sm font-bold text-teal-800">
          {feedback}
        </span>
      )}
    </span>
  );
}
