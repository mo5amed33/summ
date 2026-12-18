"use client";

import { useEffect, useState } from "react";
import { ShareSummButton } from "@/components/share-summ-button";
import { fetchSuccessStories, type SuccessStory } from "@/lib/engagement";
import { useLanguage } from "@/lib/i18n";

/**
 * «حكايات SUMM» — admin-authored, signed-in only via site_settings ("success_stories").
 * Honest empty state: no invented stories; invites students to send
 * theirs through «تواصل معنا» until the admin publishes real ones.
 */
export function SuccessStoriesSection() {
  const { language, tr } = useLanguage();
  const [stories, setStories] = useState<SuccessStory[] | null>(null);

  useEffect(() => {
    let active = true;
    fetchSuccessStories()
      .then((loaded) => {
        if (active) setStories(loaded);
      })
      .catch(() => {
        if (active) setStories([]);
      });
    return () => {
      active = false;
    };
  }, []);

  const pick = (arabic: string, english: string) =>
    language === "ar" ? arabic || english : english || arabic;

  return (
    <section aria-labelledby="success-stories-title" className="py-2">
      <h2 id="success-stories-title" className="text-xl font-extrabold sm:text-2xl">
        {tr("حكايات SUMM", "SUMM Stories")}
      </h2>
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
      ) : stories.length === 0 ? (
        <div className="mt-4 rounded-[20px] border border-dashed border-violet-300 bg-violet-50 p-4 sm:p-5">
          <p className="leading-7 text-violet-950">
            {tr(
              "لسه بنجمع أول حكايات حقيقية من طلابنا. لو SUMM ساعدك تلاقي فرصة أو تقدم عليها، ابعتلنا حكايتك من «تواصل معنا» في القائمة، وهننشرها هنا بعد مراجعتها.",
              "We are still collecting our first real SUMM stories. If SUMM helped you find or apply to an opportunity, send us your story via “Contact us” in the menu and we will publish it here after review.",
            )}
          </p>
          <div className="mt-3">
            <ShareSummButton />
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
