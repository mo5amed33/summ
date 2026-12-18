"use client";

import { useId, useState, type ReactNode } from "react";
import { useLanguage } from "@/lib/i18n";
import { PastelIcon, type PastelIconName, type PastelTone } from "@/components/pastel-icon";

/**
 * Compact collapsible block with an arrow toggle, so long sections
 * (goals, badges, filter chips) don't fill the phone screen.
 * Starts collapsed unless `defaultOpen` is set.
 */
export function CollapsibleSection({
  title,
  badge,
  icon,
  tone,
  defaultOpen = false,
  open: controlledOpen,
  onOpenChange,
  id,
  className = "",
  children,
}: {
  title: string;
  badge?: string;
  icon?: PastelIconName;
  tone?: PastelTone;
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
    <section id={id} className={`mt-2 scroll-mt-20 rounded-2xl border border-slate-200 bg-white shadow-sm ${className}`}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={`${title} — ${open ? tr("اطوِ القسم", "Collapse section") : tr("افتح القسم", "Expand section")}`}
        onClick={() => setOpen((value) => !value)}
        className="flex min-h-11 w-full items-center justify-between gap-2.5 px-2.5 py-1.5 text-start"
      >
        <span className="flex min-w-0 items-center gap-2.5">
          {icon && <PastelIcon name={icon} tone={tone} />}
          <span className="truncate text-[15px] font-extrabold">{title}</span>
          {badge && (
            <span className="shrink-0 rounded-full bg-violet-600 px-2 py-0.5 text-[12px] font-extrabold text-white">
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
        <div id={panelId} className="px-2.5 pb-2.5">
          {children}
        </div>
      )}
    </section>
  );
}
