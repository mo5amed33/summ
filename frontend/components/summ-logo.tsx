"use client";

import { useId } from "react";

/**
 * SUMM visual identity — direction A «مسار SUMM» (SUMM Path).
 *
 * The mark is a single rising S-shaped path that ends in a target dot:
 * the student's journey from discovering an opportunity to applying.
 * Violet (#5B3DF5) carries identity/primary actions, teal (#00A99D) the
 * interactive/goal end of the path. Orange stays reserved for deadline
 * warnings and never appears in the mark.
 */

export function SummMark({
  className = "h-9 w-9",
  label,
}: {
  className?: string;
  /** When set, the mark is exposed as an image with this accessible name.
   *  Without it the mark is decorative (the surrounding link/text names it). */
  label?: string;
}) {
  const gradientId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  return (
    <svg
      viewBox="0 0 48 48"
      className={className}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      focusable="false"
    >
      <defs>
        <linearGradient
          id={gradientId}
          x1="10"
          y1="40"
          x2="38"
          y2="8"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0" stopColor="#5B3DF5" />
          <stop offset="1" stopColor="#00A99D" />
        </linearGradient>
      </defs>
      {/* Rising S path */}
      <path
        d="M12 37c7.5 0 18-2.6 18-9.5C30 20.8 17.5 21.6 17.5 15c0-4.6 5-6.5 11-6.5"
        fill="none"
        stroke={`url(#${gradientId})`}
        strokeWidth="5"
        strokeLinecap="round"
      />
      {/* Start point */}
      <circle cx="12" cy="37" r="3" fill="#5B3DF5" />
      {/* Target / goal point at the end of the path */}
      <circle cx="36.5" cy="8.5" r="4.6" fill="none" stroke="#00A99D" strokeWidth="2.6" />
      <circle cx="36.5" cy="8.5" r="1.9" fill="#00A99D" />
    </svg>
  );
}

export function SummLogo({
  className = "",
  markClassName = "h-9 w-9",
  wordmarkClassName = "text-xl font-extrabold tracking-tight",
  wordmark = "SUMM",
}: {
  className?: string;
  markClassName?: string;
  wordmarkClassName?: string;
  /** Brand word shown next to the mark (footer brand name is admin-editable). */
  wordmark?: string;
}) {
  return (
    <span className={`inline-flex min-w-0 items-center gap-2 ${className}`}>
      <SummMark className={`${markClassName} shrink-0`} />
      <span className={`min-w-0 break-words ${wordmarkClassName}`}>{wordmark}</span>
    </span>
  );
}

/**
 * Lightweight decorative «path with progress points» strip linking the
 * platform areas (opportunities → courses → deadlines → assistant).
 * Purely visual: hidden from assistive tech, no numbers, no motion of its
 * own (the global reduced-motion rules cover the gentle float utility).
 */
export function SummPathStrip({ className = "" }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 320 36"
      preserveAspectRatio="none"
      className={className}
      fill="none"
    >
      <path
        d="M6 29C70 29 84 8 150 8c58 0 76 18 118 18 20 0 34-7 46-16"
        stroke="var(--brand)"
        strokeOpacity="0.35"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeDasharray="1 7"
      />
      <circle cx="6" cy="29" r="4" fill="#5B3DF5" />
      <circle cx="150" cy="8" r="4" fill="#00A99D" />
      <circle cx="268" cy="26" r="4" fill="#5B3DF5" />
      <circle cx="314" cy="10" r="5" fill="none" stroke="#00A99D" strokeWidth="2.4" />
      <circle cx="314" cy="10" r="2" fill="#00A99D" />
    </svg>
  );
}
