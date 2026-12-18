"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import {
  StateCard,
  WorkspaceHeader,
  inputClass,
  useWorkspaceProfile,
} from "@/components/workspace-ui";
import {
  eligibilitySearchTerms,
  fetchMyOpportunities,
  matchesSearch,
  type MyOpportunity,
} from "@/lib/engagement";
import { useLanguage } from "@/lib/i18n";
import {
  ministryAppColumns,
  ministryAppMatchesProfile,
  type MinistryApp,
} from "@/lib/ministry-apps";
import { supabase, withTimeout } from "@/lib/supabase";
import { isHttpUrl } from "@/lib/links";
import {
  courseColumns,
  noteColumns,
  taskColumns,
  universityAppColumns,
  universityAppMatchesProfile,
  type Course,
  type CourseTask,
  type Note,
  type UniversityApp,
} from "@/lib/student-workspace";

type SearchData = {
  opportunities: MyOpportunity[];
  ministryApps: MinistryApp[];
  universityApps: UniversityApp[];
  courses: Course[];
  tasks: CourseTask[];
  notes: Note[];
};

const emptyData: SearchData = {
  opportunities: [],
  ministryApps: [],
  universityApps: [],
  courses: [],
  tasks: [],
  notes: [],
};

/**
 * «بحث موحّد»: one search across exact-segment opportunities, ministry
 * apps, helpful apps (every stage, exact-filtered), and the student's
 * own courses/tasks/notes. Every source is filtered by the same
 * isolation rules as its own page; results are grouped.
 */
export default function SearchPage() {
  const { profile, loadingProfile, profileError } = useWorkspaceProfile();
  const { locale, tr } = useLanguage();
  const [data, setData] = useState<SearchData>(emptyData);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [loadFailed, setLoadFailed] = useState(false);
  const [visibleCounts, setVisibleCounts] = useState<Record<string, number>>({});
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    if (!profile || !supabase) return;
    let active = true;
    async function load() {
      setLoading(true);
      setMessage("");
      setLoadFailed(false);
      // Each source reports its own failure: a broken source must show
      // as a load error, never as "no results".
      const failed: string[] = [];
      const track = async <T,>(label: string, run: () => PromiseLike<T>): Promise<T | null> => {
        try {
          return await withTimeout(run());
        } catch {
          failed.push(label);
          return null;
        }
      };
      const [opportunities, ministry, university, courses, tasks, notes] =
        await Promise.all([
          track(tr("فرصك", "your opportunities"), () =>
            fetchMyOpportunities(profile!),
          ),
          track(tr("تطبيقات الوزارات", "ministry apps"), async () => {
            // governorates column may not exist yet; degrade gracefully.
            const withGov = await supabase!
              .from("ministry_apps")
              .select(`${ministryAppColumns},governorates`)
              .eq("status", "published")
              .eq("stage", profile!.stage as string);
            if (!withGov.error) return withGov;
            return supabase!
              .from("ministry_apps")
              .select(ministryAppColumns)
              .eq("status", "published")
              .eq("stage", profile!.stage as string);
          }),
          // Helpful apps are stage-scoped rows for every stage; the
          // exact client filter below keeps only this student's segment
          // (stage + grade/year + system + track/faculty + governorate).
          track(tr("تطبيقات هتساعدك", "helpful apps"), async () => {
            const full = await supabase!
              .from("university_apps")
              .select(`${universityAppColumns},stage,grades,tracks,governorates`)
              .eq("status", "published");
            if (!full.error) return full;
            const staged = await supabase!
              .from("university_apps")
              .select(`${universityAppColumns},stage,grades,tracks`)
              .eq("status", "published");
            if (!staged.error) return staged;
            // Pre-migration database: university rows only.
            return supabase!
              .from("university_apps")
              .select(universityAppColumns)
              .eq("status", "published");
          }),
          track(tr("كورساتك", "your courses"), () =>
            supabase!.from("courses").select(courseColumns).eq("user_id", profile!.id),
          ),
          track(tr("مواعيدك", "your deadlines"), () =>
            supabase!.from("course_tasks").select(taskColumns).eq("user_id", profile!.id),
          ),
          track(tr("ملاحظاتك", "your notes"), () =>
            supabase!.from("notes").select(noteColumns).eq("user_id", profile!.id),
          ),
        ]);
      if (!active) return;
      for (const [label, result] of [
        [tr("تطبيقات الوزارات", "ministry apps"), ministry],
        [tr("تطبيقات هتساعدك", "helpful apps"), university],
        [tr("كورساتك", "your courses"), courses],
        [tr("مواعيدك", "your deadlines"), tasks],
        [tr("ملاحظاتك", "your notes"), notes],
      ] as const) {
        if (result && "error" in result && result.error) failed.push(label);
      }
      setData({
        opportunities: opportunities ?? [],
        ministryApps: ((ministry?.data ?? []) as MinistryApp[]).filter((app) =>
          ministryAppMatchesProfile(app, profile),
        ),
        universityApps: ((university?.data ?? []) as UniversityApp[]).filter(
          (app) => universityAppMatchesProfile(app, profile),
        ),
        courses: (courses?.data ?? []) as Course[],
        tasks: (tasks?.data ?? []) as unknown as CourseTask[],
        notes: (notes?.data ?? []) as unknown as Note[],
      });
      if (failed.length > 0) {
        setLoadFailed(true);
        setMessage(
          tr(
            `تعذر تحميل بعض بيانات البحث (${[...new Set(failed)].join("، ")}). النتائج اللي تحت ممكن تكون ناقصة.`,
            `Some search data could not be loaded (${[...new Set(failed)].join(", ")}). Results below may be incomplete.`,
          ),
        );
      }
      setLoading(false);
    }
    void load();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile, reloadNonce]);

  const results = useMemo(() => {
    const needle = query.trim();
    if (!needle) return null;
    return {
      opportunities: data.opportunities.filter((item) =>
        matchesSearch(needle, [item.title, item.provider, item.description]),
      ),
      ministryApps: data.ministryApps.filter((item) =>
        matchesSearch(needle, [
          item.name_ar,
          item.name_en,
          item.summary_ar,
          item.summary_en,
          item.provider_ar,
          item.provider_en,
          ...eligibilitySearchTerms({
            stage: item.stage,
            grades: item.grades,
            educationSystems: item.education_systems,
            tracks: item.tracks,
          }),
        ]),
      ),
      universityApps: data.universityApps.filter((item) =>
        matchesSearch(needle, [
          item.name,
          item.summary,
          item.provider,
          item.category,
          ...eligibilitySearchTerms({
            stage: item.stage ?? "university",
            grades: [...(item.grades ?? []), ...(item.university_years ?? [])],
            educationSystems: item.education_systems,
            tracks: item.tracks,
            faculties: item.faculties,
          }),
        ]),
      ),
      courses: data.courses.filter((item) =>
        matchesSearch(needle, [item.title, item.provider, item.goal]),
      ),
      tasks: data.tasks.filter((item) =>
        matchesSearch(needle, [item.title, item.description]),
      ),
      notes: data.notes.filter((item) =>
        matchesSearch(needle, [item.title, item.body]),
      ),
    };
  }, [data, query]);

  const totalResults = results
    ? Object.values(results).reduce((sum, group) => sum + group.length, 0)
    : 0;

  if (loadingProfile || loading) {
    return (
      <StateCard
        title={tr("جاري تجهيز البحث...", "Preparing search...")}
        description={tr(
          "بنجهز فرصك وتطبيقاتك وكورساتك وملاحظاتك للبحث.",
          "Preparing your opportunities, apps, courses, and notes for search.",
        )}
      />
    );
  }
  if (profileError) {
    return (
      <StateCard
        title={tr("تعذر فتح البحث", "Could not open search")}
        description={profileError}
      />
    );
  }

  function group(
    title: string,
    items: Array<{ id: string; title: string; hint: string; href: string; external?: boolean }>,
  ) {
    if (items.length === 0) return null;
    const visible = visibleCounts[title] ?? 20;
    const shown = items.slice(0, visible);
    return (
      <section key={title} aria-label={title} className="mt-6">
        <h2 className="text-lg font-extrabold">
          {title}{" "}
          <span className="text-base font-bold text-slate-600">
            ({items.length.toLocaleString(locale)})
          </span>
        </h2>
        <div className="mt-3 grid gap-2.5">
          {shown.map((item) => {
            const content = (
              <>
                <span className="min-w-0 flex-1">
                  <span className="summ-row-title block break-words">{item.title}</span>
                  {item.hint && (
                    <span className="summ-row-sub block break-words text-slate-500">
                      {item.hint}
                    </span>
                  )}
                </span>
                <span aria-hidden="true" className="shrink-0 text-violet-700">
                  {tr("‹", "›")}
                </span>
              </>
            );
            const className =
              "summ-row justify-between border border-slate-200 bg-white shadow-sm transition hover:border-violet-300 hover:bg-violet-50";
            return item.external ? (
              <a
                key={item.id}
                href={item.href}
                target="_blank"
                rel="noreferrer"
                className={className}
              >
                {content}
              </a>
            ) : (
              <Link key={item.id} href={item.href} className={className}>
                {content}
              </Link>
            );
          })}
        </div>
        {items.length > shown.length && (
          <button
            type="button"
            onClick={() =>
              setVisibleCounts((current) => ({
                ...current,
                [title]: (current[title] ?? 20) + 20,
              }))
            }
            className="mt-2 inline-flex min-h-11 items-center rounded-full border border-violet-700 px-4 py-1.5 text-[13px] font-extrabold text-violet-800"
          >
            {tr(
              `عرض المزيد (${shown.length.toLocaleString(locale)} من ${items.length.toLocaleString(locale)})`,
              `Show more (${shown.length.toLocaleString(locale)} of ${items.length.toLocaleString(locale)})`,
            )}
          </button>
        )}
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-3xl py-4 sm:py-6">
      <WorkspaceHeader
        title={tr("بحث موحّد", "Unified search")}
        description={tr(
          "ابحث مرة واحدة في فرصك وتطبيقات الوزارات وتطبيقات هتساعدك وكورساتك ومواعيدك وملاحظاتك.",
          "Search once across your opportunities, ministry apps, helpful apps, courses, deadlines, and notes.",
        )}
      />

      {message && (
        <div role="alert" className="mt-4 rounded-xl bg-amber-50 p-3 leading-7 text-amber-900">
          <p>{message}</p>
          <button
            type="button"
            onClick={() => setReloadNonce((value) => value + 1)}
            className="mt-1 inline-flex min-h-11 items-center rounded-full border border-amber-700 px-4 py-1.5 text-[13px] font-extrabold text-amber-900"
          >
            {tr("حاول تاني", "Try again")}
          </button>
        </div>
      )}

      <label className="mt-4 block">
        <span className="sr-only">{tr("ابحث في SUMM", "Search SUMM")}</span>
        <input
          type="search"
          value={query}
          onChange={(event) => { setQuery(event.target.value); setVisibleCounts({}); }}
          placeholder={tr("اكتب كلمة للبحث...", "Type to search...")}
          className={`${inputClass} !rounded-full px-5`}
          autoFocus
        />
      </label>

      {!results ? (
        <Card className="mt-4 p-4">
          <p className="leading-7 text-slate-600">
            {tr(
              "اكتب اسم فرصة أو تطبيق أو كورس أو كلمة من ملاحظاتك، وهنعرض النتائج متقسمة حسب النوع.",
              "Type an opportunity, app, or course name — or a word from your notes — and results will be grouped by type.",
            )}
          </p>
        </Card>
      ) : totalResults === 0 ? (
        loadFailed ? null : (
        <Card className="mt-4 p-4">
          <p className="leading-7 text-slate-600">
            {tr(
              "مفيش نتائج مطابقة لبحثك في فرصك أو تطبيقاتك أو مساحتك. جرّب كلمة تانية.",
              "No matches in your opportunities, apps, or workspace. Try another word.",
            )}
          </p>
        </Card>
        )
      ) : (
        <>
          {group(
            tr("فرصي", "My opportunities"),
            results.opportunities.map((item) => ({
              id: item.id,
              title: item.title,
              hint: `${item.provider} • ${tr("آخر موعد:", "Deadline:")} ${new Intl.DateTimeFormat(locale).format(new Date(`${item.deadline}T12:00:00`))}`,
              href: isHttpUrl(item.application_url)
                ? item.application_url
                : "/dashboard",
              external: isHttpUrl(item.application_url),
            })),
          )}
          {group(
            tr("تطبيقات الوزارات", "Ministry apps"),
            results.ministryApps.map((item) => ({
              id: item.id,
              title: tr(item.name_ar, item.name_en || item.name_ar),
              hint: tr(item.summary_ar, item.summary_en || item.summary_ar),
              href: "/ministry-apps",
            })),
          )}
          {group(
            tr("تطبيقات هتساعدك", "Apps that can help you"),
            results.universityApps.map((item) => ({
              id: item.id,
              title: item.name,
              hint: item.summary,
              href: "/university-apps",
            })),
          )}
          {group(
            tr("كورساتي", "My courses"),
            results.courses.map((item) => ({
              id: item.id,
              title: item.title,
              hint: item.provider ?? "",
              href: "/courses",
            })),
          )}
          {group(
            tr("مواعيدي", "My deadlines"),
            results.tasks.map((item) => ({
              id: item.id,
              title: item.title,
              hint: new Intl.DateTimeFormat(locale, {
                day: "numeric",
                month: "short",
                hour: "numeric",
                minute: "2-digit",
              }).format(new Date(item.due_at)),
              href: "/deadlines",
            })),
          )}
          {group(
            tr("ملاحظاتي", "My notes"),
            results.notes.map((item) => ({
              id: item.id,
              title: item.title,
              hint: item.body.slice(0, 90),
              href: "/notes",
            })),
          )}
        </>
      )}
    </section>
  );
}
