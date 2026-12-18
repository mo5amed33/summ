"use client";

import { useId, useState, type ReactNode } from "react";
import { useLanguage } from "@/lib/i18n";

/**
 * Compact collapsible block with an arrow toggle, so long sections
 * (goals, badges, filter chips) don't fill the phone screen.
 * Starts collapsed unless `defaultOpen` is set.
 */
export function CollapsibleSection({
  title,
  badge,
  defaultOpen = false,
  open: controlledOpen,
  onOpenChange,
  id,
  className = "",
  children,
}: {
  title: string;
  badge?: string;
  defaultOpen?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  id?: string;
  className?: string;
  children: ReactNode;
}) {
  const { tr } = useLanguage();
  const [internalOpen, setInternalOpen] = useState(defaultOpen);
  const open = controlledOpen ?? internalOpen;
  const setOpen = (updater: (value: boolean) => boolean) => {
    const next = updater(open);
    setInternalOpen(next);
    onOpenChange?.(next);
  };
  const panelId = useId();
  return (
    <section id={id} className={`mt-3 scroll-mt-20 rounded-[20px] border border-slate-200 bg-white shadow-sm ${className}`}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={`${title} — ${open ? tr("اطوِ القسم", "Collapse section") : tr("افتح القسم", "Expand section")}`}
        onClick={() => setOpen((value) => !value)}
        className="flex min-h-12 w-full items-center justify-between gap-2 px-4 py-2.5 text-start"
      >
        <span className="flex min-w-0 items-center gap-2">
          <span className="truncate text-base font-extrabold">{title}</span>
          {badge && (
            <span className="shrink-0 rounded-full bg-violet-100 px-2.5 py-0.5 text-[13px] font-bold text-violet-900">
              {badge}
            </span>
          )}
        </span>
        <span
          aria-hidden="true"
          className={`shrink-0 text-lg leading-none text-violet-700 transition-transform ${open ? "rotate-180" : ""}`}
        >
          ▾
        </span>
      </button>
      {open && (
        <div id={panelId} className="px-4 pb-4">
          {children}
        </div>
      )}
    </section>
  );
}
