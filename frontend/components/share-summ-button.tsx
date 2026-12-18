"use client";

import { useState } from "react";
import { useLanguage } from "@/lib/i18n";

/**
 * «شارك SUMM» — drawer-menu only (Mohamed asked to keep it off the
 * homepage). Web Share API with a copy-link fallback; shares the site
 * origin only, never any user data.
 */
export function ShareSummButton() {
  const { tr } = useLanguage();
  const [copied, setCopied] = useState(false);

  async function share() {
    const url = window.location.origin;
    const title = "SUMM";
    const text = tr(
      "فرص ومنح وتدريبات مجانية مناسبة لمرحلتك وصفك على SUMM",
      "Free scholarships, trainings, and competitions matched to your stage and grade on SUMM",
    );
    if (navigator.share) {
      try {
        await navigator.share({ title, text, url });
        return;
      } catch {
        // Share sheet dismissed — stay silent.
        return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // Clipboard unavailable; nothing else sensible to do here.
    }
  }

  return (
    <button
      type="button"
      onClick={() => void share()}
      className="flex min-h-11 w-full items-center gap-2.5 rounded-full bg-slate-50 px-3.5 py-2 text-start text-[15px] font-bold text-slate-800 transition hover:bg-violet-50"
    >
      <span aria-hidden="true" className="w-6 text-center text-xl leading-none">↗</span>
      <span className="min-w-0 break-words">
        {copied ? tr("اتنسخ رابط الدعوة ✓", "Invite link copied ✓") : tr("شارك SUMM", "Share SUMM")}
      </span>
    </button>
  );
}
