"use client";

import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { supabase } from "@/lib/supabase";
import { stageOptions } from "@/lib/taxonomy";

type PreviewOpportunity = {
  id: string;
  title: string;
  provider: string;
  stage: string;
  deadline: string;
  created_at: string;
};

/**
 * Admin preview of the weekly newsletter content: latest published
 * opportunities grouped by stage. Preview only — there is deliberately
 * no send button until custom SMTP is configured and sending is
 * explicitly enabled.
 */
export function AdminNewsletterPreview() {
  const [opportunities, setOpportunities] = useState<PreviewOpportunity[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      if (!supabase) {
        setLoading(false);
        return;
      }
      const today = new Date().toISOString().slice(0, 10);
      const { data, error } = await supabase
        .from("opportunities")
        .select("id,title,provider,stage,deadline,created_at")
        .eq("status", "published")
        .gte("deadline", today)
        .order("created_at", { ascending: false })
        .limit(60);
      if (!active) return;
      if (error) {
        setMessage("تعذر تحميل معاينة النشرة.");
      } else {
        setOpportunities((data ?? []) as PreviewOpportunity[]);
      }
      setLoading(false);
    }
    void load();
    return () => {
      active = false;
    };
  }, []);

  return (
    <Card id="newsletter-admin" className="mt-6 scroll-mt-20 p-4 sm:p-5">
      <h2 className="text-xl font-extrabold sm:text-2xl">
        معاينة النشرة الأسبوعية
      </h2>
      <p className="mt-1 max-w-2xl text-[15px] leading-6 text-slate-600">
        أحدث الفرص المنشورة ولسه مفتوحة، متقسمة حسب المرحلة — ده المحتوى
        اللي هيتبعت لكل طالب حسب مرحلته بالظبط لما إرسال البريد يتفعّل.
      </p>
      <p className="mt-3 rounded-2xl bg-amber-50 p-3 text-sm leading-6 text-amber-900">
        المعاينة بس: مفيش إرسال حقيقي لحد ما إعدادات البريد (SMTP) تكتمل
        ويتفعّل الإرسال صراحة. اشتراكات الطلاب بتتسجل من الإعدادات.
      </p>
      {message && (
        <p role="alert" className="mt-3 rounded-xl bg-amber-50 p-3 leading-7 text-amber-900">
          {message}
        </p>
      )}
      {loading ? (
        <p className="mt-4 font-bold text-slate-500">جاري تحميل المعاينة...</p>
      ) : (
        <div className="mt-4 grid gap-4 lg:grid-cols-3">
          {stageOptions.map((stage) => {
            const items = opportunities
              .filter((opportunity) => opportunity.stage === stage.value)
              .slice(0, 5);
            return (
              <section
                key={stage.value}
                aria-label={`نشرة ${stage.label}`}
                className="rounded-3xl border border-slate-200 p-4"
              >
                <h3 className="font-extrabold">
                  نشرة {stage.label}{" "}
                  <span className="text-sm font-bold text-slate-500">
                    ({items.length})
                  </span>
                </h3>
                {items.length === 0 ? (
                  <p className="mt-2 text-sm leading-6 text-slate-500">
                    مفيش فرص منشورة مفتوحة للمرحلة دي دلوقتي.
                  </p>
                ) : (
                  <ul className="mt-2 grid gap-2.5">
                    {items.map((opportunity) => (
                      <li key={opportunity.id} className="rounded-2xl bg-slate-50 p-3">
                        <p className="font-bold leading-6">{opportunity.title}</p>
                        <p className="text-sm leading-6 text-slate-500">
                          {opportunity.provider} • آخر موعد{" "}
                          {new Intl.DateTimeFormat("ar-EG").format(
                            new Date(`${opportunity.deadline}T12:00:00`),
                          )}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      )}
    </Card>
  );
}
