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
import { supabase } from "@/lib/supabase";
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
  const tabsRef = useRef<HTMLElement | null>(null);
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
      const user = await getCurrentUser();
      if (!user) {
        router.replace("/login");
        return;
      }
      try {
        const profile = await ensureProfile(user);
        if (!active) return;
        if (profile.role !== "admin") {
          setAccess("denied");
          return;
        }
        setAdmin(profile);
        setAccess("admin");

        const [opportunitiesResult, requestsResult] = await Promise.all([
          supabase
            .from("opportunities")
            .select(opportunityColumns)
            .order("deadline", { ascending: true }),
          supabase
            .from("stage_change_requests")
            .select(requestColumns)
            .eq("status", "pending")
            .order("created_at", { ascending: true }),
        ]);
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
        const { data, error } = await supabase
          .from("stage_change_requests")
          .update({
            status: "rejected",
            reviewed_by: admin.id,
            reviewed_at: reviewedAt,
          })
          .eq("id", request.id)
          .eq("status", "pending")
          .select("id")
          .maybeSingle();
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
        <Link href="/" className="font-bold text-violet-800">
          رجوع للرئيسية
        </Link>
        <Card className="mt-5">
          <h1 className="text-3xl font-black">مفيش صلاحية إدارة</h1>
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
    <section className="py-4 sm:py-6">
      <div>
        <div className="min-w-0">
          <h1 className="text-[22px] font-extrabold leading-7 sm:text-2xl">إدارة SUMM</h1>
          <p className="mt-1 max-w-2xl text-[15px] leading-6 text-slate-600">
            أهلًا {admin.first_name || "بيك"}. من هنا تدير الفرص واكتشاف
            الفرص ومراجعتها وتطبيقات الوزارات وتطبيقات الجامعة والهيدر والفوتر
            وقصص النجاح ومعاينة النشرة الأسبوعية وطلبات تغيير المرحلة.
          </p>
        </div>
      </div>

      <div className="relative mt-4 min-w-0">
      <nav
        ref={tabsRef}
        onScroll={syncTabsScroll}
        aria-label="أقسام الإدارة"
        className="flex min-w-0 gap-1.5 overflow-x-auto pb-1 pe-8 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {[
          ["#opportunities-admin", "الفرص"],
          ["#discovery-admin", "اكتشاف الفرص"],
          ["#ministry-apps-admin", "تطبيقات الوزارات"],
          ["#university-apps-admin", "تطبيقات الجامعة"],
          ["#header-editor", "الهيدر"],
          ["#footer-editor", "الفوتر"],
          ["#success-stories-admin", "حكايات SUMM"],
          ["#newsletter-admin", "النشرة الأسبوعية"],
          ["#stage-requests-admin", "طلبات المرحلة"],
        ].map(([href, label]) => (
          <a
            key={href}
            href={href}
            className="inline-flex min-h-10 shrink-0 items-center rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-sm font-bold text-slate-700 transition hover:border-violet-300 hover:bg-violet-50"
          >
            {label}
          </a>
        ))}
      </nav>
      {tabsCanScroll && !tabsAtEnd && (
        <>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 end-0 w-10 bg-gradient-to-l from-[var(--background)] via-[var(--background)]/70 to-transparent rtl:bg-gradient-to-r"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute end-0.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full border border-violet-200 bg-white text-sm font-extrabold text-violet-800 shadow-sm rtl:rotate-180"
          >
            ›
          </span>
        </>
      )}
      </div>
      {tabsCanScroll && !tabsAtEnd && (
        <p className="mt-1 text-[13px] font-bold text-slate-500">
          اسحب تبويبات الأقسام لعرض باقي أقسام الإدارة.
        </p>
      )}

      {message && (
        <p className="mt-6 rounded-xl bg-amber-50 p-3 leading-7 text-amber-900">
          {message}
        </p>
      )}

      <Card id="opportunities-admin" className="mt-6 scroll-mt-20 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-extrabold sm:text-2xl">الفرص</h2>
            <p className="mt-2 text-slate-600">
              {opportunities.length} فرصة إجمالًا •{" "}
              {opportunities.filter((item) => item.status === "published").length}{" "}
              منشورة
            </p>
          </div>
          {!showForm && (
            <Button
              onClick={() => {
                setEditing(null);
                setShowForm(true);
                setMessage("");
              }}
            >
              إضافة فرصة جديدة
            </Button>
          )}
        </div>

        {showForm ? (
          <div className="mt-6 border-t border-slate-100 pt-6">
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
            <div className="mt-6 flex flex-wrap gap-2">
              {[{ value: "all" as const, label: "كل الحالات" }, ...opportunityStatusOptions].map(
                (option) => {
                  const selected = statusFilter === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setStatusFilter(option.value)}
                      className={`rounded-full border px-4 py-2 font-bold transition ${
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
            </div>

            {visibleOpportunities.length === 0 ? (
              <p className="mt-6 rounded-2xl bg-slate-50 p-5 leading-7 text-slate-600">
                مفيش فرص بالحالة دي لسه. اضغط «إضافة فرصة جديدة» وابدأ بمسودة،
                وبعد مراجعة الاستهداف والمصدر انشرها.
              </p>
            ) : (
              <div className="mt-6 grid gap-4">
                {visibleOpportunities.map((opportunity) => {
                  const risk = deadlineRisk(opportunity);
                  return (
                  <article
                    key={opportunity.id}
                    className="rounded-3xl border border-slate-200 p-5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="font-bold text-violet-700">
                          {opportunity.provider} •{" "}
                          {categoryLabel(opportunity.stage, opportunity.category)}
                        </p>
                        <h3 className="mt-1 text-2xl font-black">{opportunity.title}</h3>
                      </div>
                      <span className="rounded-full bg-violet-50 px-3 py-1 font-bold text-violet-900">
                        {opportunityStatusLabel(opportunity.status)}
                      </span>
                    </div>
                    <p className="mt-3 leading-7 text-slate-600">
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
                    <div className="mt-4 flex flex-wrap gap-4 font-bold">
                      <a
                        href={opportunity.application_url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-violet-800"
                      >
                        رابط التقديم
                      </a>
                      <a
                        href={opportunity.source_url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-violet-800"
                      >
                        المصدر
                      </a>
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
                            className="rounded-xl bg-red-700 px-5 py-3 font-bold text-white disabled:cursor-not-allowed disabled:border-slate-300 disabled:bg-slate-200 disabled:text-slate-700"
                          >
                            {busyId === opportunity.id
                              ? "جاري الحذف..."
                              : "أيوه، احذف نهائيًا"}
                          </button>
                          <button
                            type="button"
                            disabled={busyId === opportunity.id}
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded-xl border border-slate-300 bg-white px-5 py-3 font-bold text-slate-700 disabled:cursor-not-allowed disabled:border-slate-300 disabled:bg-slate-200 disabled:text-slate-700"
                          >
                            إلغاء
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="mt-5 flex flex-wrap gap-3">
                        <Button
                          onClick={() => {
                            setEditing(opportunity);
                            setShowForm(true);
                            setMessage("");
                          }}
                        >
                          تعديل
                        </Button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(opportunity.id)}
                          className="rounded-xl border border-red-300 px-5 py-3 font-bold text-red-700"
                        >
                          حذف
                        </button>
                      </div>
                    )}
                  </article>
                  );
                })}
              </div>
            )}
          </>
        )}
      </Card>

      <AdminDiscovery
        adminId={admin.id}
        onOpportunityCreated={(created) =>
          setOpportunities((current) =>
            [...current.filter((item) => item.id !== created.id), created].sort(
              (a, b) => a.deadline.localeCompare(b.deadline),
            ),
          )
        }
      />
      <AdminMinistryApps adminId={admin.id} />
      <AdminUniversityApps adminId={admin.id} />
      <AdminHeaderEditor adminId={admin.id} />
      <AdminFooterEditor adminId={admin.id} />
      <AdminSuccessStories adminId={admin.id} />
      <AdminNewsletterPreview />

      <Card id="stage-requests-admin" className="mt-6 scroll-mt-20 p-4 sm:p-5">
        <h2 className="text-xl font-extrabold sm:text-2xl">طلبات تغيير المرحلة قيد المراجعة</h2>
        <p className="mt-2 leading-7 text-slate-600">
          الموافقة بتحدّث بيانات الطالب المقفولة الأول، وبعد نجاحها بس بنعلّم
          الطلب كمقبول. الرفض مش بيغيّر بيانات الطالب.
        </p>

        {requests.length === 0 ? (
          <p className="mt-6 rounded-2xl bg-slate-50 p-5 leading-7 text-slate-600">
            مفيش طلبات تغيير مرحلة قيد المراجعة دلوقتي.
          </p>
        ) : (
          <div className="mt-6 grid gap-4">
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
                <article
                  key={request.id}
                  className="rounded-3xl border border-slate-200 p-5"
                >
                  <h3 className="text-2xl font-black">
                    {student
                      ? `${student.first_name} ${student.last_name}`.trim() || "طالب SUMM"
                      : "طالب SUMM"}
                  </h3>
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
                  <div className="mt-5 flex flex-wrap gap-3">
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
                </article>
              );
            })}
          </div>
        )}
      </Card>
    </section>
  );
}
