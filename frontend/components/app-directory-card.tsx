"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { secondaryButtonClass } from "@/components/workspace-ui";
import { isHttpUrl } from "@/lib/links";

/**
 * Compact directory card shared by ministry apps and university apps.
 * The card itself stays small (name + one-line brief + save bookmark);
 * tapping it (or the three-dots button) opens a simple details sheet
 * with the platform link, account creation, registration steps,
 * requirements, and category. The save icon works without opening.
 */

/**
 * Real app icon from the app's own official domain (its /favicon.ico).
 * Store/source-only links are skipped; the card falls back to the app's
 * initial letter if the icon fails to load. No expiring/hotlinked URLs.
 */
export function officialFaviconUrl(
  ...urls: Array<string | null | undefined>
): string | null {
  for (const url of urls) {
    if (!url) continue;
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== "https:") continue;
      if (
        ["play.google.com", "apps.apple.com", "apple.co"].includes(parsed.hostname)
      ) {
        continue;
      }
      return `${parsed.origin}/favicon.ico`;
    } catch {
      continue;
    }
  }
  return null;
}

export type AppDirectoryLink = {
  href: string;
  label: string;
  primary?: boolean;
};

export type AppDirectoryCardProps = {
  name: string;
  brief: string;
  logoUrl?: string | null;
  saved: boolean;
  saveBusy?: boolean;
  onToggleSaved: () => void;
  saveLabel: string;
  removeSavedLabel: string;
  savingLabel: string;
  detailsLabel: string;
  closeLabel: string;
  /** Small chips shown inside the details sheet (category, pricing…). */
  badges?: ReactNode;
  /** Extra detail lines (provider, price note, last verified…). */
  detailLines?: ReactNode;
  description?: string | null;
  stepsTitle: string;
  steps?: string[];
  requirementsTitle: string;
  requirements?: string[];
  links: AppDirectoryLink[];
  animationDelayMs?: number;
};

function BookmarkIcon({ filled }: { filled: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-5 w-5"
    >
      <path d="M6 3.5h12V21l-6-4.2L6 21z" />
    </svg>
  );
}

function DotsIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor" className="h-5 w-5">
      <circle cx="12" cy="5" r="1.8" />
      <circle cx="12" cy="12" r="1.8" />
      <circle cx="12" cy="19" r="1.8" />
    </svg>
  );
}

export function AppDirectoryCard(props: AppDirectoryCardProps) {
  const [open, setOpen] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);
  useEffect(() => setLogoFailed(false), [props.logoUrl]);
  const showLogo = Boolean(props.logoUrl) && !logoFailed;
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const saveButton = (className: string) => (
    <button
      type="button"
      disabled={props.saveBusy}
      aria-pressed={props.saved}
      aria-label={props.saved ? props.removeSavedLabel : props.saveLabel}
      title={props.saved ? props.removeSavedLabel : props.saveLabel}
      onClick={(event) => {
        event.stopPropagation();
        props.onToggleSaved();
      }}
      className={className}
    >
      <BookmarkIcon filled={props.saved} />
    </button>
  );

  return (
    <>
      <div
        className="summ-enter flex min-w-0 items-center rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:border-violet-300"
        style={
          props.animationDelayMs
            ? { animationDelay: `${props.animationDelayMs}ms` }
            : undefined
        }
      >
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={`${props.detailsLabel}: ${props.name}`}
          className="summ-row min-w-0 flex-1 text-start"
        >
          {showLogo ? (
            // Admin-provided logos can live on arbitrary verified hosts.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={props.logoUrl as string}
              alt=""
              onError={() => setLogoFailed(true)}
              className="h-9 w-9 shrink-0 rounded-[10px] border border-slate-100 object-contain"
              loading="lazy"
              referrerPolicy="no-referrer"
              decoding="async"
            />
          ) : (
            <span
              aria-hidden="true"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-violet-100 text-[15px] font-extrabold text-violet-800"
            >
              {props.name.slice(0, 1)}
            </span>
          )}
          <span className="min-w-0 flex-1">
            <span className="summ-row-title block break-words [overflow-wrap:anywhere]">
              {props.name}
            </span>
            <span className="summ-row-sub mt-0.5 line-clamp-2 block break-words text-slate-600 [overflow-wrap:anywhere]">
              {props.brief}
            </span>
          </span>
        </button>
        <div className="flex shrink-0 items-center gap-0.5 pe-1.5">
          {saveButton(
            `inline-flex min-h-11 min-w-11 items-center justify-center rounded-full transition disabled:opacity-50 ${
              props.saved
                ? "text-violet-700"
                : "text-slate-400 hover:bg-violet-50 hover:text-violet-700"
            }`,
          )}
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-label={`${props.detailsLabel}: ${props.name}`}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full text-slate-400 transition hover:bg-violet-50 hover:text-violet-700"
          >
            <DotsIcon />
          </button>
        </div>
      </div>

      {open &&
        createPortal(
          <div className="fixed inset-0 z-[70] flex items-end justify-center p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:items-center sm:p-6">
            <button
              type="button"
              aria-label={props.closeLabel}
              onClick={() => setOpen(false)}
              className="absolute inset-0 bg-[#0b1730]/60 backdrop-blur-[2px]"
            />
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby={titleId}
              className="summ-enter relative max-h-[86dvh] w-full max-w-md overflow-y-auto rounded-[20px] border border-slate-200 bg-white p-4 shadow-2xl sm:p-5"
            >
              <div className="flex min-w-0 items-start gap-3">
                {showLogo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={props.logoUrl as string}
                    alt=""
                    onError={() => setLogoFailed(true)}
                    className="h-9 w-9 shrink-0 rounded-[10px] border border-slate-100 object-contain"
                    loading="lazy"
              referrerPolicy="no-referrer"
              decoding="async"
                  />
                ) : (
                  <span
                    aria-hidden="true"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-violet-100 text-[15px] font-extrabold text-violet-800"
                  >
                    {props.name.slice(0, 1)}
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <h2 id={titleId} className="break-words text-[15px] font-extrabold leading-5">
                    {props.name}
                  </h2>
                  <p className="mt-0.5 break-words text-sm leading-5 text-slate-600">
                    {props.brief}
                  </p>
                </div>
                <button
                  ref={closeRef}
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label={props.closeLabel}
                  className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full text-slate-500 transition hover:bg-slate-100"
                >
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    className="h-5 w-5"
                  >
                    <path d="M6 6l12 12M18 6L6 18" />
                  </svg>
                </button>
              </div>

              {props.badges}
              {props.detailLines}
              {props.description && (
                <p className="mt-3 break-words text-[15px] leading-6 text-slate-600">
                  {props.description}
                </p>
              )}

              {props.steps && props.steps.length > 0 && (
                <div className="mt-4">
                  <h3 className="text-sm font-black">{props.stepsTitle}</h3>
                  <ol className="mt-1.5 list-decimal space-y-1.5 ps-5 text-[15px] leading-6 text-slate-600">
                    {props.steps.map((step, index) => (
                      <li key={`step-${index}`} className="break-words">
                        {step}
                      </li>
                    ))}
                  </ol>
                </div>
              )}
              {props.requirements && props.requirements.length > 0 && (
                <div className="mt-4">
                  <h3 className="text-sm font-black">{props.requirementsTitle}</h3>
                  <ul className="mt-1.5 list-disc space-y-1 ps-5 text-[15px] leading-6 text-slate-600">
                    {props.requirements.map((requirement) => (
                      <li key={requirement} className="break-words">
                        {requirement}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="mt-4 flex flex-wrap gap-2">
                {props.links.filter((link) => isHttpUrl(link.href)).map((link) => (
                  <a
                    key={`${link.label}-${link.href}`}
                    href={link.href}
                    target="_blank"
                    rel="noreferrer"
                    className={
                      link.primary
                        ? "inline-flex min-h-11 items-center justify-center rounded-full bg-violet-700 px-4 py-2 text-center text-[15px] font-bold text-white transition hover:bg-violet-800"
                        : secondaryButtonClass
                    }
                  >
                    {link.label}
                  </a>
                ))}
                <button
                  type="button"
                  disabled={props.saveBusy}
                  aria-pressed={props.saved}
                  onClick={props.onToggleSaved}
                  className={`${secondaryButtonClass} inline-flex items-center gap-1.5 ${
                    props.saved ? "text-violet-700" : ""
                  }`}
                >
                  <BookmarkIcon filled={props.saved} />
                  {props.saveBusy
                    ? props.savingLabel
                    : props.saved
                      ? props.removeSavedLabel
                      : props.saveLabel}
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
