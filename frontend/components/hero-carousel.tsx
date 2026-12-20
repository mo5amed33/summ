"use client";

import { useEffect, useRef, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { logoInitial, officialFaviconUrl } from "@/lib/logos";
import { SummMark } from "@/components/summ-logo";

/**
 * Live interactive hero screen, redesigned as a clean showcase:
 * a large realistic phone on a SUMM-branded stage, one app per
 * slide — big logo, name, one short line, one feature. No stage
 * tabs and no open button; it explains, it does not navigate.
 * Auto-rotates, pauses on touch/hover/focus/reduced-motion,
 * swipe and dots still work. The register CTA lives directly
 * under it in app/page.tsx.
 */

type SlideKind = "ministry" | "helpful";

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
  ministry: { ar: "تطبيق وزاري رسمي", en: "Official ministry app" },
  helpful: { ar: "هيساعدك في دراستك", en: "Helps your studies" },
};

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
      3500,
    );
    return () => window.clearInterval(timer);
  }, [paused]);

  return (
    <figure data-summ-hero-video className="min-w-0">
      {/* SUMM-branded stage behind the phone */}
      <div className="relative mx-auto max-w-xl overflow-hidden rounded-[2rem] bg-gradient-to-b from-violet-950 via-violet-900 to-violet-700 px-4 pb-8 pt-10 shadow-xl sm:px-8">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 start-[-4rem] h-72 w-72 rounded-full bg-teal-400/30 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-28 end-[-4rem] h-80 w-80 rounded-full bg-violet-400/40 blur-3xl"
        />
        <svg
          aria-hidden="true"
          viewBox="0 0 200 200"
          className="pointer-events-none absolute -top-16 end-[-3rem] h-56 w-56 text-white opacity-10"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.2"
        >
          <circle cx="100" cy="100" r="92" />
          <circle cx="100" cy="100" r="64" />
          <circle cx="100" cy="100" r="36" />
        </svg>

        <p className="relative text-center text-[15px] font-extrabold text-teal-200">
          {tr("تطبيقات موجودة على SUMM", "Apps available on SUMM")}
        </p>
        <p className="relative mt-1 text-center text-2xl font-extrabold leading-9 text-white sm:text-[28px]">
          {tr("كل تطبيق، وشرحه في ثواني", "Every app, explained in seconds")}
        </p>

        {/* Realistic phone, deliberately large */}
        <div
          className="relative mx-auto mt-7 w-[min(94vw,520px)] rounded-[2.2rem] bg-slate-950 p-[10px] shadow-[0_35px_70px_-20px_rgba(0,0,0,0.65)] ring-1 ring-white/20"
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
          {/* Side buttons */}
          <span
            aria-hidden="true"
            className="absolute -end-[3px] top-32 h-20 w-[3px] rounded bg-slate-800"
          />
          <span
            aria-hidden="true"
            className="absolute -start-[3px] top-28 h-12 w-[3px] rounded bg-slate-800"
          />
          <span
            aria-hidden="true"
            className="absolute -start-[3px] top-44 h-12 w-[3px] rounded bg-slate-800"
          />

          <div className="relative flex aspect-[4/4.6] w-full flex-col overflow-hidden rounded-[1.9rem] sm:aspect-[4/3.9] bg-gradient-to-b from-violet-50 via-white to-teal-50">
            {/* Dynamic island + status bar */}
            <div
              aria-hidden="true"
              className="absolute left-1/2 top-2.5 z-10 h-[26px] w-24 -translate-x-1/2 rounded-full bg-black"
            />
            <div
              aria-hidden="true"
              className="flex items-center justify-between px-7 pt-3.5 text-[13px] font-bold text-slate-900"
              dir="ltr"
            >
              <span>9:41</span>
              <span className="flex items-center gap-1.5">
                <span className="flex items-end gap-[2px]">
                  {[4, 6, 8, 10].map((height) => (
                    <span
                      key={height}
                      className="w-[3px] rounded bg-slate-900"
                      style={{ height }}
                    />
                  ))}
                </span>
                <span className="ms-1 inline-block h-3 w-6 rounded-[4px] border border-slate-900/60 p-[2px]">
                  <span className="block h-full w-3/4 rounded-[2px] bg-slate-900" />
                </span>
              </span>
            </div>

            {/* SUMM header inside the phone */}
            <div className="mt-4 flex items-center gap-2 px-5">
              <SummMark className="h-7 w-7" />
              <span className="text-[15px] font-extrabold text-slate-900">
                SUMM
              </span>
              <span className="ms-auto rounded-full bg-teal-100 px-2.5 py-1 text-[11px] font-extrabold text-teal-800">
                {tr("مجاني", "Free")}
              </span>
            </div>

            {/* One app per slide: big logo, name, one line, one feature */}
            <div
              key={index}
              className="summ-enter flex flex-1 flex-col items-center justify-center px-6 text-center"
            >
              <span
                className={`flex h-28 w-28 items-center justify-center overflow-hidden rounded-[2.4rem] bg-gradient-to-br ${slide.tile} shadow-[0_20px_40px_-12px_rgba(69,39,214,0.55)] ring-1 ring-black/5`}
              >
                {logo && logoOk ? (
                  <span className="flex h-20 w-20 items-center justify-center rounded-[1.8rem] bg-white shadow-inner">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={logo}
                      alt=""
                      className="h-16 w-16 object-contain"
                      onError={() => setLogoOk(false)}
                    />
                  </span>
                ) : (
                  <span className="text-6xl font-extrabold text-white">
                    {logoInitial(name)}
                  </span>
                )}
              </span>

              <span className="mt-6 inline-block rounded-full bg-violet-100 px-3 py-1 text-[12px] font-extrabold text-violet-800">
                {tr(KIND_LABELS[slide.kind].ar, KIND_LABELS[slide.kind].en)}
              </span>
              <p className="mt-3 break-words text-[30px] font-extrabold leading-[2.6rem] text-slate-950">
                {name}
              </p>
              <p className="mt-3 max-w-md break-words text-[16.5px] font-medium leading-8 text-slate-600">
                {tr(slide.briefAr, slide.briefEn)}
              </p>
              <p className="mt-5 inline-flex items-center gap-2 rounded-full bg-teal-500/15 px-4 py-2 text-[14px] font-extrabold text-teal-800">
                <svg
                  aria-hidden="true"
                  viewBox="0 0 20 20"
                  className="h-4 w-4 shrink-0"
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
        </div>
      </div>

      <figcaption className="mt-4 text-center text-[14px] font-extrabold text-slate-700">
        {tr(
          "SUMM — فرصتك الجاية مش هتضيع منك",
          "SUMM — your next opportunity won't pass you by",
        )}
      </figcaption>
    </figure>
  );
}
