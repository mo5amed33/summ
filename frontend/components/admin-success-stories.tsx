"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  MessageBanner,
  inputClass,
  labelClass,
} from "@/components/workspace-ui";
import {
  SUCCESS_STORIES_KEY,
  normalizeSuccessStories,
  type SuccessStory,
} from "@/lib/engagement";
import { supabase } from "@/lib/supabase";
import { friendlyWorkspaceError } from "@/lib/student-workspace";

const emptyStory: SuccessStory = {
  nameAr: "",
  nameEn: "",
  stageAr: "",
  stageEn: "",
  quoteAr: "",
  quoteEn: "",
  opportunityAr: "",
  opportunityEn: "",
};

/**
 * Admin editor for «حكايات SUMM» (site_settings "success_stories").
 * Only real, reviewed student stories belong here — the public section
 * shows an honest empty state while this list is empty.
 */
export function AdminSuccessStories({ adminId }: { adminId: string }) {
  const [stories, setStories] = useState<SuccessStory[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [messageTone, setMessageTone] = useState<"info" | "error" | "success">(
    "info",
  );

  useEffect(() => {
    let active = true;
    async function load() {
      if (!supabase) {
        setLoading(false);
        return;
      }
      const { data, error } = await supabase
        .from("site_settings")
        .select("value")
        .eq("key", SUCCESS_STORIES_KEY)
        .maybeSingle();
      if (!active) return;
      if (error) {
        setMessage(
          friendlyWorkspaceError(error, "تعذر تحميل قصص النجاح الحالية."),
        );
        setMessageTone("error");
      } else if (data) {
        setStories(normalizeSuccessStories(data.value));
      }
      setLoading(false);
    }
    void load();
    return () => {
      active = false;
    };
  }, []);

  function update(index: number, patch: Partial<SuccessStory>) {
    setStories((current) =>
      current.map((story, i) => (i === index ? { ...story, ...patch } : story)),
    );
  }

  async function save() {
    if (!supabase || saving) return;
    const cleaned = stories.filter(
      (story) => story.quoteAr.trim() || story.quoteEn.trim(),
    );
    setSaving(true);
    setMessage("");
    const { error } = await supabase.from("site_settings").upsert(
      {
        key: SUCCESS_STORIES_KEY,
        value: { stories: cleaned },
        updated_by: adminId,
      },
      { onConflict: "key" },
    );
    setSaving(false);
    if (error) {
      setMessage(friendlyWorkspaceError(error, "تعذر حفظ قصص النجاح."));
      setMessageTone("error");
      return;
    }
    setStories(cleaned);
    setMessage(
      cleaned.length === 0
        ? "اتحفظت القائمة فاضية؛ القسم العام هيعرض دعوة إرسال القصص."
        : `تم حفظ ${cleaned.length} قصة نجاح. حدّث الصفحة الرئيسية عشان تشوفها.`,
    );
    setMessageTone("success");
  }

  const fields: Array<{
    key: keyof SuccessStory;
    label: string;
    placeholder: string;
    multiline?: boolean;
  }> = [
    { key: "nameAr", label: "اسم الطالب (عربي)", placeholder: "مثال: أحمد م." },
    { key: "nameEn", label: "اسم الطالب (English)", placeholder: "e.g. Ahmed M." },
    { key: "stageAr", label: "المرحلة (عربي)", placeholder: "مثال: جامعة — سنة أولى هندسة" },
    { key: "stageEn", label: "المرحلة (English)", placeholder: "e.g. University — first-year engineering" },
    { key: "quoteAr", label: "القصة / الاقتباس (عربي)", placeholder: "كلام الطالب الحقيقي بعد مراجعته", multiline: true },
    { key: "quoteEn", label: "القصة / الاقتباس (English)", placeholder: "The student's real words, after review", multiline: true },
    { key: "opportunityAr", label: "الفرصة (عربي)", placeholder: "مثال: منحة تبادل ثقافي" },
    { key: "opportunityEn", label: "الفرصة (English)", placeholder: "e.g. Exchange scholarship" },
  ];

  return (
    <Card id="success-stories-admin" className="mt-6 scroll-mt-20 p-4 sm:p-5">
      <h2 className="text-xl font-extrabold sm:text-2xl">حكايات SUMM</h2>
      <p className="mt-1 max-w-2xl text-[15px] leading-6 text-slate-600">
        قصص حقيقية من طلاب استفادوا من SUMM، بعد مراجعتها وموافقة الطالب.
        لو القائمة فاضية، القسم العام بيعرض دعوة للطلاب يبعتوا قصصهم.
      </p>
      <MessageBanner message={message} tone={messageTone} />
      {loading ? (
        <p className="mt-4 font-bold text-slate-500">جاري تحميل القصص...</p>
      ) : (
        <>
          <div className="mt-4 grid gap-4">
            {stories.map((story, index) => (
              <article
                key={index}
                className="rounded-3xl border border-slate-200 p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-extrabold">قصة {index + 1}</h3>
                  <button
                    type="button"
                    onClick={() =>
                      setStories((current) =>
                        current.filter((_, i) => i !== index),
                      )
                    }
                    className="min-h-11 rounded-full border border-red-300 px-4 py-1.5 text-sm font-bold text-red-700"
                  >
                    حذف القصة
                  </button>
                </div>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  {fields.map((field) => (
                    <label key={field.key} className={labelClass}>
                      {field.label}
                      {field.multiline ? (
                        <textarea
                          className={`${inputClass} min-h-24`}
                          value={story[field.key]}
                          placeholder={field.placeholder}
                          onChange={(event) =>
                            update(index, { [field.key]: event.target.value })
                          }
                        />
                      ) : (
                        <input
                          className={inputClass}
                          value={story[field.key]}
                          placeholder={field.placeholder}
                          onChange={(event) =>
                            update(index, { [field.key]: event.target.value })
                          }
                        />
                      )}
                    </label>
                  ))}
                </div>
              </article>
            ))}
            {stories.length === 0 && (
              <p className="rounded-2xl bg-slate-50 p-4 leading-7 text-slate-600">
                مفيش قصص منشورة لسه. اضغط «إضافة قصة» لما توصلك قصة حقيقية
                وتراجعها.
              </p>
            )}
          </div>
          <div className="mt-4 flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => setStories((current) => [...current, { ...emptyStory }])}
              className="inline-flex min-h-11 items-center rounded-full border border-violet-700 px-5 py-2.5 font-bold text-violet-800"
            >
              إضافة قصة
            </button>
            <Button onClick={save} disabled={saving}>
              {saving ? "جاري الحفظ..." : "حفظ قصص النجاح"}
            </Button>
          </div>
        </>
      )}
    </Card>
  );
}
