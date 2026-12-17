"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { apiUrl } from "@/lib/api";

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
          ...(process.env.NEXT_PUBLIC_ENABLE_DEV_AUTH === "true"
            ? { "X-Dev-User": "dev-student" }
            : {}),
        },
        body: JSON.stringify({ message }),
      });
      const data = await response.json();
      setAnswer(data.answer ?? data.detail ?? "تعذر الحصول على رد.");
    } catch {
      setAnswer("Backend غير متاح حاليًا. شغّله محليًا ثم حاول مرة أخرى.");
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
