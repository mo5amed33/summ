"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { logoInitial, officialFaviconUrl } from "@/lib/logos";
import type { Stage } from "@/lib/taxonomy";

/**
 * Live interactive hero screen (replaces the static intro video):
 * auto-rotating cards for ministry apps, helpful apps, and SUMM
 * opportunities, filterable by stage (youth / secondary / university).
 * Rotation pauses on touch, hover, focus, and reduced-motion.
 */

type SlideKind = "ministry" | "helpful" | "opportunity";

type Slide = {
  kind: SlideKind;
  stages: Stage[];
  nameAr: string;
  nameEn: string;
  briefAr: string;
  briefEn: string;
  href: string;
  external?: boolean;
};

const SLIDES: Slide[] = [
  {
    kind: "ministry",
    stages: ["youth", "secondary", "university"],
    nameAr: "بوابة مصر الرقمية",
    nameEn: "Digital Egypt",
    briefAr: "خدمات حكومية رسمية أونلاين من مكان واحد.",
    briefEn: "Official government services online, in one place.",
    href: "https://digital.gov.eg",
    external: true,
  },
  {
    kind: "ministry",
    stages: ["youth", "secondary"],
    nameAr: "وزارة التربية والتعليم",
    nameEn: "Ministry of Education",
    briefAr: "أخبار ومنصات التعليم قبل الجامعي الرسمية.",
    briefEn: "Official pre-university education news and platforms.",
    href: "https://moe.gov.eg",
    external: true,
  },
  {
    kind: "ministry",
    stages: ["university"],
    nameAr: "وزارة التعليم العالي",
    nameEn: "Ministry of Higher Education",
    briefAr: "خدمات الجامعات والبحث العلمي الرسمية.",
    briefEn: "Official university and research services.",
    href: "https://mohesr.gov.eg",
    external: true,
  },
  {
    kind: "ministry",
    stages: ["youth", "secondary", "university"],
    nameAr: "تطبيقات الوزارات على SUMM",
    nameEn: "Ministry apps on SUMM",
    briefAr: "دليل التطبيقات الرسمية المناسبة لمرحلتك بالضبط.",
    briefEn: "Official apps matched to your exact stage.",
    href: "/ministry-apps",
  },
  {
    kind: "helpful",
    stages: ["youth", "secondary", "university"],
    nameAr: "تطبيقات هتساعدك",
    nameEn: "Apps that help you",
    briefAr: "أدوات مجانية للتعلم والتنظيم مناسبة لقسمك.",
    briefEn: "Free learning and productivity tools for your track.",
    href: "/university-apps",
  },
  {
    kind: "helpful",
    stages: ["secondary", "university"],
    nameAr: "مهارة-تك",
    nameEn: "Mahara-Tech",
    briefAr: "كورسات مجانية من معهد تكنولوجيا المعلومات.",
    briefEn: "Free courses from the Information Technology Institute.",
    href: "https://maharatech.gov.eg",
    external: true,
  },
  {
    kind: "opportunity",
    stages: ["youth"],
    nameAr: "فرص النشء",
    nameEn: "Youth opportunities",
    briefAr: "مسابقات وأنشطة مجانية مناسبة لسنك وصفك.",
    briefEn: "Free competitions and activities for your age and grade.",
    href: "/dashboard",
  },
  {
    kind: "opportunity",
    stages: ["secondary"],
    nameAr: "فرص الثانوي",
    nameEn: "Secondary opportunities",
    briefAr: "منح ومسابقات وتدريبات لصفك ونظامك بالضبط.",
    briefEn: "Scholarships, competitions, and trainings for your grade.",
    href: "/dashboard",
  },
  {
    kind: "opportunity",
    stages: ["university"],
    nameAr: "فرص الجامعة",
    nameEn: "University opportunities",
    briefAr: "منح وتدريبات ومسابقات لكليتك وسنتك الدراسية.",
    briefEn: "Scholarships, trainings, and competitions for your faculty.",
    href: "/dashboard",
  },
];

const STAGE_TABS: Array<{ value: Stage | "all"; ar: string; en: string }> = [
  { value: "all", ar: "الكل", en: "All" },
  { value: "youth", ar: "ناشئ", en: "Youth" },
  { value: "secondary", ar: "ثانوي", en: "Secondary" },
  { value: "university", ar: "جامعة", en: "University" },
];

const KIND_LABELS: Record<SlideKind, { ar: string; en: string }> = {
  ministry: { ar: "تطبيق وزاري", en: "Ministry app" },
  helpful: { ar: "هيساعدك", en: "Helpful app" },
  opportunity: { ar: "فرص SUMM", en: "SUMM opportunities" },
};

export function HeroCarousel() {
  const { tr } = useLanguage();
  const [stage, setStage] = useState<Stage | "all">("all");
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [logoOk, setLogoOk] = useState(true);
  const touchX = useRef<number | null>(null);

  const slides = useMemo(
    () =>
      stage === "all"
        ? SLIDES
        : SLIDES.filter((slide) => slide.stages.includes(stage)),
    [stage],
  );
  const slide = slides[index % slides.length];

  useEffect(() => {
    setIndex(0);
  }, [stage]);

  useEffect(() => {
    setLogoOk(true);
  }, [slide]);

  useEffect(() => {
    if (paused || slides.length < 2) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(
      () => setIndex((current) => (current + 1) % slides.length),
      4000,
    );
    return () => window.clearInterval(timer);
  }, [paused, slides.length]);

  const name = tr(slide.nameAr, slide.nameEn);
  const logo = slide.external ? officialFaviconUrl(slide.href) : null;

  return (
    <figure data-summ-hero-video className="min-w-0">
      <div
        className="overflow-hidden rounded-[20px] border border-slate-200 bg-slate-950 shadow-sm"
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
                  (current + (delta > 0 ? -1 : 1) + slides.length) %
                  slides.length,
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
        <div className="flex aspect-[4/3] w-full flex-col justify-between p-4 text-white sm:p-5">
          <div
            className="flex flex-wrap gap-1.5"
            role="tablist"
            aria-label={tr("المرحلة", "Stage")}
          >
            {STAGE_TABS.map((tab) => (
              <button
                key={tab.value}
                type="button"
                role="tab"
                aria-selected={stage === tab.value}
                onClick={() => setStage(tab.value)}
                className={`min-h-9 rounded-full px-3 py-1 text-[13px] font-bold transition ${
                  stage === tab.value
                    ? "bg-white text-slate-950"
                    : "bg-white/15 text-white hover:bg-white/25"
                }`}
              >
                {tr(tab.ar, tab.en)}
              </button>
            ))}
          </div>

          <div key={`${stage}-${index}`} className="summ-enter min-w-0">
            <span className="inline-block rounded-full bg-violet-600 px-2.5 py-0.5 text-[12px] font-bold">
              {tr(KIND_LABELS[slide.kind].ar, KIND_LABELS[slide.kind].en)}
            </span>
            <div className="mt-3 flex items-center gap-3">
              <span className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-white text-xl font-extrabold text-violet-800">
                {logo && logoOk ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={logo}
                    alt=""
                    className="h-9 w-9 object-contain"
                    onError={() => setLogoOk(false)}
                  />
                ) : (
                  logoInitial(name)
                )}
              </span>
              <div className="min-w-0">
                <p className="break-words text-lg font-extrabold leading-6">
                  {name}
                </p>
                <p className="mt-0.5 break-words text-[13.5px] leading-5 text-slate-200">
                  {tr(slide.briefAr, slide.briefEn)}
                </p>
              </div>
            </div>
            {slide.external ? (
              <a
                href={slide.href}
                target="_blank"
                rel="noreferrer"
                className="mt-4 inline-flex min-h-11 items-center rounded-full bg-white px-5 py-2 font-bold text-slate-950"
              >
                {tr("افتح", "Open")}
              </a>
            ) : (
              <Link
                href={slide.href}
                className="mt-4 inline-flex min-h-11 items-center rounded-full bg-white px-5 py-2 font-bold text-slate-950"
              >
                {tr("افتح", "Open")}
              </Link>
            )}
          </div>

          <div className="flex items-center justify-center gap-1.5">
            {slides.map((item, dotIndex) => (
              <button
                key={`${item.nameEn}-${dotIndex}`}
                type="button"
                aria-label={tr(item.nameAr, item.nameEn)}
                aria-current={dotIndex === index % slides.length || undefined}
                onClick={() => setIndex(dotIndex)}
                className={`h-2.5 rounded-full transition-all ${
                  dotIndex === index % slides.length
                    ? "w-6 bg-white"
                    : "w-2.5 bg-white/40 hover:bg-white/70"
                }`}
              />
            ))}
          </div>
        </div>
      </div>
      <figcaption className="mt-2 text-center text-[13px] font-bold text-slate-600">
        {tr(
          "SUMM — فرصتك الجاية مش هتضيع منك",
          "SUMM — your next opportunity won't pass you by",
        )}
      </figcaption>
    </figure>
  );
}
