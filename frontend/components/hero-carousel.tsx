"use client";

import { useEffect, useRef, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { logoInitial, officialFaviconUrl } from "@/lib/logos";

/**
 * Live interactive hero screen on one harmonious deep-violet surface.
 * It first explains what SUMM itself does, then shows the ministry and
 * free helpful apps SUMM gathers as small named logo grids. It explains
 * only: no stage tabs and no open buttons. Auto-rotation pauses on
 * touch/hover/focus and respects reduced-motion; swipe still works.
 * The register CTA lives directly under it in app/page.tsx.
 */

type SlideKind = "summ" | "ministry" | "helpful";

type AppLogo = {
  nameAr: string;
  nameEn: string;
  /** Official site, used only to fetch the real logo (favicon). */
  site: string;
  /** Direct official logo when the standard favicon path is missing/slow. */
  logo?: string;
};

type Slide = {
  kind: SlideKind;
  nameAr: string;
  nameEn: string;
  briefAr: string;
  briefEn: string;
  featureAr: string;
  featureEn: string;
  logos?: AppLogo[];
};

const MINISTRY_LOGOS: AppLogo[] = [
  { nameAr: "مصر الرقمية", nameEn: "Digital Egypt", site: "https://digital.gov.eg" },
  { nameAr: "التربية والتعليم", nameEn: "Education", site: "https://moe.gov.eg" },
  { nameAr: "التعليم العالي", nameEn: "Higher Education", site: "https://mohesr.gov.eg", logo: "https://mohesr.gov.eg/images/favicon_mohe.ico" },
  { nameAr: "التنسيق", nameEn: "Admission", site: "https://tansik.digital.gov.eg", logo: "https://digital.gov.eg/favicon.ico" },
  { nameAr: "الشباب والرياضة", nameEn: "Youth & Sports", site: "https://www.emys.gov.eg", logo: "https://www.emys.gov.eg/theme/images/logo-header88.png" },
  { nameAr: "الاتصالات", nameEn: "MCIT", site: "https://mcit.gov.eg" },
  { nameAr: "My NTRA", nameEn: "My NTRA", site: "https://www.tra.gov.eg", logo: "https://www.google.com/s2/favicons?domain=tra.gov.eg&sz=64" },
  { nameAr: "إذاعة القرآن", nameEn: "Quran Radio", site: "https://misrquran.gov.eg" },
];

const HELPFUL_LOGOS: AppLogo[] = [
  { nameAr: "بنك المعرفة", nameEn: "EKB", site: "https://www.ekb.eg", logo: "https://mohesr.gov.eg/images/pic_main/ekb-2.png" },
  { nameAr: "ذاكر", nameEn: "Zaker", site: "https://study.ekb.eg", logo: "https://mohesr.gov.eg/images/pic_main/ekb-2.png" },
  { nameAr: "مدرستنا بلس", nameEn: "Madrasetna Plus", site: "https://moe.gov.eg" },
  { nameAr: "البث المباشر", nameEn: "Live Classes", site: "https://stream.moe.gov.eg" },
  { nameAr: "إدراك", nameEn: "Edraak", site: "https://edraak.org", logo: "https://www.google.com/s2/favicons?domain=edraak.org&sz=64" },
  { nameAr: "خان أكاديمي", nameEn: "Khan Academy", site: "https://www.khanacademy.org" },
  { nameAr: "رواق", nameEn: "Rwaq", site: "https://rwaq.org" },
  { nameAr: "مهارة-تك", nameEn: "Mahara-Tech", site: "https://maharatech.gov.eg", logo: "https://www.google.com/s2/favicons?domain=maharatech.gov.eg&sz=64" },
];

const SLIDES: Slide[] = [
  {
    kind: "summ",
    nameAr: "SUMM بيدورلك على الفرص",
    nameEn: "SUMM finds opportunities for you",
    briefAr:
      "SUMM بيدور كل يوم على المنح والتدريبات والمسابقات المجانية من مصادر رسمية. بيجمعها ويفلترها ويراجعها قبل ما توصلك، عشان متضيعش فرصة مناسبة ليك.",
    briefEn:
      "SUMM searches daily for free scholarships, trainings, and competitions from official sources, filters and reviews them before they reach you, so you never miss one that fits.",
    featureAr: "بحث وفلترة ومراجعة قبل ما توصلك",
    featureEn: "Searched, filtered, and reviewed for you",
  },
  {
    kind: "summ",
    nameAr: "وبينظمها حسب مرحلتك بالضبط",
    nameEn: "And organizes them for your exact stage",
    briefAr:
      "كل فرصة بتتصنف حسب مرحلتك وسنتك ومسارك أو كليتك. اللي يظهرلك هو المناسب ليك بس، من غير زحمة فرص مش بتاعتك ولا لخبطة.",
    briefEn:
      "Every opportunity is sorted by your stage, year, and track or faculty. You only see what fits you, with no clutter from other segments.",
    featureAr: "مرحلة وسنة ومسار بالضبط",
    featureEn: "Exact stage, year, and track",
  },
  {
    kind: "summ",
    nameAr: "وبينظم وقتك وتاسكاتك",
    nameEn: "And organizes your time and tasks",
    briefAr:
      "احفظ الفرص اللي عجبتك وتابع مواعيدها النهائية في مكان واحد. SUMM بينظم تاسكاتك ويفكرك قبل ما أي معاد يقفل، عشان تقدم في الوقت الصح.",
    briefEn:
      "Save the opportunities you like and track their deadlines in one place. SUMM organizes your tasks and reminds you before anything closes, so you apply on time.",
    featureAr: "تاسكات ومواعيد وتذكير قبل القفل",
    featureEn: "Tasks, deadlines, and closing reminders",
  },
  {
    kind: "helpful",
    nameAr: "وبيجمعلك تطبيقات هتساعدك مجانًا",
    nameEn: "And gathers free apps that help you",
    briefAr:
      "بنك المعرفة وذاكر ومدرستنا بلس وإدراك وخان أكاديمي ورواق ومهارة-تك وغيرها. تطبيقات ومنصات مجانية تذاكر وتطور مهاراتك منها، وكلها متجمعة ومرتبة ليك.",
    briefEn:
      "EKB, Zaker, Madrasetna Plus, Edraak, Khan Academy, Rwaq, Mahara-Tech, and more. Free apps and platforms to study and build skills, gathered and sorted for you.",
    featureAr: "تسجيل واستخدام مجاني",
    featureEn: "Free to join and use",
    logos: HELPFUL_LOGOS,
  },
  {
    kind: "ministry",
    nameAr: "وبيجمعلك التطبيقات الوزارية",
    nameEn: "And gathers ministry apps for you",
    briefAr:
      "مصر الرقمية والتربية والتعليم والتعليم العالي والتنسيق والشباب والرياضة وغيرها، كلها رسمية ومرتبة حسب مرحلتك عشان توصل للتطبيق الصح بسرعة.",
    briefEn:
      "Digital Egypt, Education, Higher Education, Admission, Youth & Sports, and more — all official and sorted for your stage so you reach the right app fast.",
    featureAr: "تطبيقات رسمية في مكان واحد",
    featureEn: "Official apps in one place",
    logos: MINISTRY_LOGOS,
  },
];

const KIND_LABELS: Record<SlideKind, { ar: string; en: string }> = {
  summ: { ar: "SUMM بيعملك إيه", en: "What SUMM does for you" },
  ministry: { ar: "تطبيقات وزارية رسمية", en: "Official ministry apps" },
  helpful: { ar: "تطبيقات مجانية هتساعدك", en: "Free apps that help you" },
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

function LogoTile({ app }: { app: AppLogo }) {
  const { tr } = useLanguage();
  const [logoOk, setLogoOk] = useState(true);
  const logo = app.logo ?? officialFaviconUrl(app.site);
  const name = tr(app.nameAr, app.nameEn);

  return (
    <li
      aria-label={name}
      title={name}
      className="flex min-w-0 items-center justify-center rounded-2xl bg-white/10 p-2 ring-1 ring-white/10"
    >
      <span className="flex aspect-square w-full max-w-[72px] shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-white shadow-sm">
        {logo && logoOk ? (
          // Official-domain favicons are the apps' real logos.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={logo}
            alt=""
            width={56}
            height={56}
            className="h-14 w-14 object-contain"
            loading="eager"
            referrerPolicy="no-referrer"
            decoding="async"
            onError={() => setLogoOk(false)}
          />
        ) : (
          <span aria-hidden="true" className="text-xl font-extrabold text-violet-800">
            {logoInitial(name)}
          </span>
        )}
      </span>
    </li>
  );
}

export function HeroCarousel() {
  const { tr } = useLanguage();
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const touchX = useRef<number | null>(null);

  const slide = SLIDES[index % SLIDES.length];
  const name = tr(slide.nameAr, slide.nameEn);

  useEffect(() => {
    // Warm the logo cache in idle time so collection slides appear
    // instantly instead of popping logos in one by one.
    const preload = () => {
      for (const app of [...HELPFUL_LOGOS, ...MINISTRY_LOGOS]) {
        const src = app.logo ?? officialFaviconUrl(app.site);
        if (src) {
          const image = new Image();
          image.referrerPolicy = "no-referrer";
          image.src = src;
        }
      }
    };
    const idle = window.requestIdleCallback?.(preload, { timeout: 1500 });
    const timer = idle === undefined ? window.setTimeout(preload, 300) : undefined;
    return () => {
      if (idle !== undefined) window.cancelIdleCallback?.(idle);
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, []);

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
        className="relative overflow-hidden rounded-[1.6rem] bg-[#24136f] p-2.5 shadow-lg ring-1 ring-violet-950/20"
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
          key={index}
          className="summ-enter relative flex h-[288px] flex-col rounded-[1.25rem] bg-[#24136f] px-4 py-4 ring-1 ring-white/10"
        >
          {slide.logos ? (
            <ul
              aria-label={name}
              className="grid h-full w-full grid-cols-4 grid-rows-2 gap-2"
            >
              {slide.logos.map((app) => (
                <LogoTile key={app.site} app={app} />
              ))}
            </ul>
          ) : (
            <>
            <div className="flex items-center gap-3">
              <span className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-[1.35rem] bg-white/10 shadow-md ring-1 ring-white/15 sm:h-[72px] sm:w-[72px]">
                <KindIcon kind={slide.kind} />
              </span>
              <div className="min-w-0">
                <span className="inline-block max-w-full break-words rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-extrabold text-teal-200 ring-1 ring-white/10">
                  {tr(KIND_LABELS[slide.kind].ar, KIND_LABELS[slide.kind].en)}
                </span>
                <p className="mt-1.5 break-words text-[21px] font-extrabold leading-7 text-white">
                  {name}
                </p>
              </div>
            </div>

            <p className="mt-3 break-words text-[14px] font-medium leading-7 text-violet-100/90 sm:text-[14.5px]">
              {tr(slide.briefAr, slide.briefEn)}
            </p>

            <p className="mt-auto inline-flex self-start max-w-full flex-wrap items-center gap-1.5 break-words rounded-full bg-teal-400/15 px-3 py-1.5 text-[13px] font-extrabold text-teal-100 ring-1 ring-teal-300/20">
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
            </>
          )}
        </div>
      </div>
    </figure>
  );
}
