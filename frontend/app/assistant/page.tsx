"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { apiUrl, backendAuthHeaders } from "@/lib/api";

export default function AssistantPage() {
  const [message, setMessage] = useState("إيه الفرص المناسبة ليا؟");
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
        body: JSON.stringify({ message }),
      });
      const data = await response.json().catch(() => ({}));
      if (response.status === 401) {
        setAnswer("لازم تسجل دخولك الأول عشان بوصلة تقدر تشوف الفرص المناسبة لبياناتك.");
      } else if (response.status === 409) {
        setAnswer("كمّل بياناتك الأول، وبعدها بوصلة هتقدر ترد من الفرص المناسبة لمرحلتك وصفك.");
      } else if (response.status === 429) {
        setAnswer("وصلت لحد استخدام بوصلة النهارده. جرّب تاني بكرة أو تواصل مع الدعم.");
      } else if (!response.ok) {
        setAnswer("بوصلة غير متاحة حاليًا. جرّب تاني بعد شوية.");
      } else {
        setAnswer(data.answer ?? "تعذر الحصول على رد.");
      }
    } catch {
      setAnswer("بوصلة غير متاحة حاليًا. جرّب تاني بعد شوية.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="mx-auto max-w-3xl py-8">
      <h1 className="text-4xl font-black">بوصلة</h1>
      <p className="mt-3 text-slate-600">مساعد SUMM يرد من الفرص الظاهرة لبياناتك فقط.</p>
      <Card className="mt-8">
        <textarea
          className="min-h-32 w-full rounded-xl border border-slate-300 p-4"
          value={message}
          onChange={(event) => setMessage(event.target.value)}
        />
        <Button className="mt-4" onClick={ask} disabled={loading}>
          {loading ? "جاري التفكير..." : "اسأل بوصلة"}
        </Button>
        {answer && <p className="mt-5 rounded-2xl bg-violet-50 p-5 leading-8">{answer}</p>}
      </Card>
    </section>
  );
}
