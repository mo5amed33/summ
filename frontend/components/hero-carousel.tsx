"use client";

import { useEffect, useRef, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { officialFaviconUrl } from "@/lib/logos";

/**
 * Live interactive hero screen, redesigned as a clean showcase:
 * a large realistic phone on a SUMM-branded stage, one app per
 * slide — big logo, name, one short line, one feature. No stage
 * tabs and no open button; it explains, it does not navigate.
 * Auto-rotates, pauses on touch/hover/focus/reduced-motion,
 * swipe and dots still work. The register CTA lives directly
 * under it in app/page.tsx.
 */

type SlideKind = "summ" | "ministry" | "helpful";

type Slide = {
  kind: SlideKind;
  nameAr: string;
  nameEn: string;
  briefAr: string;
  briefEn: string;
  featureAr: string;
  featureEn: string;
  /** Tile gradient (Tailwind classes) tinting the big logo. */
  tile: string;
  /** Official site, used only to fetch the real logo (favicon). */
  site?: string;
};

const SLIDES: Slide[] = [
  {
    kind: "summ",
    nameAr: "SUMM بيدورلك على الفرص",
    nameEn: "SUMM finds opportunities for you",
    briefAr: "SUMM بيدور كل يوم على المنح والتدريبات والمسابقات المجانية من مصادر رسمية. بيجمعها ويفلترها ويراجعها قبل ما توصلك، عشان متضيعش فرصة مناسبة ليك.",
    briefEn: "SUMM searches daily for free scholarships, trainings, and competitions from official sources, filters and reviews them before they reach you, so you never miss one that fits.",
    featureAr: "بحث وفلترة ومراجعة قبل ما توصلك",
    featureEn: "Searched, filtered, and reviewed for you",
    tile: "from-violet-600 to-teal-500",
  },
  {
    kind: "summ",
    nameAr: "بينظمها حسب مرحلتك بالضبط",
    nameEn: "Organized for your exact stage",
    briefAr: "كل فرصة بتتصنف حسب مرحلتك وسنتك ومسارك أو كليتك. اللي يظهرلك هو المناسب ليك بس، من غير زحمة فرص مش بتاعتك ولا لخبطة.",
    briefEn: "Every opportunity is sorted by your stage, year, and track or faculty. You only see what fits you, with no clutter from other segments.",
    featureAr: "مرحلة وسنة ومسار بالضبط",
    featureEn: "Exact stage, year, and track",
    tile: "from-teal-500 to-violet-700",
  },
  {
    kind: "summ",
    nameAr: "وبينظم تاسكاتك ومواعيدك",
    nameEn: "And organizes your tasks and deadlines",
    briefAr: "احفظ الفرص اللي عجبتك وتابع مواعيدها النهائية في مكان واحد. SUMM بينظم تاسكاتك ويفكرك قبل ما أي معاد يقفل، عشان تقدم في الوقت الصح.",
    briefEn: "Save the opportunities you like and track their deadlines in one place. SUMM organizes your tasks and reminds you before anything closes, so you apply on time.",
    featureAr: "تاسكات ومواعيد وتذكير قبل القفل",
    featureEn: "Tasks, deadlines, and closing reminders",
    tile: "from-violet-700 to-violet-950",
  },
  {
    kind: "ministry",
    nameAr: "بوابة مصر الرقمية",
    nameEn: "Digital Egypt",
    briefAr: "بوابة رسمية بتجمع الخدمات الحكومية في مكان واحد. تقدر تخلص معاملاتك أونلاين من موبايلك، وتتابع طلباتك خطوة بخطوة، من غير طوابير ولا لف على المكاتب.",
    briefEn: "An official portal gathering government services in one place. Finish your transactions online from your phone and track every request step by step, with no queues or office visits.",
    featureAr: "من غير طوابير ولا مكاتب",
    featureEn: "No queues, no offices",
    tile: "from-violet-600 to-violet-800",
    site: "https://digital.gov.eg",
  },
  {
    kind: "ministry",
    nameAr: "وزارة التربية والتعليم",
    nameEn: "Ministry of Education",
    briefAr: "الموقع الرسمي لوزارة التربية والتعليم. هتلاقي عليه أخبار المدارس والامتحانات والمنصات التعليمية المعتمدة، وكل قرار جديد بيوصلك من المصدر نفسه قبل أي حد.",
    briefEn: "The official Ministry of Education site. Find school and exam news plus approved learning platforms, with every new decision straight from the source.",
    featureAr: "أخبار وامتحانات من المصدر",
    featureEn: "News and exams from the source",
    tile: "from-teal-500 to-teal-700",
    site: "https://moe.gov.eg",
  },
  {
    kind: "ministry",
    nameAr: "وزارة التعليم العالي",
    nameEn: "Ministry of Higher Education",
    briefAr: "الموقع الرسمي لوزارة التعليم العالي والبحث العلمي. عليه خدمات الجامعات والتنسيق والمنح والبعثات، وكل ما يهم طالب الجامعة من مصدر رسمي موثوق.",
    briefEn: "The official higher-education ministry site. University services, admission, grants, and missions — everything a university student needs from a trusted source.",
    featureAr: "تنسيق ومنح وبعثات",
    featureEn: "Admission, grants, and missions",
    tile: "from-violet-700 to-teal-600",
    site: "https://mohesr.gov.eg",
  },
  {
    kind: "ministry",
    nameAr: "تطبيقات الوزارات",
    nameEn: "Ministry apps",
    briefAr: "دليل SUMM للتطبيقات الوزارية الرسمية. جمعناها ورتبناها حسب مرحلتك بالضبط، عشان توصل للتطبيق الصح بسرعة من غير ما تدور في مواقع كتير وتتلخبط.",
    briefEn: "SUMM directory of official ministry apps, gathered and sorted for your exact stage so you reach the right app fast without searching many sites.",
    featureAr: "مرتبة حسب مرحلتك بالضبط",
    featureEn: "Sorted for your exact stage",
    tile: "from-violet-500 to-violet-700",
  },
  {
    kind: "helpful",
    nameAr: "تطبيقات هتساعدك",
    nameEn: "Apps that help you",
    briefAr: "تطبيقات مجانية مختارة تساعدك تذاكر وتنظم وقتك وتطور مهاراتك. كل تطبيق مناسب لقسمك وكليتك، وشرحه بسيط عشان تبدأ تستخدمه على طول.",
    briefEn: "Hand-picked free apps to study, organize your time, and build skills. Each one matches your track and faculty, explained simply so you can start right away.",
    featureAr: "مناسبة لقسمك وكليتك",
    featureEn: "Matched to your track and faculty",
    tile: "from-teal-400 to-violet-600",
  },
  {
    kind: "helpful",
    nameAr: "مهارة-تك",
    nameEn: "Mahara-Tech",
    briefAr: "منصة معهد تكنولوجيا المعلومات للتعلم أونلاين. كورسات مجانية في البرمجة والتصميم والتسويق ومجالات تقنية كتير، تتعلمها على مهلك ومن أي مكان.",
    briefEn: "The IT Institute online learning platform. Free courses in programming, design, marketing, and many tech fields, at your own pace from anywhere.",
    featureAr: "من معهد تكنولوجيا المعلومات",
    featureEn: "From the IT Institute",
    tile: "from-violet-800 to-violet-950",
    site: "https://maharatech.gov.eg",
  },
];

const KIND_LABELS: Record<SlideKind, { ar: string; en: string }> = {
  summ: { ar: "SUMM بيعملك إيه", en: "What SUMM does for you" },
  ministry: { ar: "تطبيق وزاري رسمي", en: "Official ministry app" },
  helpful: { ar: "هيساعدك في دراستك", en: "Helps your studies" },
};

function KindIcon({ kind }: { kind: SlideKind }) {
  if (kind === "summ") {
    return (
      <svg aria-hidden="true" viewBox="0 0 24 24" className="h-9 w-9 text-white" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="11" cy="11" r="7" />
        <path d="m21 21-4.3-4.3M8 11l2 2 4-4" />
      </svg>
    );
  }
  if (kind === "ministry") {
    return (
      <svg aria-hidden="true" viewBox="0 0 24 24" className="h-9 w-9 text-white" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 21h18M4 18h16M6 18v-7M10 18v-7M14 18v-7M18 18v-7M12 3 3 9h18L12 3Z" />
      </svg>
    );
  }
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-9 w-9 text-white" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="7" height="7" rx="2" />
      <rect x="14" y="3" width="7" height="7" rx="2" />
      <rect x="3" y="14" width="7" height="7" rx="2" />
      <path d="M17.5 14v7M14 17.5h7" />
    </svg>
  );
}

export function HeroCarousel() {
  const { tr } = useLanguage();
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [logoOk, setLogoOk] = useState(true);
  const touchX = useRef<number | null>(null);

  const slide = SLIDES[index % SLIDES.length];
  const name = tr(slide.nameAr, slide.nameEn);
  const logo = slide.site ? officialFaviconUrl(slide.site) : null;

  useEffect(() => {
    setLogoOk(true);
  }, [slide]);

  useEffect(() => {
    if (paused || SLIDES.length < 2) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(
      () => setIndex((current) => (current + 1) % SLIDES.length),
      6000,
    );
    return () => window.clearInterval(timer);
  }, [paused]);

  return (
    <figure data-summ-hero-video className="mx-auto box-border w-full max-w-[430px] min-w-0">
      <div
        className="relative overflow-hidden rounded-[1.6rem] bg-gradient-to-br from-violet-950 via-violet-800 to-teal-700 p-2.5 shadow-lg"
        onPointerDown={(event) => {
          setPaused(true);
          touchX.current = event.clientX;
        }}
        onPointerUp={(event) => {
          if (touchX.current !== null) {
            const delta = event.clientX - touchX.current;
            if (Math.abs(delta) > 40) {
              setIndex(
                (current) =>
                  (current + (delta > 0 ? -1 : 1) + SLIDES.length) %
                  SLIDES.length,
              );
            }
          }
          touchX.current = null;
        }}
        onPointerLeave={() => setPaused(false)}
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        onFocus={() => setPaused(true)}
        onBlur={() => setPaused(false)}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-16 start-[-3rem] h-40 w-40 rounded-full bg-teal-300/30 blur-3xl"
        />
        <div
          key={index}
          className="summ-enter relative rounded-[1.25rem] bg-white px-4 py-4"
        >
          <div className="flex items-center gap-3">
            <span
              className={`flex h-16 w-16 shrink-0 sm:h-[72px] sm:w-[72px] items-center justify-center overflow-hidden rounded-[1.35rem] bg-gradient-to-br ${slide.tile} shadow-md ring-1 ring-black/5`}
            >
              {logo && logoOk ? (
                <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={logo}
                    alt=""
                    className="h-11 w-11 object-contain"
                    onError={() => setLogoOk(false)}
                  />
                </span>
              ) : (
                <KindIcon kind={slide.kind} />
              )}
            </span>
            <div className="min-w-0">
              <span className="inline-block max-w-full break-words rounded-full bg-violet-100 px-2.5 py-0.5 text-[11px] font-extrabold text-violet-800">
                {tr(KIND_LABELS[slide.kind].ar, KIND_LABELS[slide.kind].en)}
              </span>
              <p className="mt-1.5 break-words text-[21px] font-extrabold leading-7 text-slate-950">
                {name}
              </p>
            </div>
          </div>

          <p className="mt-3 break-words text-[14px] font-medium leading-7 sm:text-[14.5px] text-slate-600">
            {tr(slide.briefAr, slide.briefEn)}
          </p>

          <p className="mt-3 inline-flex max-w-full flex-wrap items-center gap-1.5 break-words rounded-full bg-teal-500/15 px-3 py-1.5 text-[13px] font-extrabold text-teal-800">
            <svg
              aria-hidden="true"
              viewBox="0 0 20 20"
              className="h-3.5 w-3.5 shrink-0"
              fill="none"
              stroke="currentColor"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M4 10.5 8 14.5 16 5.5" />
            </svg>
            {tr(slide.featureAr, slide.featureEn)}
          </p>
        </div>
      </div>
    </figure>
  );
}
