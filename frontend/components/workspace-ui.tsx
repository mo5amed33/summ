"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Card } from "@/components/ui/card";
import { useFocusTrap } from "@/components/use-focus-trap";
import { SummMark } from "@/components/summ-logo";
import { ensureProfile, getCurrentUser, type Profile } from "@/lib/profile";
import { isCompleteStudentProfile } from "@/lib/ministry-apps";
import { supabase } from "@/lib/supabase";

export const inputClass =
  "min-h-11 w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 text-base leading-6 outline-none transition focus:border-violet-600 focus:ring-4 focus:ring-violet-100";
export const labelClass = "grid min-w-0 gap-1 text-[13px] font-extrabold text-slate-600";
export const secondaryButtonClass =
  "inline-flex min-h-11 items-center justify-center rounded-full border border-violet-700 px-4 py-2 text-center font-bold text-violet-800 transition hover:bg-violet-50 disabled:cursor-not-allowed disabled:border-slate-300 disabled:bg-slate-100 disabled:text-slate-600 disabled:hover:bg-slate-100";
export const dangerButtonClass =
  "inline-flex min-h-11 items-center justify-center rounded-full border border-red-300 px-4 py-2 text-center font-bold text-red-700 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:border-slate-300 disabled:bg-slate-100 disabled:text-slate-600 disabled:hover:bg-slate-100";

export function useWorkspaceProfile() {
  const router = useRouter();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [profileError, setProfileError] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      if (!supabase) {
        if (active) {
          setProfileError("Supabase غير مضبوط بعد.");
          setLoadingProfile(false);
        }
        return;
      }
      try {
        const user = await getCurrentUser();
        if (!user) {
          router.replace("/login");
          return;
        }
        const loaded = await ensureProfile(user);
        if (!isCompleteStudentProfile(loaded)) {
          router.replace("/onboarding");
          return;
        }
        if (active) setProfile(loaded);
      } catch {
        if (active) setProfileError("تعذر تحميل حسابك الآن. حدّث الصفحة وحاول تاني.");
      } finally {
        if (active) setLoadingProfile(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [router]);

  return { profile, setProfile, loadingProfile, profileError };
}

export function WorkspaceHeader({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="summ-enter flex min-w-0 flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <div aria-hidden="true" className="mb-2 flex items-center gap-1.5">
          <span className="summ-float-soft block h-2.5 w-2.5 rounded-full bg-violet-600" />
          <span className="block h-2 w-7 rounded-full bg-violet-200" />
          <span className="block h-2.5 w-2.5 rotate-45 rounded-[3px] bg-amber-300" />
        </div>
        <h1 className="summ-page-title break-words">{title}</h1>
        <p className="mt-1 max-w-2xl text-[15px] leading-6 text-slate-600">{description}</p>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function StateCard({
  title,
  description,
  actionHref,
  actionLabel,
}: {
  title: string;
  description: string;
  actionHref?: string;
  actionLabel?: string;
}) {
  return (
    <Card className="mt-4 overflow-hidden p-4 sm:p-5">
      <div aria-hidden="true" className="mb-3 flex items-center gap-2">
        <span className="summ-float-soft flex h-9 w-9 items-center justify-center rounded-full bg-violet-100"><SummMark className="h-7 w-7" /></span>
        <span className="h-2 w-10 rounded-full bg-violet-100" />
        <span className="h-2 w-5 rounded-full bg-amber-200" />
      </div>
      <h2 className="text-lg font-extrabold sm:text-xl">{title}</h2>
      <p className="mt-2 leading-7 text-slate-600">{description}</p>
      {actionHref && actionLabel && (
        <Link href={actionHref} className={`${secondaryButtonClass} mt-4`}>
          {actionLabel}
        </Link>
      )}
    </Card>
  );
}

export function MessageBanner({ message, tone = "info" }: { message: string; tone?: "info" | "error" | "success" }) {
  if (!message) return null;
  const classes =
    tone === "error"
      ? "bg-red-50 text-red-900"
      : tone === "success"
        ? "bg-emerald-50 text-emerald-900"
        : "bg-amber-50 text-amber-900";
  return (
    <p role={tone === "error" ? "alert" : "status"} className={`mt-4 break-words rounded-2xl p-3.5 text-[15px] leading-6 ${classes}`}>
      {message}
    </p>
  );
}

export function ChoiceCards<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Array<{ value: T; label: string; hint?: string }>;
  onChange: (value: T) => void;
}) {
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1.5 text-[13px] font-extrabold text-slate-600">{label}</legend>
      <div className="grid grid-cols-2 gap-2 min-[430px]:grid-cols-4">
        {options.map((option) => {
          const selected = option.value === value;
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={selected}
              onClick={() => onChange(option.value)}
              className={`min-h-11 min-w-0 rounded-full border px-2.5 py-1.5 text-[13px] font-bold leading-4 transition ${
                selected
                  ? "border-violet-700 bg-violet-700 text-white"
                  : "border-slate-200 bg-white text-slate-800 hover:border-violet-400 hover:bg-violet-50"
              }`}
            >
              <span className="block break-words">{option.label}</span>
              {option.hint && <span className="block text-[11px] font-normal leading-4 opacity-80">{option.hint}</span>}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

export function ConfirmDeleteModal({
  open,
  title,
  description,
  cancelLabel,
  confirmLabel,
  busy = false,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  title: string;
  description: string;
  cancelLabel: string;
  confirmLabel: string;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const titleId = useId();
  const descriptionId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);

  // Focus trap (initial focus lands on Cancel, the first control),
  // Escape to cancel, and focus restore to the opener.
  useFocusTrap(open, dialogRef, () => {
    if (!busy) onCancel();
  });

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  if (!open) return null;

  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-end justify-center p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:items-center sm:p-6">
      <button
        type="button"
        tabIndex={-1}
        aria-hidden="true"
        disabled={busy}
        onClick={onCancel}
        className="absolute inset-0 bg-[#0b1730]/60 backdrop-blur-[2px]"
      />
      <div
        ref={dialogRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        className="summ-enter relative w-full max-w-md rounded-[20px] border border-[var(--border)] bg-[var(--surface)] p-5 text-[var(--ink)] shadow-2xl"
      >
        <div aria-hidden="true" className="mb-4 flex items-center gap-2">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--brand-soft)]">
            <SummMark className="h-8 w-8" />
          </span>
          <span className="h-2 w-10 rounded-full bg-violet-600" />
          <span className="h-2 w-5 rounded-full bg-teal-500" />
        </div>
        <h2 id={titleId} className="break-words text-xl font-extrabold leading-7">
          {title}
        </h2>
        <p id={descriptionId} className="mt-2 break-words text-[15px] leading-7 text-[var(--muted)]">
          {description}
        </p>
        <div className="mt-5 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="inline-flex min-h-12 items-center justify-center rounded-full border border-violet-700 px-4 py-2.5 font-extrabold text-violet-800 transition hover:bg-violet-50 focus:outline-none focus:ring-4 focus:ring-violet-100 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className="inline-flex min-h-12 items-center justify-center rounded-full bg-red-700 px-4 py-2.5 font-extrabold text-white transition hover:bg-red-800 focus:outline-none focus:ring-4 focus:ring-red-100 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
