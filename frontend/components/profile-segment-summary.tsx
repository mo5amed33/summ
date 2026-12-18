"use client";

import Link from "next/link";
import { useLanguage } from "@/lib/i18n";
import { profileSegment, type Profile } from "@/lib/profile";
import {
  educationSystemOptions,
  gradeOptions,
  optionLabel,
  stageOptions,
  trackOptions,
  trackRequired,
} from "@/lib/taxonomy";

/**
 * Read-only view of the student's locked academic segment (stage / grade /
 * education system / track). These fields drive strict opportunity
 * isolation, so they are never editable here — changing them goes through
 * the admin-reviewed stage-change request only.
 */
export function ProfileSegmentSummary({
  profile,
  compact = false,
}: {
  profile: Profile | null;
  compact?: boolean;
}) {
  const { tr } = useLanguage();
  if (!profile) return null;

  const segment = profileSegment(profile);
  const rows: Array<{ label: string; value: string }> = [
    {
      label: tr("المرحلة", "Stage"),
      value: segment.stage
        ? optionLabel(stageOptions, segment.stage)
        : tr("غير مكتملة", "Not completed"),
    },
    {
      label: tr("الصف / السنة", "Grade / year"),
      value:
        segment.stage && segment.grade
          ? optionLabel(gradeOptions[segment.stage], segment.grade)
          : tr("غير مكتمل", "Not completed"),
    },
    {
      label: tr("نظام التعليم", "Education system"),
      value:
        segment.stage && segment.educationSystem
          ? optionLabel(
              educationSystemOptions[segment.stage],
              segment.educationSystem,
            )
          : tr("غير مكتمل", "Not completed"),
    },
  ];
  if (trackRequired(segment.stage)) {
    rows.push({
      label:
        segment.stage === "university"
          ? tr("الكلية / المجال", "Faculty / field")
          : tr("المسار / الشعبة", "Track"),
      value: segment.track
        ? optionLabel(trackOptions(segment), segment.track)
        : tr("غير مكتمل", "Not completed"),
    });
  }

  return (
    <div className="min-w-0">
      <dl
        className={`grid min-w-0 gap-2 ${
          compact ? "grid-cols-2 min-[560px]:grid-cols-4" : "sm:grid-cols-2"
        }`}
      >
        {rows.map((row) => (
          <div
            key={row.label}
            className="min-w-0 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5"
          >
            <dt className="text-[13px] font-extrabold text-slate-500">
              {row.label}
            </dt>
            <dd className="mt-0.5 break-words text-[15px] font-bold leading-6 text-slate-800">
              {row.value}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[14px] leading-6 text-slate-600">
        <span>
          {tr(
            "البيانات دي مقفولة للقراءة فقط لحماية عزل فرصك، ومفيش تعديل مباشر ليها.",
            "These details are read-only to protect your opportunity isolation; they cannot be edited directly.",
          )}
        </span>
        <Link
          href="/stage-change-request"
          className="inline-flex min-h-11 items-center font-bold text-violet-800 underline decoration-violet-300 underline-offset-4"
        >
          {tr("طلب تغيير المرحلة", "Request a stage change")}
        </Link>
      </p>
    </div>
  );
}
