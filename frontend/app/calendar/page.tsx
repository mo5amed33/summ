"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { StateCard } from "@/components/workspace-ui";
import { useLanguage } from "@/lib/i18n";

/** Closing calendar now lives inside مواعيدي as a small tab. */
export default function CalendarPage() {
  const router = useRouter();
  const { tr } = useLanguage();
  useEffect(() => {
    router.replace("/deadlines?tab=calendar");
  }, [router]);
  return (
    <StateCard
      title={tr("جاري فتح تقويم إغلاق الفرص...", "Opening the closing calendar...")}
      description={tr("التقويم بقى جزء من مواعيدي.", "The calendar is now part of your deadlines.")}
    />
  );
}
