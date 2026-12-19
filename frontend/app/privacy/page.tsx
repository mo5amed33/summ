"use client";

import { Card } from "@/components/ui/card";
import { WorkspaceHeader } from "@/components/workspace-ui";
import { useLanguage } from "@/lib/i18n";

export default function PrivacyPage() {
  const { tr } = useLanguage();
  return (
    <section className="mx-auto max-w-3xl py-4 sm:py-6">
      <WorkspaceHeader
        title={tr("سياسة الخصوصية", "Privacy policy")}
        description={tr(
          "ملخص عملي لطريقة استخدام SUMM لبياناتك داخل المنصة.",
          "A practical summary of how SUMM uses your data inside the platform.",
        )}
      />
      <Card className="mt-4 p-4 leading-7 text-slate-600 sm:p-5">
        <div className="grid gap-4">
          <p>
            {tr(
              "نستخدم بيانات حسابك ومرحلتك وصفك ونظام تعليمك واهتماماتك لعرض الفرص المناسبة فقط والحفاظ على عزل المراحل. ملاحظاتك وكورساتك ومهامك خاصة بحسابك.",
              "We use your account, stage, grade, education system, and interests only to show matching opportunities and preserve stage isolation. Your notes, courses, and tasks are private to your account.",
            )}
          </p>
          <p>
            {tr(
              "التنبيهات داخل الموقع، والبريد الإلكتروني وسيلة إضافية يمكنك التحكم فيها من الإعدادات.",
              "Alerts are in-site, with email as an extra channel you can control in Settings.",
            )}
          </p>
          <p>
            {tr(
              "لا نطلب بيانات والدين أو صور مستندات هوية أثناء التسجيل. راجع أي رابط تقديم خارجي قبل إدخال بياناتك عليه.",
              "We do not request parent data or identity-document images during registration. Review any external application link before entering your data there.",
            )}
          </p>
        </div>
      </Card>
    </section>
  );
}
