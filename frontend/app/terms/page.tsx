"use client";

import { Card } from "@/components/ui/card";
import { WorkspaceHeader } from "@/components/workspace-ui";
import { useLanguage } from "@/lib/i18n";

export default function TermsPage() {
  const { tr } = useLanguage();
  return (
    <section className="mx-auto max-w-3xl py-4 sm:py-6">
      <WorkspaceHeader
        title={tr("شروط الخدمة", "Terms of service")}
        description={tr(
          "قواعد استخدام SUMM والفرص والتذكيرات داخل المنصة.",
          "Rules for using SUMM, opportunities, and reminders.",
        )}
      />
      <Card className="mt-4 p-4 leading-7 text-slate-600 sm:p-5">
        <div className="grid gap-4">
          <p>
            {tr(
              "SUMM يعرض فرصًا وروابط تقديم من مصادر خارجية. راجع المصدر الرسمي والموعد النهائي وشروط الأهلية قبل التقديم، لأن الجهة المنظمة هي صاحبة القرار النهائي.",
              "SUMM lists opportunities and application links from external sources. Check the official source, deadline, and eligibility before applying; the organizer makes the final decision.",
            )}
          </p>
          <p>
            {tr(
              "بيانات المرحلة والصف ونظام التعليم مقفولة لحماية العزل، وتغييرها يتم بطلب مراجعة. أنت مسؤول عن دقة الكورسات والمهام والمواعيد التي تضيفها.",
              "Stage, grade, and education-system data are locked to protect isolation and change only through a reviewed request. You are responsible for the accuracy of courses, tasks, and deadlines you add.",
            )}
          </p>
          <p>
            {tr(
              "تذكيرات WhatsApp خدمة مساعدة ولا تضمن التسليم في كل الظروف؛ تابع مواعيدك المهمة من المصدر الرسمي أيضًا.",
              "WhatsApp reminders are an aid and delivery cannot be guaranteed in every circumstance; also follow important deadlines through the official source.",
            )}
          </p>
        </div>
      </Card>
    </section>
  );
}
