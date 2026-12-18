"use client";

import { useEffect, useState } from "react";
import { fetchSuccessStories, type SuccessStory } from "@/lib/engagement";
import { useLanguage } from "@/lib/i18n";
import { normalizeFooterSettings } from "@/lib/site-settings";
import { supabase, withTimeout } from "@/lib/supabase";

/**
 * «حكايات SUMM» — admin-authored stories from site_settings
 * ("success_stories"), public everywhere they appear (homepage,
 * /stories, drawer, footer). Honest empty state with a real contact
 * CTA; a load failure is shown as an error, not as "no stories".
 */
export function SuccessStoriesSection({
  headingLevel = "h2",
}: {
  headingLevel?: "h1" | "h2";
}) {
  const { language, tr } = useLanguage();
  const [stories, setStories] = useState<SuccessStory[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [contact, setContact] = useState({
    whatsapp: "https://wa.me/201024929170",
    email: "mohamedawadallah563@gmail.com",
  });

  useEffect(() => {
    let active = true;
    fetchSuccessStories()
      .then((loaded) => {
        if (!active) return;
        if (loaded === null) {
          setLoadFailed(true);
          setStories([]);
        } else {
          setLoadFailed(false);
          setStories(loaded);
        }
      })
      .catch(() => {
        if (active) {
          setLoadFailed(true);
          setStories([]);
        }
      });
    if (supabase) {
      withTimeout(
        supabase.from("site_settings").select("value").eq("key", "footer").maybeSingle(),
      )
        .then(({ data, error }) => {
          if (!active || error || !data) return;
          const footer = normalizeFooterSettings(data.value);
          setContact({ whatsapp: footer.whatsapp, email: footer.email });
        })
        .catch(() => undefined);
    }
    return () => {
      active = false;
    };
  }, [reloadNonce]);

  const pick = (arabic: string, english: string) =>
    language === "ar" ? arabic || english : english || arabic;
  const Heading = headingLevel;

  return (
    <section aria-labelledby="success-stories-title" className="py-2">
      <Heading
        id="success-stories-title"
        className={headingLevel === "h1" ? "summ-page-title" : "text-xl font-extrabold sm:text-2xl"}
      >
        {tr("حكايات SUMM", "SUMM Stories")}
      </Heading>
      <p className="mt-1 text-[15px] leading-6 text-slate-600">
        {tr(
          "طلاب استفادوا من فرص لقوها على SUMM.",
          "Students who benefited from opportunities they found on SUMM.",
        )}
      </p>
      {stories === null ? (
        <p className="mt-4 text-[15px] font-bold text-slate-500">
          {tr("جاري التحميل...", "Loading...")}
        </p>
      ) : loadFailed ? (
        <div role="alert" className="mt-4 rounded-[20px] border border-amber-300 bg-amber-50 p-4 sm:p-5">
          <p className="leading-7 text-amber-950">
            {tr(
              "تعذر تحميل الحكايات دلوقتي. جرّب تاني بعد شوية.",
              "Stories could not be loaded right now. Try again in a bit.",
            )}
          </p>
          <button
            type="button"
            onClick={() => {
              setStories(null);
              setReloadNonce((value) => value + 1);
            }}
            className="mt-2 inline-flex min-h-11 items-center rounded-full border border-amber-700 px-4 py-1.5 text-[13px] font-extrabold text-amber-900"
          >
            {tr("حاول تاني", "Try again")}
          </button>
        </div>
      ) : stories.length === 0 ? (
        <div className="mt-4 rounded-[20px] border border-dashed border-violet-300 bg-violet-50 p-4 sm:p-5">
          <p className="leading-7 text-violet-950">
            {tr(
              "لسه بنجمع أول حكايات حقيقية من طلابنا. لو SUMM ساعدك تلاقي فرصة أو تقدم عليها، ابعتلنا حكايتك وهننشرها هنا بعد مراجعتها.",
              "We are still collecting our first real SUMM stories. If SUMM helped you find or apply to an opportunity, send us your story and we will publish it here after review.",
            )}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {contact.whatsapp && (
              <a
                href={contact.whatsapp}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-11 items-center rounded-full bg-violet-700 px-5 py-2 font-extrabold text-white"
              >
                {tr("ابعت حكايتك واتساب", "Send your story on WhatsApp")}
              </a>
            )}
            {contact.email && (
              <a
                href={`mailto:${contact.email}?subject=${encodeURIComponent(tr("حكايتي مع SUMM", "My SUMM story"))}`}
                className="inline-flex min-h-11 items-center rounded-full border border-violet-700 bg-white px-5 py-2 font-extrabold text-violet-800"
              >
                {tr("ابعتها بالإيميل", "Send it by email")}
              </a>
            )}
          </div>
        </div>
      ) : (
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {stories.map((story, index) => (
            <article
              key={index}
              className="rounded-[20px] border border-slate-200 bg-white p-4 shadow-sm"
            >
              <p aria-hidden="true" className="text-2xl leading-none text-teal-600">
                ★
              </p>
              <blockquote className="mt-2 leading-7 text-slate-800">
                {pick(story.quoteAr, story.quoteEn)}
              </blockquote>
              <p className="mt-3 font-extrabold">
                {pick(story.nameAr, story.nameEn) ||
                  tr("طالب SUMM", "A SUMM student")}
              </p>
              <p className="text-sm leading-6 text-slate-500">
                {[
                  pick(story.stageAr, story.stageEn),
                  pick(story.opportunityAr, story.opportunityEn),
                ]
                  .filter(Boolean)
                  .join(" • ")}
              </p>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
