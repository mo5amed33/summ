"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { apiUrl, backendAuthHeaders } from "@/lib/api";
import { useLanguage } from "@/lib/i18n";
import { SummMark } from "@/components/summ-logo";

/**
 * Honesty rules for SUMM Assistant:
 * - The backend reports whether Gemini is configured (`/ready` →
 *   `integrations_configured.gemini`) and which provider produced each
 *   answer (`provider: "gemini" | "deterministic-fallback"`).
 * - When AI is not configured (or a reply came from the deterministic
 *   fallback), the UI says so plainly and labels the reply as a fallback
 *   built from the student's visible opportunities — never as AI output.
 * - If the status check itself fails we claim nothing either way.
 */
type AiState = "unknown" | "on" | "off";
type AnswerKind = "ai" | "fallback" | "notice" | "knowledge" | null;

/** Render answer text cleanly: **bold** and plain URLs become real
 *  elements; everything else stays text (no raw HTML injection). */
function renderRichText(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*|https?:\/\/[^\s]+)/g);
  return parts.map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return <strong key={index}>{part.slice(2, -2)}</strong>;
    }
    if (/^https?:\/\//.test(part)) {
      const href = part.replace(/[).،؛]+$/, "");
      const trailing = part.slice(href.length);
      return (
        <span key={index}>
          <a href={href} target="_blank" rel="noreferrer" dir="ltr" className="break-all font-bold text-violet-700 underline underline-offset-2">
            {href}
          </a>
          {trailing}
        </span>
      );
    }
    return <span key={index}>{part}</span>;
  });
}

export default function AssistantPage() {
  const { language, tr } = useLanguage();
  const [message, setMessage] = useState("");
  const [answer, setAnswer] = useState("");
  const [answerKind, setAnswerKind] = useState<AnswerKind>(null);
  const [unavailableReason, setUnavailableReason] = useState<string | null>(null);
  const [aiState, setAiState] = useState<AiState>("unknown");
  const [needsLogin, setNeedsLogin] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    async function checkAi() {
      try {
        const response = await fetch(`${apiUrl}/ready`, { cache: "no-store", signal: AbortSignal.timeout(10_000) });
        const data = (await response.json().catch(() => ({}))) as {
          integrations_configured?: { gemini?: unknown };
          detail?: { integrations_configured?: { gemini?: unknown } };
        };
        const gemini =
          data.integrations_configured?.gemini ??
          data.detail?.integrations_configured?.gemini;
        if (active && typeof gemini === "boolean") {
          setAiState(gemini ? "on" : "off");
        }
      } catch {
        // Status unknown: the banner stays neutral and the per-answer
        // provider label still tells the truth after asking.
      }
    }
    void checkAi();
    return () => {
      active = false;
    };
  }, []);

  function unavailableReasonLabel(reason: string): string {
    const httpStatus = /^provider_http_(\d{3})$/.exec(reason)?.[1];
    if (httpStatus) {
      const status = Number(httpStatus);
      if (status === 400) return tr("طلب غير صالح لخدمة الذكاء الاصطناعي", "Invalid request to the AI service");
      if (status === 401 || status === 403) return tr("مشكلة صلاحية في خدمة الذكاء الاصطناعي", "AI service permission problem");
      if (status === 404) return tr("نموذج الذكاء الاصطناعي غير متاح", "AI model unavailable");
      if (status === 429) return tr("تم بلوغ حد استخدام الذكاء الاصطناعي مؤقتًا", "AI usage limit reached temporarily");
      if (status >= 500) return tr("عطل مؤقت في خدمة الذكاء الاصطناعي", "Temporary AI service outage");
      return tr("رفضت خدمة الذكاء الاصطناعي الطلب", "The AI service rejected the request");
    }
    switch (reason) {
      case "not_configured":
        return tr("الذكاء الاصطناعي غير مهيأ على الخادم", "AI is not configured on the server");
      case "empty_response":
        return tr("رجع رد فارغ من خدمة الذكاء الاصطناعي", "The AI service returned an empty response");
      case "timeout":
        return tr("انتهت مهلة انتظار الرد الذكي", "The AI reply timed out");
      case "network_error":
        return tr("تعذر الاتصال بخدمة الذكاء الاصطناعي", "Could not connect to the AI service");
      case "invalid_response":
      case "invalid_json":
        return tr("رجع رد غير صالح من خدمة الذكاء الاصطناعي", "The AI service returned an invalid response");
      case "provider_error":
        return tr("حدث خطأ في خدمة الذكاء الاصطناعي", "An AI service error occurred");
      case "answer_validation_failed":
        return tr("تعذر التحقق من الرد الذكي", "The AI reply could not be verified");
      default:
        return tr("الذكاء الاصطناعي غير متاح مؤقتًا", "AI is temporarily unavailable");
    }
  }

  async function ask(override?: string) {
    const question = (override ?? message).trim();
    if (!question || loading) return;
    setNeedsLogin(false);
    setLoading(true);
    setAnswer("");
    setAnswerKind(null);
    setUnavailableReason(null);
    try {
      const response = await fetch(`${apiUrl}/api/v1/ai/chat`, {
        method: "POST",
        signal: AbortSignal.timeout(45_000),
        headers: {
          "Content-Type": "application/json",
          ...(await backendAuthHeaders()),
        },
        body: JSON.stringify({
          message:
            language === "en"
              ? `Please reply in English. ${question}`
              : question,
          language,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        answer?: string;
        provider?: string;
        fallback_used?: boolean;
        unavailable_reason?: unknown;
      };
      // Only display short machine-readable reason codes from the backend;
      // never render arbitrary provider text that could contain secrets.
      const reasonCode =
        typeof data.unavailable_reason === "string" &&
        /^[a-z][a-z0-9_]{0,63}$/.test(data.unavailable_reason)
          ? data.unavailable_reason
          : null;
      if (response.ok) setMessage("");
      if (response.status === 401) {
        setNeedsLogin(true);
        setAnswerKind("notice");
        setAnswer(tr("لازم تسجل دخولك الأول عشان مساعد SUMM يقدر يشوف الفرص المناسبة لبياناتك.", "Log in first so SUMM Assistant can see opportunities matching your profile."));
      } else if (response.status === 409) {
        setAnswerKind("notice");
        setAnswer(tr("كمّل بياناتك الأول، وبعدها مساعد SUMM هيقدر يرد من الفرص المناسبة لمرحلتك وصفك.", "Complete your profile first so SUMM Assistant can answer from opportunities matching your stage and grade."));
      } else if (response.status === 429) {
        setAnswerKind("notice");
        setAnswer(tr("وصلت لحد استخدام مساعد SUMM النهارده. جرّب تاني بكرة أو تواصل مع الدعم.", "You reached today’s SUMM Assistant limit. Try again tomorrow or contact support."));
      } else if (!response.ok) {
        setAnswerKind("notice");
        setAnswer(tr("مساعد SUMM غير متاح حاليًا. جرّب تاني بعد شوية.", "SUMM Assistant is unavailable right now. Try again shortly."));
      } else if (data.provider === "gemini" && !data.fallback_used) {
        setAiState("on");
        setAnswerKind("ai");
        setAnswer(data.answer ?? tr("تعذر الحصول على رد.", "Could not get a reply."));
      } else if (data.provider === "summ-knowledge") {
        setAnswerKind("knowledge");
        setAnswer(data.answer ?? tr("تعذر الحصول على رد.", "Could not get a reply."));
      } else {
        // Deterministic fallback (Gemini missing or unavailable): show the
        // useful reply, labeled honestly as non-AI.
        setAiState("off");
        setAnswerKind("fallback");
        setUnavailableReason(reasonCode);
        setAnswer(
          data.answer ??
            tr(
              "الذكاء الاصطناعي غير مفعّل حاليًا، وتعذر تجهيز رد احتياطي. شوف فرصك من صفحة «فرصي».",
              "AI is not enabled right now, and no fallback reply could be prepared. See your opportunities on the My opportunities page.",
            ),
        );
      }
    } catch {
      setAnswerKind("notice");
      setAnswer(tr("مساعد SUMM غير متاح حاليًا. جرّب تاني بعد شوية.", "SUMM Assistant is unavailable right now. Try again shortly."));
    } finally {
      setLoading(false);
    }
  }

  const suggestions = [
    tr("عرفني على التطبيق", "Tell me about the app"),
    tr("إيه أكتر حاجة بتتعبك في اليوم؟", "What tires you most during the day?"),
    tr("إيه الفرص المناسبة ليا؟", "What opportunities are right for me?"),
    tr("إيه الفرص اللي قربت تقفل؟", "Which opportunities are closing soon?"),
  ];

  return (
    <section className="mx-auto max-w-3xl py-4 sm:py-6">
      <h1 className="summ-page-title flex items-center gap-2"><SummMark className="h-8 w-8 shrink-0" />{tr("مساعد SUMM", "SUMM Assistant")}</h1>
      <p className="mt-1 text-[15px] leading-6 text-slate-600">{tr("مساعد SUMM يرد من الفرص الظاهرة لبياناتك فقط.", "SUMM Assistant answers only from opportunities visible to your profile.")}</p>

      {aiState === "off" && (
        <p
          role="status"
          className="mt-3 rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-[15px] font-bold leading-7 text-amber-900"
        >
          {tr(
            "الذكاء الاصطناعي غير مفعّل حاليًا، فهتاخد ردًا احتياطيًا بسيطًا مبنيًا على الفرص الظاهرة لبياناتك، وهنوضّح ده على الرد نفسه.",
            "AI is not enabled right now, so you will get a simple fallback reply built from the opportunities visible to your profile, labeled as such.",
          )}
        </p>
      )}

      <Card className="mt-4">
        <label className="sr-only" htmlFor="assistant-question">
          {tr("سؤالك لمساعد SUMM", "Your question for SUMM Assistant")}
        </label>
        <textarea
          id="assistant-question"
          className="min-h-24 w-full rounded-2xl border border-slate-300 p-3.5 text-base leading-6 outline-none focus:border-violet-600 focus:ring-4 focus:ring-violet-100"
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          maxLength={3900}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              void ask();
            }
          }}
          placeholder={tr("اكتب سؤالك هنا… مثال: إيه الفرص المناسبة ليا؟", "Write your question here… e.g. What opportunities are right for me?")}
        />
        <div className="mt-2.5 flex flex-wrap gap-2">
          {suggestions.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              onClick={() => void ask(suggestion)}
              className="inline-flex min-h-11 items-center rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-sm font-bold text-slate-700 transition hover:border-violet-300 hover:bg-violet-50"
            >
              {suggestion}
            </button>
          ))}
        </div>
        <Button
          className="mt-4"
          onClick={() => void ask()}
          disabled={loading || !message.trim()}
          aria-describedby={!message.trim() ? "assistant-send-hint" : undefined}
        >
          {loading
            ? tr("جاري تجهيز الرد...", "Preparing your reply...")
            : tr("اسأل مساعد SUMM", "Ask SUMM Assistant")}
        </Button>
        {!message.trim() && (
          <p id="assistant-send-hint" className="mt-2 text-sm leading-6 text-slate-600">
            {tr(
              "اكتب سؤالك أو اختار سؤالًا جاهزًا فوق عشان زرار الإرسال يشتغل.",
              "Write your question or pick a ready-made one above to enable the send button.",
            )}
          </p>
        )}
        {loading && (
          <div aria-live="polite" className="mt-4 flex items-center gap-2 rounded-2xl bg-violet-50 p-4 text-[15px] font-bold text-slate-600">
            <span className="flex gap-1" aria-hidden="true">
              <span className="h-2 w-2 animate-bounce rounded-full bg-violet-500 [animation-delay:0ms]" />
              <span className="h-2 w-2 animate-bounce rounded-full bg-violet-500 [animation-delay:150ms]" />
              <span className="h-2 w-2 animate-bounce rounded-full bg-violet-500 [animation-delay:300ms]" />
            </span>
            {tr("مساعد SUMM بيكتب الرد…", "SUMM Assistant is typing…")}
          </div>
        )}
        {answer && !loading && (
          <div aria-live="polite" className="mt-4 rounded-2xl bg-violet-50 p-4">
            {answerKind === "fallback" && (
              <p className="mb-1.5 inline-flex rounded-full bg-amber-100 px-3 py-1 text-[13px] font-extrabold text-amber-900">
                {tr(
                  "رد احتياطي مبني على فرصك الظاهرة",
                  "Fallback reply built from your visible opportunities",
                )}
              </p>
            )}
            {answerKind === "fallback" && unavailableReason && (
              <p className="mb-2 break-words text-[13px] font-bold leading-5 text-amber-900">
                {tr("سبب عدم توفر الرد الذكي:", "Why the AI reply was unavailable:")}{" "}
                {unavailableReasonLabel(unavailableReason)}
              </p>
            )}
            {answerKind === "knowledge" && (
              <p className="mb-1.5 inline-flex rounded-full bg-teal-100 px-3 py-1 text-[13px] font-extrabold text-teal-900">
                {tr("رد من بيانات SUMM وبياناتك", "Reply from SUMM and your data")}
              </p>
            )}
            {answerKind === "ai" && (
              <p className="mb-1.5 inline-flex rounded-full bg-violet-100 px-3 py-1 text-[13px] font-extrabold text-violet-900">
                {tr("رد ذكي مبني على فرصك الظاهرة", "AI reply based on your visible opportunities")}
              </p>
            )}
            <p className="whitespace-pre-wrap break-words text-[15px] leading-7">{renderRichText(answer)}</p>
            {needsLogin && (
              <Link href="/login" className="mt-3 inline-flex min-h-11 items-center rounded-full bg-violet-700 px-5 py-2 font-bold text-white">
                {tr("تسجيل الدخول", "Log in")}
              </Link>
            )}
          </div>
        )}
      </Card>
    </section>
  );
}
