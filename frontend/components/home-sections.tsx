"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useLanguage } from "@/lib/i18n";
import { SummMark, SummPathStrip } from "@/components/summ-logo";

/**
 * Presentational homepage sections. Everything here is generic interface
 * copy: no invented opportunities, stories, or numbers. Real data lives in
 * app/page.tsx (real stats) and is fetched from Supabase.
 */

function SectionHeading({
  id,
  title,
  description,
}: {
  id: string;
  title: string;
  description?: string;
}) {
  return (
    <div className="max-w-2xl">
      <h2 id={id} className="text-xl font-extrabold leading-7 sm:text-2xl sm:leading-8">
        {title}
      </h2>
      {description ? (
        <p className="mt-1.5 text-[15px] leading-6 text-slate-600">
          {description}
        </p>
      ) : null}
    </div>
  );
}

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-5 w-5 shrink-0"
    >
      {children}
    </svg>
  );
}

const icons = {
  spark: (
    <Icon>
      <path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M18.4 5.6l-2.8 2.8M8.4 15.6l-2.8 2.8" />
      <circle cx="12" cy="12" r="2.4" />
    </Icon>
  ),
  clock: (
    <Icon>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </Icon>
  ),
  book: (
    <Icon>
      <path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.7A1.7 1.7 0 0 0 5 19.7Z" />
      <path d="M5 18.5A1.5 1.5 0 0 1 6.5 17H19v4H6.5A1.5 1.5 0 0 1 5 19.5Z" />
    </Icon>
  ),
  landmark: (
    <Icon>
      <path d="M4 20h16M5 20v-8M9.5 20v-8M14.5 20v-8M19 20v-8M3 12l9-7 9 7Z" />
    </Icon>
  ),
  note: (
    <Icon>
      <path d="M6 3h9l4 4v14H6Z" />
      <path d="M15 3v4h4M9 12h6M9 16h6" />
    </Icon>
  ),
  cap: (
    <Icon>
      <path d="m2.5 9 9.5-4 9.5 4-9.5 4Z" />
      <path d="M6.5 11.5V16c0 1.7 2.5 3 5.5 3s5.5-1.3 5.5-3v-4.5M21.5 9v5" />
    </Icon>
  ),
  check: (
    <Icon>
      <path d="m4.5 12.5 5 5 10-11" />
    </Icon>
  ),
};

export function HowItWorks() {
  const { tr } = useLanguage();
  const steps = [
    {
      title: tr("اعمل حسابك وكمّل بياناتك", "Create your account"),
      text: tr(
        "المرحلة والصف والمسار، مرة واحدة بس.",
        "Your stage, grade, and track — just once.",
      ),
    },
    {
      title: tr("شوف اللي يناسبك بس", "See only what fits you"),
      text: tr(
        "فرص معزولة حسب بياناتك بالضبط، من غير زحمة مراحل وصفوف تانية.",
        "Opportunities isolated to your exact profile, with no noise from other stages or grades.",
      ),
    },
    {
      title: tr("نظّم دراستك", "Organize your studying"),
      text: tr(
        "كورساتك وملاحظاتك ومواعيدك النهائية في مكان واحد قريب منك.",
        "Your courses, notes, and deadlines together in one place.",
      ),
    },
    {
      title: tr("متخليش موعد يفوتك", "Never miss a deadline"),
      text: tr(
        "تابع اللي قرب يقفل، وجهّز تذكيراتك من الإعدادات، واسأل مساعد SUMM عن فرصك أو أي سؤال دراسي عام.",
        "Track what is closing soon, set up reminders in Settings, and ask SUMM Assistant about your opportunities or any general study question.",
      ),
    },
  ];

  return (
    <section aria-labelledby="home-how-title">
      <SectionHeading
        id="home-how-title"
        title={tr("إزاي SUMM يساعدك؟", "How SUMM helps you")}
        description={tr(
          "أربع خطوات من أول تسجيل لحد ما تقدم على فرصتك.",
          "Four steps from signing up to applying.",
        )}
      />
      <SummPathStrip className="mt-4 h-7 w-full" />
      <ol className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {steps.map((step, index) => (
          <li
            key={step.title}
            className="min-w-0 rounded-[20px] border border-slate-200 bg-white p-4 shadow-sm"
          >
            <span
              aria-hidden="true"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-violet-700 text-sm font-extrabold text-white"
            >
              {index + 1}
            </span>
            <h3 className="mt-2.5 text-[15px] font-extrabold leading-6">
              {step.title}
            </h3>
            <p className="mt-1 text-[14px] leading-6 text-slate-600">
              {step.text}
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function AssistantExample() {
  const { tr } = useLanguage();
  return (
    <section
      aria-labelledby="home-assistant-title"
      className="grid items-center gap-4 rounded-[24px] border border-slate-200 bg-white p-4 shadow-sm sm:p-6 lg:grid-cols-2 lg:gap-8"
    >
      <div>
        <p className="text-[13px] font-extrabold text-violet-700">
          <SummMark className="me-1 inline-block h-5 w-5 align-[-4px]" />
          {tr("مساعد SUMM", "SUMM Assistant")}
        </p>
        <h2
          id="home-assistant-title"
          className="mt-1.5 text-xl font-extrabold leading-7 sm:text-2xl sm:leading-8"
        >
          {tr("اسأل عن فرصك، أو أي سؤال عام", "Ask about your opportunities, or anything general")}
        </h2>
        <p className="mt-2 text-[15px] leading-7 text-slate-600">
          {tr(
            "في أسئلة الفرص، مساعد SUMM بيرد من الفرص المنشورة الظاهرة لبياناتك بس — من غير ما يخترع فرص أو مواعيد أو روابط. ويقدر كمان يساعدك في أسئلة عامة عن الدراسة والكتابة والتخطيط والتقنية.",
            "For opportunity questions, SUMM Assistant answers only from the published opportunities visible to your profile — never inventing opportunities, deadlines, or links. It can also help with general study, writing, planning, and technology questions.",
          )}
        </p>
        <Link
          href="/assistant"
          className="mt-4 inline-flex min-h-11 items-center justify-center rounded-full bg-violet-700 px-5 py-2.5 font-bold text-white"
        >
          {tr("جرّب مساعد SUMM", "Try SUMM Assistant")}
        </Link>
      </div>

      <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-4">
        <p className="text-[12px] font-bold text-slate-600">
          {tr("مثال توضيحي لمحادثة", "Illustrative conversation")}
        </p>
        <div className="mt-3 space-y-2.5">
          <p className="ms-auto w-fit max-w-[92%] rounded-2xl rounded-ee-md bg-violet-700 px-3.5 py-2.5 text-[14px] leading-6 text-white">
            {tr(
              "إيه الفرص المناسبة ليا وقربت تقفل؟",
              "Which opportunities fit me and are closing soon?",
            )}
          </p>
          <p className="me-auto w-fit max-w-[92%] rounded-2xl rounded-es-md border border-slate-200 bg-white px-3.5 py-2.5 text-[14px] leading-6 text-slate-600">
            <span className="mb-1 block font-extrabold text-violet-700">
              <SummMark className="me-1 inline-block h-5 w-5 align-[-4px]" />
              {tr("مساعد SUMM", "SUMM Assistant")}
            </span>
            {tr(
              "هراجع الفرص المنشورة الظاهرة لبياناتك بس، وأرتبها حسب الموعد النهائي، مع رابط التقديم والمصدر لكل فرصة.",
              "I'll check only the published opportunities visible to your profile and order them by deadline, with the application link and source for each one.",
            )}
          </p>
        </div>
      </div>
    </section>
  );
}

export function PlatformSections({ hasStage = false }: { hasStage?: boolean }) {
  const { tr } = useLanguage();
  const sections = [
    {
      href: "/courses",
      icon: icons.book,
      title: tr("كورساتي", "My courses"),
      text: tr(
        "ضيف كورساتك واربط مهامها بمواعيد نهائية.",
        "Add your courses and tie their tasks to deadlines.",
      ),
    },
    {
      href: "/notes",
      icon: icons.note,
      title: tr("ملاحظاتي", "My notes"),
      text: tr(
        "ملاحظاتك الدراسية محفوظة وقريبة منك.",
        "Your study notes, saved and close at hand.",
      ),
    },
    {
      href: "/deadlines",
      icon: icons.clock,
      title: tr("المواعيد", "Deadlines"),
      text: tr(
        "شوف المطلوب النهارده والأسبوع ده وخطط له.",
        "See what is due today and this week, and plan for it.",
      ),
    },
    ...(hasStage
      ? [
          {
            href: "/university-apps",
            icon: icons.cap,
            title: tr("تطبيقات هتساعدك", "Apps that can help you"),
            text: tr(
              "تطبيقات وخدمات تفيدك خلال سنين دراستك.",
              "Apps and services that help throughout your study years.",
            ),
          },
        ]
      : []),
    {
      href: "/ministry-apps",
      icon: icons.landmark,
      title: tr("تطبيقات الوزارات", "Ministry apps"),
      text: tr(
        "خدمات وتطبيقات رسمية مناسبة لبياناتك، بروابط وخطوات تسجيل.",
        "Official services and apps that fit your profile, with links and signup steps.",
      ),
    },
    {
      href: "/assistant",
      icon: <SummMark className="h-6 w-6" />,
      title: tr("مساعد SUMM", "SUMM Assistant"),
      text: tr(
        "اسأل عن الفرص الظاهرة لبياناتك، أو أي سؤال دراسي أو عام.",
        "Ask about the opportunities visible to your profile, or any study or general question.",
      ),
    },
  ];

  return (
    <section aria-labelledby="home-sections-title">
      <SectionHeading
        id="home-sections-title"
        title={tr("أقسام المنصة", "Inside the platform")}
        description={tr(
          "كل اللي تحتاجه لدراستك وفرصك، من مكان واحد.",
          "Everything for your studies and opportunities, in one place.",
        )}
      />
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {sections.map((section) => (
          <Link
            key={section.href}
            href={section.href}
            className="group min-w-0 rounded-[20px] border border-slate-200 bg-white p-4 shadow-sm"
          >
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 text-violet-700">
              {section.icon}
            </span>
            <h3 className="mt-2.5 text-[15px] font-extrabold leading-6">
              {section.title}
            </h3>
            <p className="mt-1 text-[14px] leading-6 text-slate-600">
              {section.text}
            </p>
            <span className="mt-2.5 inline-block text-[14px] font-bold text-violet-700">
              {tr("افتح القسم ←", "Open section →")}
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}

export function Faq() {
  const { tr } = useLanguage();
  const items = [
    {
      q: tr("هل SUMM مجاني؟", "Is SUMM free?"),
      a: tr(
        "أيوه، إنشاء الحساب واستخدام المنصة مجاني، والفرص اللي بنعرضها منح وتدريبات ومسابقات مجانية.",
        "Yes. Creating an account and using the platform is free, and the opportunities we list are free scholarships, trainings, and competitions.",
      ),
    },
    {
      q: tr("ليه لازم أكمّل بياناتي الأول؟", "Why do I need to complete my profile first?"),
      a: tr(
        "عشان الفرص تتعزل على مرحلتك وصفك ومسارك بالضبط، فتشوف اللي يناسبك بس من غير زحمة.",
        "So opportunities are isolated to your exact stage, grade, and track — you only see what fits you.",
      ),
    },
    {
      q: tr("هل هشوف فرص من مراحل أو صفوف تانية؟", "Will I see opportunities from other stages or grades?"),
      a: tr(
        "لأ. بعد ما تكمّل بياناتك، مساحتك معزولة وبتعرض الفرص المطابقة لبياناتك فقط.",
        "No. Once your profile is complete, your space is isolated and shows only opportunities matching your profile.",
      ),
    },
    {
      q: tr("أقدر أغيّر مرحلتي أو صفي بعد التسجيل؟", "Can I change my stage or grade later?"),
      a: tr(
        "البيانات الأكاديمية مقفولة لحماية العزل، وتغييرها بيتم بطلب تغيير ومراجعة. اهتماماتك تقدر تغيّرها بحرية في أي وقت.",
        "Academic details are locked to protect isolation; changing them goes through a reviewed request. Your interests can be changed freely anytime.",
      ),
    },
    {
      q: tr("مساعد SUMM بيرد منين؟", "Where does SUMM Assistant get its answers?"),
      a: tr(
        "أسئلة الفرص بيرد عليها من الفرص المنشورة الظاهرة لبياناتك بس، مع رابط التقديم والمصدر، ومش بيخترع فرص أو مواعيد. والأسئلة العامة عن الدراسة والكتابة والتخطيط والتقنية بيجاوب عليها بشكل عام، ولو معلومة حالية مش متأكد منها بيقول كده.",
        "Opportunity questions are answered only from the published opportunities visible to your profile, with application links and sources, and it never invents opportunities or deadlines. General study, writing, planning, and technology questions get general answers, and it says so when current information cannot be verified.",
      ),
    },
    {
      q: tr("إزاي أتابع المواعيد النهائية؟", "How do I keep up with deadlines?"),
      a: tr(
        "من صفحة المواعيد تشوف المطلوب النهارده والأسبوع ده، ومن الإعدادات تظبط تفضيلات التذكير بتاعتك.",
        "The Deadlines page shows what is due today and this week, and Settings lets you configure your reminder preferences.",
      ),
    },
  ];

  return (
    <section aria-labelledby="home-faq-title">
      <SectionHeading id="home-faq-title" title={tr("أسئلة شائعة", "Frequently asked questions")} />
      <div className="mt-4 space-y-2.5">
        {items.map((item) => (
          <details
            key={item.q}
            className="group rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm"
          >
            <summary className="cursor-pointer list-none text-[15px] font-extrabold leading-6 marker:hidden [&::-webkit-details-marker]:hidden">
              <span className="flex items-center justify-between gap-3">
                {item.q}
                <span
                  aria-hidden="true"
                  className="shrink-0 text-violet-700 transition-transform group-open:rotate-45"
                >
                  +
                </span>
              </span>
            </summary>
            <p className="mt-2 text-[14px] leading-7 text-slate-600">{item.a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

export function FinalCta({
  signedIn,
  accountName = "",
  loading = false,
}: {
  signedIn: boolean;
  accountName?: string;
  loading?: boolean;
}) {
  const { tr } = useLanguage();
  return (
    <section className="relative overflow-hidden rounded-[24px] border border-slate-200 bg-white px-4 py-7 text-center shadow-sm sm:px-8 sm:py-9">
      <svg
        aria-hidden="true"
        viewBox="0 0 200 200"
        className="pointer-events-none absolute -top-16 end-[-3rem] h-44 w-44 text-violet-700 opacity-15"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
      >
        <circle cx="100" cy="100" r="86" />
        <circle cx="100" cy="100" r="58" />
        <circle cx="100" cy="100" r="30" />
        <circle cx="100" cy="100" r="4" fill="currentColor" stroke="none" />
      </svg>
      <div className="relative">
        <h2 className="mx-auto max-w-xl text-[22px] font-extrabold leading-8 sm:text-3xl sm:leading-10">
          {signedIn
            ? tr(
                accountName
                  ? `فرصك مستنياك، ${accountName}`
                  : "فرصك مستنياك",
                accountName
                  ? `Your opportunities are waiting, ${accountName}`
                  : "Your opportunities are waiting",
              )
            : tr(
                "فرصتك الجاية أقرب مما تتخيل",
                "Your next opportunity is closer than you think",
              )}
        </h2>
        <p className="mx-auto mt-2 max-w-xl text-[15px] leading-7 text-slate-600">
          {signedIn
            ? tr(
                "ادخل على فرصك المعزولة حسب بياناتك، وتابع اللي قرب يقفل قبل ما يفوتك.",
                "Open your opportunities, isolated to your profile, and track what is closing soon before it passes you by.",
              )
            : tr(
                "اعمل حسابك مجانًا وكمّل بياناتك مرة واحدة، وسيب الباقي على SUMM.",
                "Create your free account, complete your profile once, and leave the rest to SUMM.",
              )}
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-2.5">
          {loading ? (
            <span
              aria-hidden="true"
              className="inline-flex min-h-11 min-w-36 items-center justify-center rounded-full bg-slate-100 px-6 py-2.5 font-bold text-slate-500"
            >
              …
            </span>
          ) : signedIn ? (
            <>
              <Link
                href="/dashboard"
                className="inline-flex min-h-11 items-center justify-center rounded-full bg-violet-700 px-6 py-2.5 font-bold text-white"
              >
                {tr("فرصي", "My opportunities")}
              </Link>
            </>
          ) : (
            <>
              <Link
                href="/signup"
                className="summ-register-cta inline-flex min-h-12 items-center justify-center rounded-full px-7 py-2.5 text-base"
              >
                {tr("سجّل الآن", "Register now")}
              </Link>
              <Link
                href="/login"
                className="inline-flex min-h-11 items-center justify-center rounded-full border border-violet-700 px-6 py-2.5 font-bold text-violet-700"
              >
                {tr("عندي حساب", "I have an account")}
              </Link>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
