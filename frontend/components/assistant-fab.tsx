"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLanguage } from "@/lib/i18n";

/**
 * Small floating SUMM Assistant logo button. Sits above the mobile bottom
 * navigation (safe-area aware) and hides on the assistant page itself.
 */
export function AssistantFab() {
  const pathname = usePathname();
  const { tr } = useLanguage();
  if (pathname === "/assistant" || pathname.startsWith("/assistant/")) {
    return null;
  }
  const label = tr("مساعد SUMM", "SUMM Assistant");
  return (
    <Link
      href="/assistant"
      aria-label={label}
      title={label}
      className="fixed end-4 z-40 inline-flex h-12 w-12 items-center justify-center rounded-full border border-violet-700 bg-violet-700 text-white shadow-lg shadow-violet-700/30 [bottom:calc(5.75rem+env(safe-area-inset-bottom))] lg:[bottom:calc(1.5rem+env(safe-area-inset-bottom))]"
    >
      <span aria-hidden="true" className="text-[22px] font-extrabold leading-none">
        ◎
      </span>
      <span className="sr-only">{label}</span>
    </Link>
  );
}
