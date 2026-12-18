"use client";

import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import {
  computeBadges,
  fetchBadgeStats,
  type AchievementBadge,
} from "@/lib/engagement";
import { useLanguage } from "@/lib/i18n";
import { PastelIcon, type PastelIconName, type PastelTone } from "@/components/pastel-icon";

const badgeIcons: Record<string, { name: PastelIconName; tone: PastelTone }> = {
  "first-course": { name: "book", tone: "emerald" },
  "course-finisher": { name: "award", tone: "amber" },
  "task-starter": { name: "clock", tone: "sky" },
  "task-pro": { name: "target", tone: "violet" },
  "note-taker": { name: "note", tone: "sky" },
  "app-explorer": { name: "apps", tone: "teal" },
  "goal-achiever": { name: "sparkles", tone: "rose" },
};

/** Motivational badges computed from the student's real workspace data. */
export function AchievementBadges({ userId, embedded = false }: { userId: string; embedded?: boolean }) {
  const { tr } = useLanguage();
  const [badges, setBadges] = useState<AchievementBadge[] | null>(null);

  useEffect(() => {
    let active = true;
    fetchBadgeStats(userId)
      .then((stats) => {
        if (active) setBadges(computeBadges(stats));
      })
      .catch(() => {
        if (active) setBadges([]);
      });
    return () => {
      active = false;
    };
  }, [userId]);

  if (!badges || badges.length === 0) return null;
  const earned = badges.filter((badge) => badge.earned).length;

  return (
    <Card className={embedded ? "border-0 p-0 shadow-none" : "mt-4 p-4 sm:p-5"}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        {!embedded && (
          <h2 className="text-lg font-extrabold">
            {tr("شاراتك التحفيزية", "Your achievement badges")}
          </h2>
        )}
        <span className="rounded-full bg-violet-100 px-3 py-1 text-sm font-bold text-violet-900">
          {earned.toLocaleString(tr("ar-EG", "en-US"))}/
          {badges.length.toLocaleString(tr("ar-EG", "en-US"))}
        </span>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
        {badges.map((badge) => (
          <div
            key={badge.id}
            className={`rounded-2xl border p-3 text-center ${
              badge.earned
                ? "border-teal-300 bg-teal-50"
                : "border-slate-200 bg-slate-50 opacity-70"
            }`}
          >
            <span className="flex justify-center">
              <PastelIcon
                name={badgeIcons[badge.id]?.name ?? "award"}
                tone={badge.earned ? badgeIcons[badge.id]?.tone : "sky"}
              />
            </span>
            <p className="mt-1.5 text-sm font-extrabold leading-5">
              {tr(badge.labelAr, badge.labelEn)}
            </p>
            <p className="mt-0.5 text-xs leading-5 text-slate-600">
              {badge.earned
                ? tr("اتحققت ✓", "Earned ✓")
                : `${tr(badge.hintAr, badge.hintEn)} (${badge.progress})`}
            </p>
          </div>
        ))}
      </div>
    </Card>
  );
}
