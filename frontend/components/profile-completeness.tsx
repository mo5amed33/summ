"use client";

import { useLanguage } from "@/lib/i18n";
import { clampProfileCompleteness } from "@/lib/profile-completeness";

/**
 * Shared profile-completeness bar (profile page + Settings).
 * The percent is isolated in a <bdi dir="ltr"> so it never renders as
 * "%73" inside the Arabic RTL sentence, and the bar is a real
 * progressbar for assistive tech instead of a bare aria-label.
 */
export function ProfileCompletenessBar({
  value,
  className = "",
}: {
  value: number;
  className?: string;
}) {
  const { tr } = useLanguage();
  const percent = clampProfileCompleteness(value);
  const label = tr("اكتمال الملف", "Profile completeness");
  return (
    <div className={className}>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        aria-valuetext={`${percent}%`}
        className="h-2 overflow-hidden rounded-full bg-slate-100"
      >
        <div
          className="h-full bg-teal-500 transition-all"
          style={{ width: `${percent}%` }}
        />
      </div>
      <p className="mt-0.5 text-[12px] font-bold text-slate-500">
        {label}{" "}
        <bdi dir="ltr" className="tabular-nums">
          {percent}%
        </bdi>
      </p>
    </div>
  );
}
