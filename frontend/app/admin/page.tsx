"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { AdminDiscovery } from "@/components/admin-discovery";
import { AdminFooterEditor } from "@/components/admin-footer-editor";
import { AdminHeaderEditor } from "@/components/admin-header-editor";
import { AdminOpportunityForm } from "@/components/admin-opportunity-form";
import { AdminMinistryApps } from "@/components/admin-ministry-apps";
import { AdminNewsletterPreview } from "@/components/admin-newsletter-preview";
import { AdminSuccessStories } from "@/components/admin-success-stories";
import { AdminUniversityApps } from "@/components/admin-university-apps";
import { CollapsibleSection } from "@/components/collapsible-section";
import { PastelIcon } from "@/components/pastel-icon";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  deadlineRisk,
  opportunityColumns,
  opportunityStatusLabel,
  opportunityStatusOptions,
  type Opportunity,
  type OpportunityStatus,
} from "@/lib/opportunities";
import {
  ensureProfile,
  getCurrentUser,
  profileColumns,
  profileSegment,
  type Profile,
} from "@/lib/profile";
import { supabase, withTimeout } from "@/lib/supabase";
import { isHttpUrl } from "@/lib/links";
import {
  categoryLabel,
  educationSystemOptions,
  gradeOptions,
  opportunityTrackOptions,
  optionLabel,
  optionLabels,
  segmentLabels,
  stageOptions,
  type Segment,
} from "@/lib/taxonomy";

type StageChangeRequest = {
  id: string;
  user_id: string;
  current_stage: Segment["stage"] | null;
  current_grade: string | null;
  current_education_system: string | null;
  current_track: string | null;
  requested_stage: Segment["stage"];
  requested_grade: string;
  requested_education_system: string;
  requested_track: string | null;
  reason: string | null;
  status: "pending" | "approved" | "rejected" | "cancelled";
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
};

const requestColumns =
  "id,user_id,current_stage,current_grade,current_education_system,current_track,requested_stage,requested_grade,requested_education_system,requested_track,reason,status,reviewed_by,reviewed_at,created_at";

function targetSummary(opportunity: Opportunity) {
  const grades = optionLabels(
    gradeOptions[opportunity.stage],
    opportunity.grades,
  ).join("، ");
  const systems =
    opportunity.education_systems.length > 0
      ? optionLabels(
          educationSystemOptions[opportunity.stage],
          opportunity.education_systems,
        ).join("، ")
      : "كل أنظمة التعليم";
  const tracks =
    opportunity.stage === "youth"
      ? "بدون مسار"
      : opportunity.tracks.length > 0
        ? optionLabels(
            opportunityTrackOptions(
              opportunity.stage,
              opportunity.education_systems,
            ),
            opportunity.tracks,
          ).join("، ")
        : "كل المسارات/الكليات";
  const governorates =
    opportunity.governorates.length > 0
      ? opportunity.governorates.join("، ")
      : "كل المحافظات";
  return `${optionLabel(stageOptions, opportunity.stage)} • ${grades} • ${systems} • ${tracks} • ${governorates}`;
}

export default function AdminPage() {
  const router = useRouter();
  const [admin, setAdmin] = useState<Profile | null>(null);
  const [access, setAccess] = useState<"loading" | "admin" | "denied">("loading");
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [requests, setRequests] = useState<StageChangeRequest[]>([]);
  const [studentProfiles, setStudentProfiles] = useState<Record<string, Profile>>({});
  const [statusFilter, setStatusFilter] = useState<OpportunityStatus | "all">("all");
  const [editing, setEditing] = useState<Opportunity | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [openSection, setOpenSection] = useState<string | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [reviewReasons, setReviewReasons] = useState<Record<string, string>>({});
  const tabsRef = useRef<HTMLElement | null>(null);
  const opportunityFormRef = useRef<HTMLDivElement | null>(null);
  const [tabsCanScroll, setTabsCanScroll] = useState(false);
  const [tabsAtEnd, setTabsAtEnd] = useState(false);

  function syncTabsScroll() {
    const el = tabsRef.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    setTabsCanScroll(max > 8);
    // RTL scrollLeft is negative in most browsers; compare magnitudes.
    setTabsAtEnd(max <= 8 || Math.abs(el.scrollLeft) >= max - 8);
  }

  useEffect(() => {
    syncTabsScroll();
    window.addEventListener("resize", syncTabsScroll);
    return () => window.removeEventListener("resize", syncTabsScroll);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [access]);

  useEffect(() => {
    let active = true;
    async function load() {
      if (!supabase) {
        if (active) {
          setAccess("denied");
          setMessage("Supabase غير مضبوط بعد.");
        }
        return;
      }
      try {
        const user = await getCurrentUser();
        if (!user) {
          router.replace("/login");
          return;
        }
        const profile = await ensureProfile(user);
        if (!active) return;
        if (profile.role !== "admin") {
          setAccess("denied");
          return;
        }
        setAdmin(profile);
        setAccess("admin");

        const [opportunitiesResult, requestsResult] = await withTimeout(Promise.all([
          supabase
            .from("opportunities")
            .select(opportunityColumns)
            .order("deadline", { ascending: true }),
          supabase
            .from("stage_change_requests")
            .select(requestColumns)
            .eq("status", "pending")
            .order("created_at", { ascending: true }),
        ]));
        if (opportunitiesResult.error) throw opportunitiesResult.error;
        if (requestsResult.error) throw requestsResult.error;
        if (!active) return;

        const loadedRequests = (requestsResult.data ?? []) as StageChangeRequest[];
        setOpportunities((opportunitiesResult.data ?? []) as Opportunity[]);
        setRequests(loadedRequests);

        const studentIds = [...new Set(loadedRequests.map((request) => request.user_id))];
        if (studentIds.length > 0) {
          const { data, error } = await supabase
            .from("profiles")
            .select(profileColumns)
            .in("id", studentIds);
          if (error) throw error;
          if (active) {
            setStudentProfiles(
              Object.fromEntries(
                ((data ?? []) as Profile[]).map((student) => [student.id, student]),
              ),
            );
          }
        }
      } catch {
        if (active) {
          setMessage("تعذر تحميل بيانات الإدارة. حدّث الصفحة وحاول تاني.");
          setAccess((current) => (current === "loading" ? "denied" : current));
        }
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [router]);

  const visibleOpportunities = useMemo(
    () =>
      statusFilter === "all"
        ? opportunities
        : opportunities.filter((opportunity) => opportunity.status === statusFilter),
    [opportunities, statusFilter],
  );

  function openOpportunityEditor(opportunity: Opportunity | null) {
    setEditing(opportunity);
    setShowForm(true);
    setConfirmDeleteId(null);
    setMessage("");
  }

  useEffect(() => {
    if (!showForm) return;
    opportunityFormRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  }, [editing, showForm]);

  function handleSaved(saved: Opportunity) {
    setOpportunities((current) => {
      const exists = current.some((opportunity) => opportunity.id === saved.id);
      const next = exists
        ? current.map((opportunity) =>
            opportunity.id === saved.id ? saved : opportunity,
          )
        : [...current, saved];
      return next.sort((a, b) => a.deadline.localeCompare(b.deadline));
    });
    setEditing(null);
    setShowForm(false);
    setMessage(
      saved.status === "published"
        ? "تم حفظ الفرصة ونشرها للطلاب المطابقين لاستهدافها فقط."
        : "تم حفظ الفرصة. بالحالة الحالية مش ظاهرة للطلاب.",
    );
  }

  async function deleteOpportunity(opportunity: Opportunity) {
    if (!supabase || busyId) return;
    setBusyId(opportunity.id);
    setMessage("");
    const { error } = await supabase
      .from("opportunities")
      .delete()
      .eq("id", opportunity.id);
    setBusyId(null);
    if (error) {
      setMessage("تعذر حذف الفرصة. حاول تاني.");
      return;
    }
    setOpportunities((current) =>
      current.filter((item) => item.id !== opportunity.id),
    );
    setConfirmDeleteId(null);
    if (editing?.id === opportunity.id) {
      setEditing(null);
      setShowForm(false);
    }
    setMessage("تم حذف الفرصة نهائيًا.");
  }

  async function reviewRequest(
    request: StageChangeRequest,
    decision: "approved" | "rejected",
  ) {
    if (!supabase || !admin || busyId) return;
    const student = studentProfiles[request.user_id];
    setBusyId(request.id);
    setMessage("");
    const reviewedAt = new Date().toISOString();

    try {
      if (decision === "rejected") {
        const reviewReason = (reviewReasons[request.id] ?? "").trim();
        const reject = (withReason: boolean) =>
          supabase!
            .from("stage_change_requests")
            .update({
              status: "rejected",
              reviewed_by: admin.id,
              reviewed_at: reviewedAt,
              ...(withReason && reviewReason
                ? { review_reason: reviewReason }
                : {}),
            })
            .eq("id", request.id)
            .eq("status", "pending")
            .select("id")
            .maybeSingle();
        let { data, error } = await reject(true);
        if (error && reviewReason && /review_reason/.test(error.message ?? "")) {
          // Column not migrated yet: still reject, but say the reason
          // could not be saved for the student.
          ({ data, error } = await reject(false));
          if (!error && data) {
            setRequests((current) => current.filter((item) => item.id !== request.id));
            setMessage("تم رفض الطلب، لكن سبب الرفض ما اتحفظش للطالب لأن عمود review_reason لسه مش موجود في قاعدة البيانات.");
            return;
          }
        }
        if (error || !data) throw error ?? new Error("request not pending");
        setRequests((current) => current.filter((item) => item.id !== request.id));
        setMessage("تم رفض الطلب، وبيانات الطالب الحالية ما اتغيرتش.");
        return;
      }

      if (!student) {
        setMessage("مش لاقيين ملف الطالب المرتبط بالطلب. حدّث الصفحة وحاول تاني.");
        return;
      }

      // Safer sequence: change the locked profile first, and only then mark
      // the request approved. If marking approved fails, try to restore the
      // student's previous segment so the request can be reviewed again.
      const { data: updatedProfile, error: profileError } = await supabase
        .from("profiles")
        .update({
          stage: request.requested_stage,
          grade: request.requested_grade,
          education_system: request.requested_education_system,
          track: request.requested_track,
          onboarding_completed: true,
        })
        .eq("id", request.user_id)
        .select(profileColumns)
        .maybeSingle();
      if (profileError || !updatedProfile) {
        throw profileError ?? new Error("profile not updated");
      }

      const { data: updatedRequest, error: requestError } = await supabase
        .from("stage_change_requests")
        .update({
          status: "approved",
          reviewed_by: admin.id,
          reviewed_at: reviewedAt,
        })
        .eq("id", request.id)
        .eq("status", "pending")
        .select("id")
        .maybeSingle();

      if (requestError || !updatedRequest) {
        const { error: rollbackError } = await supabase
          .from("profiles")
          .update({
            stage: student.stage,
            grade: student.grade,
            education_system: student.education_system,
            track: student.track,
            onboarding_completed: student.onboarding_completed,
          })
          .eq("id", request.user_id);
        setMessage(
          rollbackError
            ? "تنبيه مهم: بيانات الطالب اتغيرت للبيانات المطلوبة، لكن تعذر تعليم الطلب كمقبول وتعذر التراجع تلقائيًا. الطلب لسه ظاهر قيد المراجعة؛ اضغط موافقة تاني عشان تكمل تعليمه كمقبول، أو راجع البيانات يدويًا في Supabase."
            : "تعذر إكمال الموافقة، فرجعنا بيانات الطالب لبياناته السابقة والطلب لسه قيد المراجعة. حاول تاني.",
        );
        return;
      }

      setStudentProfiles((current) => ({
        ...current,
        [student.id]: updatedProfile as Profile,
      }));
      setRequests((current) => current.filter((item) => item.id !== request.id));
      setMessage("تمت الموافقة وتحديث بيانات الطالب المقفولة للبيانات الجديدة.");
    } catch {
      setMessage(
        decision === "approved"
          ? "تعذر تنفيذ الموافقة. الطلب لسه قيد المراجعة؛ حدّث الصفحة واتأكد من بيانات الطالب قبل المحاولة تاني."
          : "تعذر رفض الطلب. حدّث الصفحة وحاول تاني.",
      );
    } finally {
      setBusyId(null);
    }
  }

  if (access === "loading") {
    return (
      <section className="py-8">
        <Card>
          <p className="font-bold">جاري التأكد من صلاحية الإدارة...</p>
        </Card>
      </section>
    );
  }

  if (access === "denied" || !admin) {
    return (
      <section className="mx-auto max-w-2xl py-10">
        <Link href="/" className="inline-flex min-h-11 items-center font-bold text-violet-800">
          رجوع للرئيسية
        </Link>
        <Card className="mt-5">
          <h1 className="summ-page-title">مفيش صلاحية إدارة</h1>
          <p className="mt-3 leading-7 text-slate-600">
            الصفحة دي متاحة بس للحسابات اللي دورها في SUMM هو أدمن. حسابك الحالي
            مش أدمن، وقواعد قاعدة البيانات كمان بتمنع الوصول لبيانات الإدارة.
          </p>
          {message && (
            <p className="mt-4 rounded-xl bg-amber-50 p-3 leading-7 text-amber-900">
              {message}
            </p>
          )}
          <div className="mt-6 flex flex-wrap gap-4 font-bold">
            <Link href="/dashboard" className="text-violet-800">
              الذهاب لفرصي
            </Link>
          </div>
        </Card>
      </section>
    );
  }

  return (
    <section className="summ-admin py-3 sm:py-6">
      {openSection ? (
        <button type="button" onClick={() => setOpenSection(null)} className="mb-2 flex min-h-11 items-center gap-1 text-[15px] font-extrabold text-violet-800">‹ إدارة SUMM</button>
      ) : (
        <h1 className="summ-page-title">إدارة SUMM</h1>
      )}

      {message && (
        <p className="mt-6 rounded-xl bg-amber-50 p-3 leading-7 text-amber-900">
          {message}
        </p>
      )}

      <CollapsibleSection icon="target" tone="violet" className={openSection && openSection !== "opportunities-admin" ? "hidden" : ""} id="opportunities-admin" title="الفرص" badge={`${opportunities.length}`} open={openSection === "opportunities-admin"} onOpenChange={(open) => setOpenSection(open ? "opportunities-admin" : null)}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button type="button" aria-expanded={filtersOpen} onClick={() => setFiltersOpen(!filtersOpen)} className="flex min-h-11 items-center gap-1 text-sm font-bold text-slate-600">فرز {filtersOpen ? "▴" : "▾"}</button>
          {!showForm && (
            <Button className="min-h-11 px-3 py-1 text-sm"
              onClick={() => openOpportunityEditor(null)}
            >
              + إضافة
            </Button>
          )}
        </div>

        {showForm ? (
          <div ref={opportunityFormRef} className="mt-6 scroll-mt-20 border-t border-slate-100 pt-6">
            <AdminOpportunityForm
              key={editing?.id ?? "new"}
              opportunity={editing}
              adminId={admin.id}
              onSaved={handleSaved}
              onCancel={() => {
                setEditing(null);
                setShowForm(false);
              }}
            />
          </div>
        ) : (
          <>
            {filtersOpen && (<div className="mt-2 flex flex-wrap gap-1.5">
              {[{ value: "all" as const, label: "كل الحالات" }, ...opportunityStatusOptions].map(
                (option) => {
                  const selected = statusFilter === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setStatusFilter(option.value)}
                      className={`rounded-full border px-3 py-1 text-sm font-bold transition ${
                        selected
                          ? "border-violet-700 bg-violet-700 text-white"
                          : "border-slate-200 bg-white text-slate-800 hover:border-violet-400 hover:bg-violet-50"
                      }`}
                    >
                      {option.label}
                    </button>
                  );
                },
              )}
            </div>)}

            {visibleOpportunities.length === 0 ? (
              <p className="mt-3 rounded-2xl bg-slate-50 p-3 text-sm text-slate-600">
                مفيش فرص بالحالة دي.
              </p>
            ) : (
              <div className="mt-3 grid gap-2">
                {visibleOpportunities.map((opportunity) => {
                  const risk = deadlineRisk(opportunity);
                  return (
                  <article key={opportunity.id} className="rounded-2xl border border-slate-200 px-3 py-2">
                    <div className="flex min-w-0 items-center gap-1">
                      <button type="button" aria-expanded={expandedId===opportunity.id} onClick={()=>setExpandedId(expandedId===opportunity.id?null:opportunity.id)} className="flex min-h-11 min-w-0 flex-1 items-center justify-between gap-2 text-start">
                        <span className="min-w-0 truncate text-[15px] font-extrabold">{opportunity.title}</span>
                        <span className="flex shrink-0 items-center gap-1.5"><span className="rounded-full bg-violet-600 px-2 py-0.5 text-[11px] font-extrabold text-white">{opportunityStatusLabel(opportunity.status)}</span><span aria-hidden className={expandedId===opportunity.id?"rotate-180 transition":"transition"}>▾</span></span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openOpportunityEditor(opportunity)}
                        aria-label={`تعديل فرصة ${opportunity.title}`}
                        title="تعديل الفرصة"
                        className="flex min-h-11 w-11 shrink-0 items-center justify-center rounded-full transition hover:bg-violet-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600"
                      >
                        <PastelIcon name="edit" tone="violet" size="sm" />
                      </button>
                    </div>
                    {expandedId===opportunity.id && (<div className="pb-2">
                    <p className="text-sm font-bold text-violet-700">{opportunity.provider} • {categoryLabel(opportunity.stage, opportunity.category)}</p>
                    <p className="mt-2 text-sm leading-6 text-slate-600">
                      {opportunity.description}
                    </p>
                    <dl className="mt-4 grid gap-2 leading-7 text-slate-700">
                      <div>
                        <dt className="inline font-black">الاستهداف: </dt>
                        <dd className="inline">{targetSummary(opportunity)}</dd>
                      </div>
                      <div>
                        <dt className="inline font-black">الموعد النهائي: </dt>
                        <dd className="inline">{opportunity.deadline}</dd>
                      </div>
                      <div>
                        <dt className="inline font-black">التوثيق: </dt>
                        <dd className="inline">
                          {opportunity.verified ? "مصدر موثق" : "لسه مش موثق"}
                          {opportunity.verification_confidence !== null
                            ? ` • الثقة ${opportunity.verification_confidence}/100`
                            : ""}
                          {opportunity.last_verified_at
                            ? ` • آخر تحقق ${new Date(opportunity.last_verified_at).toLocaleDateString("ar-EG")}`
                            : ""}
                        </dd>
                      </div>
                    </dl>
                    {(risk.far || risk.unconfirmed || risk.expired) && (
                      <p
                        role="alert"
                        className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm font-bold leading-6 text-amber-900"
                      >
                        {risk.expired
                          ? "تحذير: الموعد النهائي عدى؛ الفرصة دي مش لازم تفضل منشورة من غير تحديث الموعد من المصدر."
                          : risk.far && risk.unconfirmed
                            ? "تحذير: الموعد النهائي بعيد (أكتر من سنة) وغير مؤكد بدليل توثيق كامل؛ راجع المصدر واتأكد إن التاريخ مذكور صراحة قبل ما تعتمد عليه."
                            : risk.far
                              ? "تنبيه: الموعد النهائي بعيد (أكتر من سنة)؛ اتأكد دوريًا من المصدر إنه لسه صح."
                              : "تنبيه: الموعد النهائي غير مؤكد بدليل توثيق كامل (توثيق/آخر تحقق/درجة ثقة ناقص)؛ راجع المصدر قبل الاعتماد عليه."}
                      </p>
                    )}
                    <div className="mt-2 flex flex-wrap gap-x-4 font-bold">
                      {isHttpUrl(opportunity.application_url) ? (
                        <a
                          href={opportunity.application_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex min-h-11 items-center text-violet-800"
                        >
                          رابط التقديم
                        </a>
                      ) : (
                        <span className="inline-flex min-h-11 items-center text-red-700">
                          رابط التقديم فاضي أو غير صالح
                        </span>
                      )}
                      {isHttpUrl(opportunity.source_url) ? (
                        <a
                          href={opportunity.source_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex min-h-11 items-center text-violet-800"
                        >
                          المصدر
                        </a>
                      ) : (
                        <span className="inline-flex min-h-11 items-center text-red-700">
                          رابط المصدر فاضي أو غير صالح
                        </span>
                      )}
                    </div>

                    {confirmDeleteId === opportunity.id ? (
                      <div className="mt-5 rounded-2xl bg-red-50 p-4">
                        <p className="font-bold text-red-900">
                          متأكد إنك عاوز تحذف «{opportunity.title}» نهائيًا؟ الحذف
                          مش هيتلغي.
                        </p>
                        <div className="mt-3 flex flex-wrap gap-3">
                          <button
                            type="button"
                            disabled={busyId === opportunity.id}
                            onClick={() => deleteOpportunity(opportunity)}
                            className="rounded-full bg-red-700 px-3 py-1.5 text-sm font-bold text-white disabled:cursor-not-allowed disabled:border-slate-300 disabled:bg-slate-200 disabled:text-slate-700"
                          >
                            {busyId === opportunity.id
                              ? "جاري الحذف..."
                              : "أيوه، احذف نهائيًا"}
                          </button>
                          <button
                            type="button"
                            disabled={busyId === opportunity.id}
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded-full border border-slate-300 bg-white px-3 py-1.5 text-sm font-bold text-slate-700 disabled:cursor-not-allowed disabled:border-slate-300 disabled:bg-slate-200 disabled:text-slate-700"
                          >
                            إلغاء
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="mt-5 flex flex-wrap gap-3">
                        <Button onClick={() => openOpportunityEditor(opportunity)}>
                          <span className="inline-flex items-center gap-2">
                            <PastelIcon name="edit" tone="violet" size="sm" />
                            تعديل
                          </span>
                        </Button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(opportunity.id)}
                          className="rounded-full border border-red-300 px-3 py-1.5 text-sm font-bold text-red-700"
                        >
                          حذف
                        </button>
                      </div>
                    )}
                    </div>)}
                  </article>
                  );
                })}
              </div>
            )}
          </>
        )}
      </CollapsibleSection>

      <CollapsibleSection icon="search" tone="sky" className={openSection && openSection !== "discovery-admin" ? "hidden" : ""} id="discovery-admin" title="اكتشاف الفرص" open={openSection === "discovery-admin"} onOpenChange={(open) => setOpenSection(open ? "discovery-admin" : null)}><AdminDiscovery
        adminId={admin.id}
        onOpportunityCreated={(created) =>
          setOpportunities((current) =>
            [...current.filter((item) => item.id !== created.id), created].sort(
              (a, b) => a.deadline.localeCompare(b.deadline),
            ),
          )
        }
      /></CollapsibleSection>
      <CollapsibleSection icon="building" tone="teal" className={openSection && openSection !== "ministry-apps-admin" ? "hidden" : ""} id="ministry-apps-admin" title="تطبيقات الوزارات" open={openSection === "ministry-apps-admin"} onOpenChange={(open) => setOpenSection(open ? "ministry-apps-admin" : null)}><AdminMinistryApps adminId={admin.id} /></CollapsibleSection>
      <CollapsibleSection icon="apps" tone="emerald" className={openSection && openSection !== "university-apps-admin" ? "hidden" : ""} id="university-apps-admin" title="تطبيقات هتساعدك" open={openSection === "university-apps-admin"} onOpenChange={(open) => setOpenSection(open ? "university-apps-admin" : null)}><AdminUniversityApps adminId={admin.id} /></CollapsibleSection>
      <CollapsibleSection icon="layout" tone="amber" className={openSection && openSection !== "header-editor" ? "hidden" : ""} id="header-editor" title="الهيدر" open={openSection === "header-editor"} onOpenChange={(open) => setOpenSection(open ? "header-editor" : null)}><AdminHeaderEditor adminId={admin.id} /></CollapsibleSection>
      <CollapsibleSection icon="layout" tone="rose" className={openSection && openSection !== "footer-editor" ? "hidden" : ""} id="footer-editor" title="الفوتر" open={openSection === "footer-editor"} onOpenChange={(open) => setOpenSection(open ? "footer-editor" : null)}><AdminFooterEditor adminId={admin.id} /></CollapsibleSection>
      <CollapsibleSection icon="book" tone="sky" className={openSection && openSection !== "success-stories-admin" ? "hidden" : ""} id="success-stories-admin" title="حكايات SUMM" open={openSection === "success-stories-admin"} onOpenChange={(open) => setOpenSection(open ? "success-stories-admin" : null)}><AdminSuccessStories adminId={admin.id} /></CollapsibleSection>
      <CollapsibleSection icon="mail" tone="teal" className={openSection && openSection !== "newsletter-admin" ? "hidden" : ""} id="newsletter-admin" title="النشرة الأسبوعية" open={openSection === "newsletter-admin"} onOpenChange={(open) => setOpenSection(open ? "newsletter-admin" : null)}><AdminNewsletterPreview /></CollapsibleSection>

      <CollapsibleSection icon="shield" tone="amber" className={openSection && openSection !== "stage-requests-admin" ? "hidden" : ""} id="stage-requests-admin" title="طلبات تغيير المرحلة" badge={`${requests.length}`} open={openSection === "stage-requests-admin"} onOpenChange={(open) => setOpenSection(open ? "stage-requests-admin" : null)}>

        {requests.length === 0 ? (
          <p className="mt-3 rounded-2xl bg-slate-50 p-3 text-sm text-slate-600">
            مفيش طلبات تغيير مرحلة قيد المراجعة دلوقتي.
          </p>
        ) : (
          <div className="mt-3 grid gap-2">
            {requests.map((request) => {
              const student = studentProfiles[request.user_id];
              const currentSegment: Segment = student
                ? profileSegment(student)
                : {
                    stage: request.current_stage ?? "",
                    grade: request.current_grade ?? "",
                    educationSystem: request.current_education_system ?? "",
                    track: request.current_track ?? "",
                  };
              const requestedSegment: Segment = {
                stage: request.requested_stage,
                grade: request.requested_grade,
                educationSystem: request.requested_education_system,
                track: request.requested_track ?? "",
              };
              const busy = busyId === request.id;
              return (
                <article key={request.id} className="rounded-2xl border border-slate-200 px-3 py-2">
                  <button type="button" aria-expanded={expandedId===request.id} onClick={()=>setExpandedId(expandedId===request.id?null:request.id)} className="flex min-h-11 w-full items-center justify-between gap-2 text-start">
                    <span className="min-w-0 truncate text-[15px] font-extrabold">{student ? `${student.first_name} ${student.last_name}`.trim() || "طالب SUMM" : "طالب SUMM"}</span>
                    <span className="flex shrink-0 items-center gap-1.5"><span className="rounded-full bg-amber-500 px-2 py-0.5 text-[11px] font-extrabold text-white">قيد المراجعة</span><span aria-hidden className={expandedId===request.id?"rotate-180 transition":"transition"}>▾</span></span>
                  </button>
                  {expandedId===request.id && (<div className="pb-2">
                  <p className="mt-2 leading-7 text-slate-600" dir="ltr">
                    {student?.email ?? request.user_id}
                  </p>
                  {student && (student.governorate || student.city) && (
                    <p className="mt-1 text-slate-600">
                      {[student.governorate, student.city].filter(Boolean).join(" • ")}
                    </p>
                  )}
                  <div className="mt-4 grid gap-3 md:grid-cols-2">
                    <div className="rounded-2xl bg-slate-50 p-4">
                      <p className="font-black">البيانات الحالية</p>
                      <p className="mt-2 leading-7 text-slate-700">
                        {segmentLabels(currentSegment).join(" • ") || "غير مكتملة"}
                      </p>
                    </div>
                    <div className="rounded-2xl bg-violet-50 p-4">
                      <p className="font-black">البيانات المطلوبة</p>
                      <p className="mt-2 leading-7 text-violet-900">
                        {segmentLabels(requestedSegment).join(" • ")}
                      </p>
                    </div>
                  </div>
                  {request.reason && (
                    <p className="mt-4 leading-7 text-slate-600">
                      السبب: {request.reason}
                    </p>
                  )}
                  <p className="mt-2 text-sm text-slate-500">
                    اتبعت في {new Date(request.created_at).toLocaleString("ar-EG")}
                  </p>
                  <label className="mt-4 block text-[13px] font-extrabold text-slate-600">
                    سبب الرفض (اختياري، بيظهر للطالب)
                    <textarea
                      className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-base font-normal"
                      value={reviewReasons[request.id] ?? ""}
                      onChange={(event) =>
                        setReviewReasons((current) => ({
                          ...current,
                          [request.id]: event.target.value,
                        }))
                      }
                      placeholder="مثال: البيانات المطلوبة مش مطابقة للمدرسة/الجامعة المسجلة"
                    />
                  </label>
                  <div className="mt-4 flex flex-wrap gap-3">
                    <Button
                      disabled={busy}
                      onClick={() => reviewRequest(request, "approved")}
                    >
                      {busy ? "جاري التنفيذ..." : "موافقة وتحديث بيانات الطالب"}
                    </Button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => reviewRequest(request, "rejected")}
                      className="rounded-xl border border-red-300 px-5 py-3 font-bold text-red-700 disabled:cursor-not-allowed disabled:border-slate-300 disabled:bg-slate-200 disabled:text-slate-700"
                    >
                      رفض الطلب
                    </button>
                  </div>
                  </div>)}
                </article>
              );
            })}
          </div>
        )}
      </CollapsibleSection>
    </section>
  );
}
