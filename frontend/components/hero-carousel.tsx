"use client";

import { useEffect, useRef, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { logoInitial } from "@/lib/logos";

/**
 * Live interactive hero screen, laid out in code after Mohamed's two
 * reference designs (the screenshots themselves are NOT used):
 * one deep-violet (#26136e) rounded panel, a centered pill badge on
 * top, a big rounded icon tile beside a two-line bold white title,
 * then — for the collection slides — a dense grid of small logo
 * tiles (7×5 dark tiles for free helpful apps, 9×5 white tiles with
 * tiny labels for ministry apps). Every slide shares the exact same
 * fixed height so the screen never jumps in size between slides.
 * It explains only: no stage tabs and no open buttons. Auto-rotation
 * pauses on touch/hover/focus and respects reduced-motion; swipe
 * still works. The register CTA lives directly under it in page.tsx.
 */

type SlideKind = "summ" | "ministry" | "helpful";

type AppLogo = {
  nameAr: string;
  nameEn: string;
  /** Official domain, used only to fetch the real logo (favicon). */
  domain?: string;
};

type Slide = {
  kind: SlideKind;
  visual?: "search" | "sort" | "tasks";
  nameAr: string;
  nameEn: string;
  briefAr: string;
  briefEn: string;
  featureAr: string;
  featureEn: string;
  logos?: AppLogo[];
};

/** Real logo from the app's official domain. Google's favicon CDN is
 *  first (fast + cached); domains it 404s on fall back to icon.horse,
 *  then to a letter tile — so no tile ever shows a broken image. */
const GOOGLE_MISSING = new Set([
  "culture.gov.eg", "easypay.com.eg", "eeaa.gov.eg", "egyptpost.org",
  "emys.gov.eg", "epsf.org.eg", "experienceegypt.eg", "gov.eg",
  "hcww.com.eg", "health.gov.eg", "instapay.eg", "manpower.gov.eg",
  "mcit.gov.eg", "moe.gov.eg", "moee.gov.eg", "rera.gov.eg",
  "tansik.digital.gov.eg", "tourism.gov.eg",
]);

function logoSources(app: AppLogo): string[] {
  if (!app.domain) return [];
  const google = `https://www.google.com/s2/favicons?domain=${app.domain}&sz=64`;
  const horse = `https://icon.horse/icon/${app.domain}`;
  return GOOGLE_MISSING.has(app.domain) ? [horse, google] : [google, horse];
}

function logoUrl(app: AppLogo): string | null {
  return logoSources(app)[0] ?? null;
}

/** 35 free apps that help secondary + university students (7×5). */
const HELPFUL_LOGOS: AppLogo[] = [
  { nameAr: "إدراك", nameEn: "Edraak", domain: "edraak.org" },
  { nameAr: "GitHub", nameEn: "GitHub", domain: "github.com" },
  { nameAr: "Microsoft Azure", nameEn: "Microsoft Azure", domain: "azure.microsoft.com" },
  { nameAr: "Figma", nameEn: "Figma", domain: "figma.com" },
  { nameAr: "Notion", nameEn: "Notion", domain: "notion.so" },
  { nameAr: "Zotero", nameEn: "Zotero", domain: "zotero.org" },
  { nameAr: "Overleaf", nameEn: "Overleaf", domain: "overleaf.com" },
  { nameAr: "Canva", nameEn: "Canva", domain: "canva.com" },
  { nameAr: "Trello", nameEn: "Trello", domain: "trello.com" },
  { nameAr: "Obsidian", nameEn: "Obsidian", domain: "obsidian.md" },
  { nameAr: "MIT OpenCourseWare", nameEn: "MIT OpenCourseWare", domain: "ocw.mit.edu" },
  { nameAr: "edX", nameEn: "edX", domain: "edx.org" },
  { nameAr: "Coursera", nameEn: "Coursera", domain: "coursera.org" },
  { nameAr: "Microsoft Learn", nameEn: "Microsoft Learn", domain: "learn.microsoft.com" },
  { nameAr: "AWS Educate", nameEn: "AWS Educate", domain: "aws.amazon.com" },
  { nameAr: "Kaggle", nameEn: "Kaggle", domain: "kaggle.com" },
  { nameAr: "EgyptInnovate", nameEn: "EgyptInnovate", domain: "egyptinnovate.com" },
  { nameAr: "Creativa", nameEn: "Creativa", domain: "creativa.gov.eg" },
  { nameAr: "DAAD", nameEn: "DAAD", domain: "daad.de" },
  { nameAr: "Fulbright", nameEn: "Fulbright", domain: "fulbright-egypt.org" },
  { nameAr: "AMIDEAST", nameEn: "AMIDEAST", domain: "amideast.org" },
  { nameAr: "EducationUSA", nameEn: "EducationUSA", domain: "educationusa.state.gov" },
  { nameAr: "Erasmus+", nameEn: "Erasmus+", domain: "erasmus-plus.ec.europa.eu" },
  { nameAr: "INJAZ", nameEn: "INJAZ", domain: "injaz-egypt.org" },
  { nameAr: "Enactus", nameEn: "Enactus", domain: "enactus.org" },
  { nameAr: "Wuzzuf", nameEn: "Wuzzuf", domain: "wuzzuf.net" },
  { nameAr: "Unity", nameEn: "Unity", domain: "unity.com" },
  { nameAr: "OpenStax", nameEn: "OpenStax", domain: "openstax.org" },
  { nameAr: "WHO Academy", nameEn: "WHO Academy", domain: "who.int" },
  { nameAr: "EPSF", nameEn: "EPSF", domain: "epsf.org.eg" },
  { nameAr: "IPSF", nameEn: "IPSF", domain: "ipsf.org" },
  { nameAr: "Siemens SCE", nameEn: "Siemens SCE", domain: "siemens.com" },
  { nameAr: "MATLAB Onramp", nameEn: "MATLAB Onramp", domain: "mathworks.com" },
  { nameAr: "Schneider Electric", nameEn: "Schneider Electric", domain: "se.com" },
  { nameAr: "IEEE", nameEn: "IEEE", domain: "ieee.org" },
];

/** 45 official ministry / government apps (9×5). */
const MINISTRY_LOGOS: AppLogo[] = [
  { nameAr: "مصر الرقمية", nameEn: "Digital Egypt", domain: "digital.gov.eg" },
  { nameAr: "الهوية الرقمية", nameEn: "Egypt Pass", domain: "digital.gov.eg" },
  { nameAr: "My NTRA", nameEn: "My NTRA", domain: "tra.gov.eg" },
  { nameAr: "إذاعة القرآن", nameEn: "Quran Radio", domain: "misrquran.gov.eg" },
  { nameAr: "لغات", nameEn: "Loghat", domain: "mcit.gov.eg" },
  { nameAr: "كتاب", nameEn: "Kitab", domain: "digital.gov.eg" },
  { nameAr: "قصر الثقافة", nameEn: "eSAKAFA", domain: "culture.gov.eg" },
  { nameAr: "كرنك تشات", nameEn: "Karnak Chat", domain: "tourism.gov.eg" },
  { nameAr: "واصل", nameEn: "WASEL", domain: "mcit.gov.eg" },
  { nameAr: "في خدمتك", nameEn: "Fi Khedmetak", domain: "gov.eg" },
  { nameAr: "MOIEG-PASS", nameEn: "MOIEG-PASS", domain: "moi.gov.eg" },
  { nameAr: "البريد المصري", nameEn: "Egypt Post", domain: "egyptpost.org" },
  { nameAr: "بريدي", nameEn: "Bareedi", domain: "egyptpost.org" },
  { nameAr: "Easy Pay", nameEn: "Easy Pay", domain: "easypay.com.eg" },
  { nameAr: "إنستاباي", nameEn: "InstaPay", domain: "instapay.eg" },
  { nameAr: "100 مليون صحة", nameEn: "100 Million Seha", domain: "health.gov.eg" },
  { nameAr: "مدرستنا بلس", nameEn: "Madrasetna Plus", domain: "moe.gov.eg" },
  { nameAr: "فهيم", nameEn: "Faheem AI", domain: "moe.gov.eg" },
  { nameAr: "5 ثواني", nameEn: "5 Seconds", domain: "gov.eg" },
  { nameAr: "ادرس في مصر", nameEn: "Study in Egypt", domain: "study-in-egypt.gov.eg" },
  { nameAr: "IDSC", nameEn: "IDSC", domain: "idsc.gov.eg" },
  { nameAr: "حقائق", nameEn: "Haqaiq", domain: "idsc.gov.eg" },
  { nameAr: "Experience Egypt", nameEn: "Experience Egypt", domain: "experienceegypt.eg" },
  { nameAr: "سكك حديد مصر", nameEn: "Egyptian Railways", domain: "enr.gov.eg" },
  { nameAr: "كهرباء مصر", nameEn: "Egypt Electricity", domain: "moee.gov.eg" },
  { nameAr: "125 مياه الشرب", nameEn: "HCWW 125", domain: "hcww.com.eg" },
  { nameAr: "عمل توكيل", nameEn: "Power of Attorney", domain: "rera.gov.eg" },
  { nameAr: "وزارة الداخلية", nameEn: "Ministry of Interior", domain: "moi.gov.eg" },
  { nameAr: "الفاتورة الإلكترونية", nameEn: "eInvoicing", domain: "eta.gov.eg" },
  { nameAr: "نافذة", nameEn: "Nafeza", domain: "nafeza.gov.eg" },
  { nameAr: "دوانة", nameEn: "EDA Dawana", domain: "edaegypt.gov.eg" },
  { nameAr: "دستور الدواء", nameEn: "Pharmacopoeia", domain: "edaegypt.gov.eg" },
  { nameAr: "بالمصري", nameEn: "Bel Masry", domain: "gov.eg" },
  { nameAr: "IDEIA", nameEn: "IDEIA", domain: "eeaa.gov.eg" },
  { nameAr: "منصة العمل", nameEn: "Work Platform", domain: "manpower.gov.eg" },
  { nameAr: "إي تدوير", nameEn: "E-Tadweer", domain: "eeaa.gov.eg" },
  { nameAr: "المواد التعليمية", nameEn: "Learning Materials", domain: "moe.gov.eg" },
  { nameAr: "براعم مصر الرقمية", nameEn: "Digital Egypt Marvels", domain: "mcit.gov.eg" },
  { nameAr: "أشبال مصر الرقمية", nameEn: "Digital Egypt Cubs", domain: "mcit.gov.eg" },
  { nameAr: "مواد الثانوي", nameEn: "Secondary Materials", domain: "moe.gov.eg" },
  { nameAr: "مناهج الثانوية", nameEn: "Secondary Curricula", domain: "moe.gov.eg" },
  { nameAr: "التنسيق الإلكتروني", nameEn: "Admission", domain: "tansik.digital.gov.eg" },
  { nameAr: "بوابة اشترك", nameEn: "Youth Subscribe", domain: "emys.gov.eg" },
  { nameAr: "Microsoft 365", nameEn: "Microsoft 365", domain: "microsoft.com" },
  { nameAr: "مهارة-تك", nameEn: "Mahara-Tech", domain: "maharatech.gov.eg" },
];

const SLIDES: Slide[] = [
  {
    kind: "summ",
    visual: "search",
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
    visual: "sort",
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
    visual: "tasks",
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
    briefAr: "",
    briefEn: "",
    featureAr: "تسجيل واستخدام مجاني",
    featureEn: "Free to join and use",
    logos: HELPFUL_LOGOS,
  },
  {
    kind: "ministry",
    nameAr: "وبيجمعلك التطبيقات الوزارية",
    nameEn: "And gathers ministry apps for you",
    briefAr: "",
    briefEn: "",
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
  const className = "h-9 w-9 text-white";
  if (kind === "summ") {
    return (
      <svg aria-hidden="true" viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="11" cy="11" r="7" />
        <path d="m21 21-4.3-4.3M8 11l2 2 4-4" />
      </svg>
    );
  }
  if (kind === "ministry") {
    return (
      <svg aria-hidden="true" viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 21h18M4 18h16M6 18v-7M10 18v-7M14 18v-7M18 18v-7M12 3 3 9h18L12 3Z" />
      </svg>
    );
  }
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="7" height="7" rx="2" />
      <rect x="14" y="3" width="7" height="7" rx="2" />
      <rect x="3" y="14" width="7" height="7" rx="2" />
      <path d="M17.5 14v7M14 17.5h7" />
    </svg>
  );
}

function LogoImg({ app, name }: { app: AppLogo; name: string }) {
  const sources = logoSources(app);
  const [sourceIndex, setSourceIndex] = useState(0);
  const logo = sources[sourceIndex];
  if (!logo) {
    return (
      <span aria-hidden="true" className="text-sm font-extrabold text-violet-800">
        {logoInitial(name)}
      </span>
    );
  }
  return (
    // Official-domain favicons are the apps' real logos.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={logo}
      alt=""
      width={40}
      height={40}
      className="max-h-full max-w-full object-contain"
      loading="eager"
      referrerPolicy="no-referrer"
      decoding="async"
      onError={() => setSourceIndex((current) => current + 1)}
    />
  );
}

/** Helpful slide tile: dark violet tile, logo + tiny name inside. */
function HelpfulTile({ app }: { app: AppLogo }) {
  const { tr } = useLanguage();
  const name = tr(app.nameAr, app.nameEn);
  return (
    <li
      aria-label={name}
      title={name}
      className="flex min-h-0 min-w-0 flex-col items-center justify-center gap-0.5 overflow-hidden rounded-lg bg-white/[0.07] px-0.5 py-1 ring-1 ring-white/[0.06]"
    >
      <span className="flex min-h-0 w-full flex-1 items-center justify-center overflow-hidden rounded-md bg-white p-0.5">
        <LogoImg app={app} name={name} />
      </span>
      <span className="w-full truncate text-center text-[7px] font-bold leading-[9px] text-white/85">
        {name}
      </span>
    </li>
  );
}

/** Ministry slide tile: white rounded tile, tiny label under it. */
function MinistryTile({ app }: { app: AppLogo }) {
  const { tr } = useLanguage();
  const name = tr(app.nameAr, app.nameEn);
  return (
    <li
      aria-label={name}
      title={name}
      className="flex min-h-0 min-w-0 flex-col items-center justify-start gap-0.5 overflow-hidden"
    >
      <span className="flex min-h-0 w-full flex-1 items-center justify-center overflow-hidden rounded-lg bg-white p-1 shadow-sm">
        <LogoImg app={app} name={name} />
      </span>
      <span className="w-full truncate text-center text-[6.5px] font-bold leading-[8px] text-white/85">
        {name}
      </span>
    </li>
  );
}

/** Tiny animated illustration filling the empty space on SUMM slides.
 *  Fixed height, so the screen size never changes. */
function SlideVisual({ visual }: { visual: NonNullable<Slide["visual"]> }) {
  const { tr } = useLanguage();
  if (visual === "search") {
    return (
      <div aria-hidden="true" className="relative mx-auto mt-3 flex h-[92px] w-full max-w-[300px] items-center justify-center gap-2.5">
        {[0, 1, 2].map((card) => (
          <span key={card} className="flex h-16 w-[76px] flex-col gap-1.5 rounded-xl bg-white/10 p-2 ring-1 ring-white/10">
            <span className="h-2 w-8 rounded-full bg-teal-300/80" />
            <span className="h-1.5 w-full rounded-full bg-white/35" />
            <span className="h-1.5 w-4/5 rounded-full bg-white/25" />
            <span className="mt-auto h-1.5 w-10 rounded-full bg-amber-300/80" />
          </span>
        ))}
        <svg viewBox="0 0 24 24" className="summ-hero-lens absolute top-1 h-10 w-10 text-teal-200 drop-shadow" fill="rgba(45,212,191,0.15)" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
          <circle cx="11" cy="11" r="7" />
          <path d="m21 21-4.3-4.3" fill="none" />
        </svg>
      </div>
    );
  }
  if (visual === "sort") {
    const groups = [tr("مرحلة", "Stage"), tr("سنة", "Year"), tr("مسار", "Track")];
    return (
      <div aria-hidden="true" className="mx-auto mt-3 flex h-[92px] w-full max-w-[300px] items-start justify-center gap-2.5">
        {groups.map((label, group) => (
          <span key={label} className="flex w-[76px] flex-col items-center gap-1.5 rounded-xl bg-white/[0.06] p-2 ring-1 ring-white/10">
            <span className="rounded-full bg-teal-400/20 px-2 py-0.5 text-[10px] font-extrabold text-teal-100">{label}</span>
            {[0, 1].map((card) => (
              <span
                key={card}
                className="summ-hero-sort h-3.5 w-full rounded-md bg-white/20"
                style={{ animationDelay: `${group * 350 + card * 180}ms` }}
              />
            ))}
          </span>
        ))}
      </div>
    );
  }
  return (
    <div aria-hidden="true" className="mx-auto mt-3 flex h-[92px] w-full max-w-[300px] items-center justify-center gap-4">
      <svg viewBox="0 0 24 24" className="h-16 w-16 shrink-0 text-teal-200" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
        <circle cx="12" cy="12" r="9" className="text-white/40" />
        <path d="M12 7v5l3.5 2" className="summ-hero-clock-hand" style={{ transformOrigin: "12px 12px" }} />
      </svg>
      <span className="flex w-[150px] flex-col gap-2">
        {[0, 1, 2].map((task) => (
          <span key={task} className="flex items-center gap-2 rounded-lg bg-white/10 px-2 py-1.5 ring-1 ring-white/10">
            <svg viewBox="0 0 20 20" className="summ-hero-check h-3.5 w-3.5 shrink-0 text-teal-300" style={{ animationDelay: `${task * 700}ms` }} fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 10.5 8 14.5 16 5.5" />
            </svg>
            <span className="h-1.5 flex-1 rounded-full bg-white/35" />
          </span>
        ))}
      </span>
    </div>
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
        const src = logoUrl(app);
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
        className="relative overflow-hidden rounded-[2rem] bg-[#26136e] shadow-lg ring-1 ring-violet-950/30"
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
        {/* One fixed height for every slide: the screen never grows
            or shrinks when the slide changes. */}
        <div
          key={index}
          className="summ-enter relative flex h-[392px] flex-col px-3.5 py-3.5"
        >
          {/* Centered pill badge, as in the reference designs. */}
          <p className="self-center rounded-full bg-white/10 px-3.5 py-1 text-[11px] font-extrabold text-teal-200 ring-1 ring-white/10">
            {tr(KIND_LABELS[slide.kind].ar, KIND_LABELS[slide.kind].en)}
          </p>

          {/* Big icon tile beside the two-line bold title. */}
          <div className="mt-2.5 flex items-center gap-3">
            <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-[1.35rem] bg-white/10 ring-1 ring-white/10">
              <KindIcon kind={slide.kind} />
            </span>
            <p className="min-w-0 break-words text-[22px] font-extrabold leading-8 text-white">
              {name}
            </p>
          </div>

          {slide.logos ? (
            <ul
              aria-label={name}
              className={
                slide.kind === "ministry"
                  ? "mt-3 grid min-h-0 w-full flex-1 grid-cols-9 grid-rows-5 gap-1.5"
                  : "mt-3 grid min-h-0 w-full flex-1 grid-cols-7 grid-rows-5 gap-1.5"
              }
            >
              {slide.logos.map((app) =>
                slide.kind === "ministry" ? (
                  <MinistryTile key={app.nameEn} app={app} />
                ) : (
                  <HelpfulTile key={app.nameEn} app={app} />
                ),
              )}
            </ul>
          ) : (
            <>
              <p className="mt-4 break-words text-[15px] font-medium leading-8 text-violet-100/90">
                {tr(slide.briefAr, slide.briefEn)}
              </p>
              {slide.visual ? <SlideVisual visual={slide.visual} /> : null}
              <p className="mt-auto inline-flex max-w-full flex-wrap items-center gap-1.5 self-start break-words rounded-full bg-teal-400/15 px-3 py-1.5 text-[13px] font-extrabold text-teal-100 ring-1 ring-teal-300/20">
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

          {/* Tiny dots to jump between slides. */}
          <div className="mt-2 flex items-center justify-center gap-1">
            {SLIDES.map((item, dot) => (
              <button
                key={item.nameEn}
                type="button"
                aria-label={tr(item.nameAr, item.nameEn)}
                aria-current={dot === index ? "true" : undefined}
                onPointerDown={(event) => event.stopPropagation()}
                onClick={() => setIndex(dot)}
                className="flex items-center justify-center p-1"
              >
                <span
                  className={
                    dot === index
                      ? "h-1.5 w-4 rounded-full bg-teal-300 transition-all"
                      : "h-1.5 w-1.5 rounded-full bg-white/35 transition-all"
                  }
                />
              </button>
            ))}
          </div>
        </div>
      </div>
    </figure>
  );
}
