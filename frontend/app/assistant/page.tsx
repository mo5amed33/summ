"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { apiUrl, backendAuthHeaders } from "@/lib/api";
import { useLanguage } from "@/lib/i18n";
import { SummMark } from "@/components/summ-logo";

export default function AssistantPage() {
  const { language, tr } = useLanguage();
  const [message, setMessage] = useState("");
  const [answer, setAnswer] = useState("");
  const [loading, setLoading] = useState(false);

  async function ask() {
    setLoading(true);
    try {
      const response = await fetch(`${apiUrl}/api/v1/ai/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(await backendAuthHeaders()),
        },
        body: JSON.stringify({
          message:
            language === "en"
              ? `Please reply in English. ${message || "What opportunities are right for me?"}`
              : message || "إيه الفرص المناسبة ليا؟",
          language,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (response.status === 401) {
        setAnswer(tr("لازم تسجل دخولك الأول عشان مساعد SUMM يقدر يشوف الفرص المناسبة لبياناتك.", "Log in first so SUMM Assistant can see opportunities matching your profile."));
      } else if (response.status === 409) {
        setAnswer(tr("كمّل بياناتك الأول، وبعدها مساعد SUMM هيقدر يرد من الفرص المناسبة لمرحلتك وصفك.", "Complete your profile first so SUMM Assistant can answer from opportunities matching your stage and grade."));
      } else if (response.status === 429) {
        setAnswer(tr("وصلت لحد استخدام مساعد SUMM النهارده. جرّب تاني بكرة أو تواصل مع الدعم.", "You reached today’s SUMM Assistant limit. Try again tomorrow or contact support."));
      } else if (!response.ok) {
        setAnswer(tr("مساعد SUMM غير متاح حاليًا. جرّب تاني بعد شوية.", "SUMM Assistant is unavailable right now. Try again shortly."));
      } else {
        setAnswer(data.answer ?? tr("تعذر الحصول على رد.", "Could not get a reply."));
      }
    } catch {
      setAnswer(tr("مساعد SUMM غير متاح حاليًا. جرّب تاني بعد شوية.", "SUMM Assistant is unavailable right now. Try again shortly."));
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="mx-auto max-w-3xl py-4 sm:py-6">
      <h1 className="flex items-center gap-2 text-[22px] font-extrabold leading-7 sm:text-2xl"><SummMark className="h-8 w-8 shrink-0" />{tr("مساعد SUMM", "SUMM Assistant")}</h1>
      <p className="mt-1 text-[15px] leading-6 text-slate-600">{tr("مساعد SUMM يرد من الفرص الظاهرة لبياناتك فقط.", "SUMM Assistant answers only from opportunities visible to your profile.")}</p>
      <Card className="mt-4">
        <textarea
          className="min-h-24 w-full rounded-2xl border border-slate-300 p-3.5 text-base leading-6 outline-none focus:border-violet-600 focus:ring-4 focus:ring-violet-100"
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          placeholder={tr("إيه الفرص المناسبة ليا؟", "What opportunities are right for me?")}
        />
        <Button className="mt-4" onClick={ask} disabled={loading}>
          {loading ? tr("جاري التفكير...", "Thinking...") : tr("اسأل مساعد SUMM", "Ask SUMM Assistant")}
        </Button>
        {answer && <p className="mt-4 rounded-2xl bg-violet-50 p-4 text-[15px] leading-7">{answer}</p>}
      </Card>
    </section>
  );
}
