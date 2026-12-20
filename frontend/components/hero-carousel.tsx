"use client";

import { useEffect, useRef, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { logoInitial, officialFaviconUrl } from "@/lib/logos";

/**
 * Live interactive hero screen: a large, realistic phone mockup that
 * auto-rotates simple explanations of the apps available on SUMM
 * (ministry apps and helpful apps only). No stage tabs and no open
 * button — it is a showcase, not navigation. Rotation pauses on
 * touch, hover, focus, and reduced-motion; swipe and dots still work.
 */

type SlideKind = "ministry" | "helpful";

type Slide = {
  kind: SlideKind;
  nameAr: string;
  nameEn: string;
  briefAr: string;
  briefEn: string;
  /** Official site, used only to fetch the real logo (favicon). */
  site?: string;
};

const SLIDES: Slide[] = [
  {
    kind: "ministry",
    nameAr: "بوابة مصر الرقمية",
    nameEn: "Digital Egypt",
    briefAr: "خدمات حكومية رسمية أونلاين من مكان واحد، من غير ما تلف على مكاتب.",
    briefEn: "Official government services online, in one place.",
    site: "https://digital.gov.eg",
  },
  {
    kind: "ministry",
    nameAr: "وزارة التربية والتعليم",
    nameEn: "Ministry of Education",
    briefAr: "أخبار ومنصات التعليم قبل الجامعي الرسمية للطلاب وأولياء الأمور.",
    briefEn: "Official pre-university education news and platforms.",
    site: "https://moe.gov.eg",
  },
  {
    kind: "ministry",
    nameAr: "وزارة التعليم العالي",
    nameEn: "Ministry of Higher Education",
    briefAr: "خدمات الجامعات والبحث العلمي الرسمية لطلاب الجامعة.",
    briefEn: "Official university and research services.",
    site: "https://mohesr.gov.eg",
  },
  {
    kind: "ministry",
    nameAr: "تطبيقات الوزارات على SUMM",
    nameEn: "Ministry apps on SUMM",
    briefAr: "دليل التطبيقات الرسمية المناسبة لمرحلتك بالضبط، مرتبة في مكان واحد.",
    briefEn: "Official apps matched to your exact stage, in one directory.",
  },
  {
    kind: "helpful",
    nameAr: "تطبيقات هتساعدك",
    nameEn: "Apps that help you",
    briefAr: "أدوات مجانية للتعلم والتنظيم مناسبة لقسمك وكليتك.",
    briefEn: "Free learning and productivity tools for your track.",
  },
  {
    kind: "helpful",
    nameAr: "مهارة-تك",
    nameEn: "Mahara-Tech",
    briefAr: "كورسات مجانية من معهد تكنولوجيا المعلومات في مجالات تقنية كتير.",
    briefEn: "Free courses from the Information Technology Institute.",
    site: "https://maharatech.gov.eg",
  },
];

const KIND_LABELS: Record<SlideKind, { ar: string; en: string }> = {
  ministry: { ar: "تطبيق وزاري", en: "Ministry app" },
  helpful: { ar: "هيساعدك", en: "Helpful app" },
};

export function HeroCarousel() {
  const { tr } = useLanguage();
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [logoOk, setLogoOk] = useState(true);
  const touchX = useRef<number | null>(null);

  const slide = SLIDES[index % SLIDES.length];

  useEffect(() => {
    setLogoOk(true);
  }, [slide]);

  useEffect(() => {
    if (paused || SLIDES.length < 2) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(
      () => setIndex((current) => (current + 1) % SLIDES.length),
      4000,
    );
    return () => window.clearInterval(timer);
  }, [paused]);

  const name = tr(slide.nameAr, slide.nameEn);
  const logo = slide.site ? officialFaviconUrl(slide.site) : null;
  const upcoming = [1, 2].map(
    (offset) => SLIDES[(index + offset) % SLIDES.length],
  );

  return (
    <figure data-summ-hero-video className="min-w-0">
      {/* Realistic phone mockup, deliberately large: it is the first
          thing on the homepage. */}
      <div
        className="relative mx-auto w-[min(94vw,430px)] rounded-[3rem] border border-slate-700 bg-slate-950 p-2.5 shadow-2xl"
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
          className="absolute -end-[3px] top-28 h-16 w-[3px] rounded bg-slate-700"
        />
        <span
          aria-hidden="true"
          className="absolute -start-[3px] top-24 h-10 w-[3px] rounded bg-slate-700"
        />
        <span
          aria-hidden="true"
          className="absolute -start-[3px] top-36 h-10 w-[3px] rounded bg-slate-700"
        />

        <div className="relative flex h-[min(80vh,720px)] min-h-[560px] w-full flex-col overflow-hidden rounded-[2.6rem] bg-gradient-to-b from-violet-800 via-slate-950 to-slate-950 text-white">
          {/* Notch + status bar */}
          <div
            aria-hidden="true"
            className="absolute left-1/2 top-2 z-10 h-6 w-28 -translate-x-1/2 rounded-full bg-black"
          />
          <div
            aria-hidden="true"
            className="flex items-center justify-between px-6 pt-3 text-[12px] font-bold text-white/90"
            dir="ltr"
          >
            <span>9:41</span>
            <span className="flex items-center gap-1.5">
              <span className="flex items-end gap-[2px]">
                {[4, 6, 8, 10].map((height) => (
                  <span
                    key={height}
                    className="w-[3px] rounded bg-white/90"
                    style={{ height }}
                  />
                ))}
              </span>
              <span className="ms-1 inline-block h-3 w-6 rounded-[4px] border border-white/70 p-[2px]">
                <span className="block h-full w-3/4 rounded-[2px] bg-white/90" />
              </span>
            </span>
          </div>

          {/* App header inside the phone */}
          <div className="px-5 pt-5">
            <p className="text-[13px] font-bold text-violet-200">
              {tr("تطبيقات موجودة على SUMM", "Apps available on SUMM")}
            </p>
            <p className="mt-1 text-xl font-extrabold leading-7">
              {tr("كل تطبيق، وشرحه ببساطة", "Every app, explained simply")}
            </p>
            <div
              aria-hidden="true"
              className="mt-3 flex items-center gap-2 rounded-full bg-white/10 px-4 py-2.5 text-[13px] text-white/60"
            >
              <span className="inline-block h-3.5 w-3.5 rounded-full border-2 border-white/50" />
              {tr("دوّر على تطبيق…", "Search for an app…")}
            </div>
          </div>

          {/* Current app, explained simply */}
          <div
            key={index}
            className="summ-enter mx-4 mt-5 rounded-[1.6rem] bg-white p-5 text-slate-900 shadow-lg"
          >
            <span className="inline-block rounded-full bg-violet-100 px-2.5 py-0.5 text-[12px] font-bold text-violet-800">
              {tr(KIND_LABELS[slide.kind].ar, KIND_LABELS[slide.kind].en)}
            </span>
            <div className="mt-4 flex items-center gap-3.5">
              <span className="flex h-[4.5rem] w-[4.5rem] shrink-0 items-center justify-center overflow-hidden rounded-[1.3rem] bg-violet-50 text-2xl font-extrabold text-violet-800 ring-1 ring-slate-200">
                {logo && logoOk ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={logo}
                    alt=""
                    className="h-11 w-11 object-contain"
                    onError={() => setLogoOk(false)}
                  />
                ) : (
                  logoInitial(name)
                )}
              </span>
              <p className="min-w-0 break-words text-[22px] font-extrabold leading-8">
                {name}
              </p>
            </div>
            <p className="mt-3 break-words text-[15px] leading-7 text-slate-600">
              {tr(slide.briefAr, slide.briefEn)}
            </p>
          </div>

          {/* Next apps peek, like a real app list */}
          <div aria-hidden="true" className="mx-4 mt-3 space-y-2">
            {upcoming.map((item) => (
              <div
                key={item.nameEn}
                className="flex items-center gap-3 rounded-2xl bg-white/10 px-4 py-3"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15 text-sm font-extrabold">
                  {logoInitial(tr(item.nameAr, item.nameEn))}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-[14px] font-bold">
                    {tr(item.nameAr, item.nameEn)}
                  </span>
                  <span className="block truncate text-[12px] text-white/60">
                    {tr(KIND_LABELS[item.kind].ar, KIND_LABELS[item.kind].en)}
                  </span>
                </span>
              </div>
            ))}
          </div>

          <div className="mt-auto px-5 pb-5 pt-4">
            <div className="flex items-center justify-center gap-1.5">
              {SLIDES.map((item, dotIndex) => (
                <button
                  key={item.nameEn}
                  type="button"
                  aria-label={tr(item.nameAr, item.nameEn)}
                  aria-current={dotIndex === index % SLIDES.length || undefined}
                  onClick={() => setIndex(dotIndex)}
                  className={`h-2.5 rounded-full transition-all ${
                    dotIndex === index % SLIDES.length
                      ? "w-6 bg-white"
                      : "w-2.5 bg-white/40 hover:bg-white/70"
                  }`}
                />
              ))}
            </div>
            {/* Home indicator */}
            <div
              aria-hidden="true"
              className="mx-auto mt-4 h-1.5 w-32 rounded-full bg-white/70"
            />
          </div>
        </div>
      </div>
      <figcaption className="mt-3 text-center text-[13px] font-bold text-slate-600">
        {tr(
          "SUMM — فرصتك الجاية مش هتضيع منك",
          "SUMM — your next opportunity won't pass you by",
        )}
      </figcaption>
    </figure>
  );
}
