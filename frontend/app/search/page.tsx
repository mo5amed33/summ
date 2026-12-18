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
import { supabase } from "@/lib/supabase";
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

  useEffect(() => {
    if (!profile || !supabase) return;
    let active = true;
    async function load() {
      try {
        const [opportunities, ministry, university, courses, tasks, notes] =
          await Promise.all([
            fetchMyOpportunities(profile!).catch(() => [] as MyOpportunity[]),
            supabase!
              .from("ministry_apps")
              .select(ministryAppColumns)
              .eq("status", "published")
              .eq("stage", profile!.stage as string),
            // Helpful apps are stage-scoped rows for every stage; the
            // exact client filter below keeps only this student's segment.
            supabase!
              .from("university_apps")
              .select(`${universityAppColumns},stage,grades,tracks`)
              .eq("status", "published")
              .then(async (result) =>
                result.error
                  ? // Pre-migration database: university rows only.
                    supabase!
                      .from("university_apps")
                      .select(universityAppColumns)
                      .eq("status", "published")
                  : result,
              ),
            supabase!.from("courses").select(courseColumns).eq("user_id", profile!.id),
            supabase!.from("course_tasks").select(taskColumns).eq("user_id", profile!.id),
            supabase!.from("notes").select(noteColumns).eq("user_id", profile!.id),
          ]);
        if (!active) return;
        setData({
          opportunities,
          ministryApps: ((ministry.data ?? []) as MinistryApp[]).filter((app) =>
            ministryAppMatchesProfile(app, profile),
          ),
          universityApps: ((university.data ?? []) as UniversityApp[]).filter(
            (app) => universityAppMatchesProfile(app, profile),
          ),
          courses: (courses.data ?? []) as Course[],
          tasks: (tasks.data ?? []) as unknown as CourseTask[],
          notes: (notes.data ?? []) as unknown as Note[],
        });
      } catch {
        if (active) {
          setMessage(
            tr(
              "تعذر تحميل بيانات البحث. حدّث الصفحة وحاول تاني.",
              "Couldn't load search data. Refresh and try again.",
            ),
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile]);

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
    return (
      <section key={title} aria-label={title} className="mt-6">
        <h2 className="text-lg font-extrabold">
          {title}{" "}
          <span className="text-base font-bold text-slate-600">
            ({items.length.toLocaleString(locale)})
          </span>
        </h2>
        <div className="mt-3 grid gap-2.5">
          {items.slice(0, 20).map((item) => {
            const content = (
              <>
                <span className="min-w-0">
                  <span className="block font-extrabold leading-6">{item.title}</span>
                  {item.hint && (
                    <span className="block text-sm leading-6 text-slate-500">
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
              "flex min-h-11 items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm transition hover:border-violet-300 hover:bg-violet-50";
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
        <p role="alert" className="mt-4 rounded-xl bg-amber-50 p-3 leading-7 text-amber-900">
          {message}
        </p>
      )}

      <label className="mt-4 block">
        <span className="sr-only">{tr("ابحث في SUMM", "Search SUMM")}</span>
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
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
        <Card className="mt-4 p-4">
          <p className="leading-7 text-slate-600">
            {tr(
              "مفيش نتائج مطابقة لبحثك في فرصك أو تطبيقاتك أو مساحتك. جرّب كلمة تانية.",
              "No matches in your opportunities, apps, or workspace. Try another word.",
            )}
          </p>
        </Card>
      ) : (
        <>
          {group(
            tr("فرصي", "My opportunities"),
            results.opportunities.map((item) => ({
              id: item.id,
              title: item.title,
              hint: `${item.provider} • ${tr("آخر موعد:", "Deadline:")} ${new Intl.DateTimeFormat(locale).format(new Date(`${item.deadline}T12:00:00`))}`,
              href: item.application_url,
              external: true,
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
