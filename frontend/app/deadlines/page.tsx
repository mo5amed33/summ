"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  ChoiceCards,
  ConfirmDeleteModal,
  MessageBanner,
  StateCard,
  WorkspaceHeader,
  dangerButtonClass,
  inputClass,
  labelClass,
  secondaryButtonClass,
  useWorkspaceProfile,
} from "@/components/workspace-ui";
import {
  courseColumns,
  defaultDueDateTimeLocal,
  formatDateTime,
  friendlyWorkspaceError,
  priorityLabels,
  taskColumns,
  taskStatusLabels,
  timeRemainingLabel,
  toDateTimeLocal,
  validOptionalUrl,
  type Course,
  type CourseTask,
} from "@/lib/student-workspace";
import { supabase } from "@/lib/supabase";
import { ClosingCalendar } from "@/components/closing-calendar";
import { useLanguage } from "@/lib/i18n";

type Filter = "today" | "week" | "overdue" | "upcoming" | "completed" | "all";
type TaskForm = {
  course_id: string;
  title: string;
  description: string;
  task_url: string;
  due_at: string;
  priority: CourseTask["priority"];
  status: CourseTask["status"];
  estimated_minutes: string;
};

function emptyForm(courseId = ""): TaskForm {
  return {
    course_id: courseId,
    title: "",
    description: "",
    task_url: "",
    due_at: defaultDueDateTimeLocal(),
    priority: "normal",
    status: "pending",
    estimated_minutes: "",
  };
}

function DeadlinesContent() {
  const searchParams = useSearchParams();
  const requestedCourse = searchParams.get("course") ?? "";
  const [tab, setTab] = useState<"tasks" | "calendar">(
    searchParams.get("tab") === "calendar" ? "calendar" : "tasks",
  );
  const { profile, loadingProfile, profileError } = useWorkspaceProfile();
  const { language, locale, tr } = useLanguage();
  const [courses, setCourses] = useState<Course[]>([]);
  const [tasks, setTasks] = useState<CourseTask[]>([]);
  const [filter, setFilter] = useState<Filter>("week");
  const [form, setForm] = useState<TaskForm>(() => emptyForm(requestedCourse));
  const [editingId, setEditingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [messageTone, setMessageTone] = useState<"info" | "error" | "success">("info");
  const [formOpen, setFormOpen] = useState(Boolean(requestedCourse));
  const [pendingDelete, setPendingDelete] = useState<CourseTask | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    if (!profile || !supabase) return;
    setLoading(true);
    const [coursesResult, tasksResult] = await Promise.all([
      supabase
        .from("courses")
        .select(courseColumns)
        .eq("user_id", profile.id)
        .neq("status", "archived")
        .order("title"),
      supabase
        .from("course_tasks")
        .select(taskColumns)
        .eq("user_id", profile.id)
        .order("due_at", { ascending: true }),
    ]);
    const error = coursesResult.error ?? tasksResult.error;
    if (error) {
      setMessage(friendlyWorkspaceError(error, "تعذر تحميل مواعيدك الآن."));
      setMessageTone("error");
    } else {
      setCourses((coursesResult.data ?? []) as Course[]);
      setTasks((tasksResult.data ?? []) as unknown as CourseTask[]);
    }
    setLoading(false);
  }, [profile]);

  useEffect(() => {
    if (profile) void load();
  }, [load, profile]);

  useEffect(() => {
    if (requestedCourse) setForm((current) => ({ ...current, course_id: requestedCourse }));
  }, [requestedCourse]);

  const groups = useMemo(() => {
    const now = new Date();
    const endToday = new Date(now);
    endToday.setHours(23, 59, 59, 999);
    const endWeek = new Date(now.getTime() + 7 * 86_400_000);
    const open = tasks.filter((task) => !["completed", "cancelled"].includes(task.status));
    return {
      today: open.filter((task) => new Date(task.due_at) <= endToday),
      week: open.filter((task) => new Date(task.due_at) <= endWeek),
      overdue: open.filter((task) => new Date(task.due_at) < now),
      upcoming: open.filter((task) => new Date(task.due_at) >= now),
      completed: tasks.filter((task) => task.status === "completed"),
      all: tasks,
    } satisfies Record<Filter, CourseTask[]>;
  }, [tasks]);

  const planTasks = useMemo(() => {
    const priorityWeight = { urgent: 0, high: 1, normal: 2, low: 3 };
    return [...groups.week].sort(
      (a, b) =>
        new Date(a.due_at).getTime() - new Date(b.due_at).getTime() ||
        priorityWeight[a.priority] - priorityWeight[b.priority],
    );
  }, [groups.week]);
  const planMinutes = planTasks.reduce((sum, task) => sum + (task.estimated_minutes ?? 0), 0);

  function edit(task: CourseTask) {
    setFormOpen(true);
    setEditingId(task.id);
    setForm({
      course_id: task.course_id ?? "",
      title: task.title,
      description: task.description ?? "",
      task_url: task.task_url ?? "",
      due_at: toDateTimeLocal(task.due_at),
      priority: task.priority,
      status: task.status,
      estimated_minutes: task.estimated_minutes?.toString() ?? "",
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!profile || !supabase || saving) return;
    if (!form.title.trim() || !form.due_at) {
      setMessage("اكتب اسم المهمة وموعدها النهائي.");
      setMessageTone("error");
      return;
    }
    if (!validOptionalUrl(form.task_url)) {
      setMessage("رابط الدرس أو المهمة لازم يبدأ بـ http:// أو https://");
      setMessageTone("error");
      return;
    }
    const estimated = form.estimated_minutes ? Number(form.estimated_minutes) : null;
    if (estimated !== null && (!Number.isInteger(estimated) || estimated < 1 || estimated > 10080)) {
      setMessage("الوقت التقديري لازم يكون عدد دقائق صحيح.");
      setMessageTone("error");
      return;
    }

    setSaving(true);
    setMessage("");
    const payload = {
      user_id: profile.id,
      course_id: form.course_id || null,
      title: form.title.trim(),
      description: form.description.trim() || null,
      task_url: form.task_url.trim() || null,
      due_at: new Date(form.due_at).toISOString(),
      priority: form.priority,
      status: form.status,
      estimated_minutes: estimated,
      completed_at: form.status === "completed" ? new Date().toISOString() : null,
    };
    const result = editingId
      ? await supabase.from("course_tasks").update(payload).eq("id", editingId).eq("user_id", profile.id)
      : await supabase.from("course_tasks").insert(payload);
    setSaving(false);
    if (result.error) {
      setMessage(friendlyWorkspaceError(result.error, "تعذر حفظ المهمة. حاول تاني."));
      setMessageTone("error");
      return;
    }
    setEditingId(null);
    setForm(emptyForm(requestedCourse));
    setFormOpen(false);
    setMessage(editingId ? "تم تحديث المهمة." : "تمت إضافة المهمة لمواعيدك.");
    setMessageTone("success");
    await load();
  }

  async function setStatus(task: CourseTask, status: CourseTask["status"]) {
    if (!profile || !supabase) return;
    const { error } = await supabase
      .from("course_tasks")
      .update({
        status,
        completed_at: status === "completed" ? new Date().toISOString() : null,
      })
      .eq("id", task.id)
      .eq("user_id", profile.id);
    if (error) {
      setMessage(friendlyWorkspaceError(error, "تعذر تحديث حالة المهمة."));
      setMessageTone("error");
      return;
    }
    await load();
  }

  async function remove() {
    const task = pendingDelete;
    if (!profile || !supabase || !task || deleting) return;
    setDeleting(true);
    const { error } = await supabase
      .from("course_tasks")
      .delete()
      .eq("id", task.id)
      .eq("user_id", profile.id);
    setDeleting(false);
    setPendingDelete(null);
    if (error) {
      setMessage(friendlyWorkspaceError(error, "تعذر حذف المهمة."));
      setMessageTone("error");
      return;
    }
    setTasks((current) => current.filter((item) => item.id !== task.id));
    setMessage("تم حذف المهمة.");
    setMessageTone("success");
  }

  if (loadingProfile) return <StateCard title={tr("جاري تحميل مواعيدك...", "Loading your deadlines...")} description={tr("لحظات ونرتب مهامك.", "Ordering your tasks.")} />;
  if (profileError) return <StateCard title={tr("تعذر فتح متابعة المواعيد", "Could not open Deadlines")} description={profileError} />;

  const visible = groups[filter];

  return (
    <section className="py-4 sm:py-6">
      <WorkspaceHeader
        title={tr("متابعة المواعيد", "Deadlines")}
        description={tr("شوف المطلوب النهارده والأسبوع ده، ورتب مهام الكورسات حسب الديدلاين والأولوية. تذكيرات WhatsApp تتظبط من الإعدادات.", "See what is due today and this week, ordered by deadline and priority. Configure WhatsApp reminders in Settings.")}
        action={
          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={() => { setEditingId(null); setForm(emptyForm(requestedCourse)); setFormOpen((open) => !open); }} aria-expanded={formOpen}>
              {formOpen ? tr("إغلاق النموذج", "Close form") : tr("إضافة موعد", "Add a deadline")}
            </Button>
            <Link href="/settings" className={secondaryButtonClass}>
              {tr("إعدادات التذكير", "Reminder settings")}
            </Link>
          </div>
        }
      />
      <MessageBanner message={message} tone={messageTone} />

      <div className="mt-4 flex gap-2" role="tablist" aria-label={tr("مواعيدي والتقويم", "Deadlines and calendar")}>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "tasks"}
          onClick={() => setTab("tasks")}
          className={`min-h-11 rounded-full border px-4 py-2 text-sm font-bold ${tab === "tasks" ? "border-violet-700 bg-violet-700 text-white" : "border-slate-200 bg-white text-slate-700"}`}
        >
          {tr("مواعيدي", "My deadlines")}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "calendar"}
          onClick={() => setTab("calendar")}
          className={`min-h-11 rounded-full border px-4 py-2 text-sm font-bold ${tab === "calendar" ? "border-violet-700 bg-violet-700 text-white" : "border-slate-200 bg-white text-slate-700"}`}
        >
          ⊞ {tr("تقويم إغلاق الفرص", "Closing calendar")}
        </button>
      </div>

      {tab === "calendar" && profile ? (
        <div className="mt-4">
          <ClosingCalendar profile={profile} />
        </div>
      ) : (
      <>

      <div className="mt-4 grid grid-cols-3 gap-2 sm:gap-3">
        {[
          ["النهارده", groups.today.length],
          ["الأسبوع ده", groups.week.length],
          ["متأخر", groups.overdue.length],
        ].map(([label, count]) => (
          <Card key={label} className="min-w-0 p-3 text-center">
            <p className="text-2xl font-extrabold text-violet-800">{count}</p>
            <p className="mt-1 break-words font-bold text-slate-600">{label}</p>
          </Card>
        ))}
      </div>

      <Card className="mt-3 border-violet-200 bg-violet-50 p-4">
        <h2 className="text-xl font-black text-violet-950">{tr("خطة مساعد SUMM للأسبوع", "Your SUMM Assistant weekly plan")}</h2>
        {planTasks.length === 0 ? (
          <p className="mt-2 leading-7 text-violet-900">
            مفيش مهام مفتوحة مستحقة خلال 7 أيام. ضيف مهمة جديدة لو عندك ديدلاين قريب.
          </p>
        ) : (
          <>
            <p className="mt-2 leading-7 text-violet-900">
              ابدأ بـ«{planTasks[0].title}» لأنه الأقرب في الموعد
              {planTasks[0].courses?.title ? ` ضمن ${planTasks[0].courses.title}` : ""}.
              عندك {planTasks.length} مهمة مفتوحة هذا الأسبوع
              {planMinutes > 0 ? ` بوقت تقديري إجمالي ${planMinutes} دقيقة` : ""}.
            </p>
            <p className="mt-2 text-sm leading-6 text-violet-800">
              الترتيب ده محسوب من مواعيدك وأولوياتك المحفوظة، مش تخمين.
            </p>
          </>
        )}
      </Card>

      {formOpen && (
      <Card className="mt-4 p-4 sm:p-5">
        <h2 className="text-xl font-extrabold">{editingId ? tr("تعديل المهمة", "Edit task") : tr("إضافة مهمة أو ديدلاين", "Add a task or deadline")}</h2>
        <form className="mt-4 grid min-w-0 gap-3.5" onSubmit={submit}>
          <label className={labelClass}>
            {tr("اسم المهمة", "Task name")}
            <input
              className={inputClass}
              value={form.title}
              onChange={(event) => setForm({ ...form, title: event.target.value })}
              placeholder="مثال: تسليم واجب الدرس الثالث"
              required
            />
          </label>
          <label className={labelClass}>
            {tr("الكورس", "Course")}
            <select
              className={inputClass}
              value={form.course_id}
              onChange={(event) => setForm({ ...form, course_id: event.target.value })}
            >
              <option value="">من غير كورس محدد</option>
              {courses.map((course) => (
                <option key={course.id} value={course.id}>
                  {course.title}
                </option>
              ))}
            </select>
          </label>
          {courses.length === 0 && (
            <p className="leading-7 text-slate-600">
              لسه ما ضفتش كورسات. تقدر تضيف مهمة دلوقتي أو{" "}
              <Link href="/courses" className="font-bold text-violet-800 underline">
                تضيف كورس الأول
              </Link>
              .
            </p>
          )}
          <div className="grid min-w-0 gap-4 sm:grid-cols-2">
            <label className={labelClass}>
              {tr("الموعد النهائي", "Deadline")}
              <input
                className={inputClass}
                type="datetime-local"
                value={form.due_at}
                onChange={(event) => setForm({ ...form, due_at: event.target.value })}
                required
              />
            </label>
            <label className={labelClass}>
              {tr("الوقت التقديري بالدقائق", "Estimated minutes")}
              <input
                className={inputClass}
                type="number"
                inputMode="numeric"
                min="1"
                max="10080"
                value={form.estimated_minutes}
                onChange={(event) => setForm({ ...form, estimated_minutes: event.target.value })}
                placeholder="اختياري"
              />
            </label>
          </div>
          <label className={labelClass}>
            {tr("رابط الدرس أو المهمة", "Lesson or task link")}
            <input
              className={inputClass}
              type="url"
              inputMode="url"
              dir="ltr"
              value={form.task_url}
              onChange={(event) => setForm({ ...form, task_url: event.target.value })}
              placeholder="https://..."
            />
          </label>
          <label className={labelClass}>
            {tr("تفاصيل إضافية", "Details")}
            <textarea
              className={`${inputClass} min-h-20 resize-y`}
              value={form.description}
              onChange={(event) => setForm({ ...form, description: event.target.value })}
              placeholder="المطلوب بالضبط، أو ملحوظة تساعدك تبدأ"
            />
          </label>
          <ChoiceCards
            label={tr("الأولوية", "Priority")}
            value={form.priority}
            onChange={(priority) => setForm({ ...form, priority })}
            options={(Object.keys(priorityLabels) as CourseTask["priority"][]).map((priority) => ({
              value: priority,
              label: priorityLabels[priority],
            }))}
          />
          <ChoiceCards
            label={tr("الحالة", "Status")}
            value={form.status}
            onChange={(status) => setForm({ ...form, status })}
            options={(Object.keys(taskStatusLabels) as CourseTask["status"][]).map((status) => ({
              value: status,
              label: taskStatusLabels[status],
            }))}
          />
          <div className="flex flex-col gap-3 min-[430px]:flex-row">
            <Button type="submit" disabled={saving} className="w-full min-[430px]:w-auto">
              {saving ? tr("جاري الحفظ...", "Saving...") : editingId ? tr("حفظ التعديل", "Save changes") : tr("إضافة المهمة", "Add task")}
            </Button>
            <button
              type="button"
              className={secondaryButtonClass}
              onClick={() => {
                setEditingId(null);
                setForm(emptyForm(requestedCourse));
                setFormOpen(false);
              }}
            >
              {tr("إلغاء", "Cancel")}
            </button>
          </div>
        </form>
      </Card>
      )}

      <div className="mt-6 flex gap-2 overflow-x-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {(
          [
            ["today", "النهارده"],
            ["week", "الأسبوع"],
            ["overdue", "متأخر"],
            ["upcoming", "القادم"],
            ["completed", "خلص"],
            ["all", "الكل"],
          ] as Array<[Filter, string]>
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={filter === value}
            onClick={() => setFilter(value)}
            className={`min-h-11 shrink-0 rounded-full border px-4 py-2 font-bold ${
              filter === value
                ? "border-violet-700 bg-violet-700 text-white"
                : "border-slate-200 bg-white text-slate-700"
            }`}
          >
            {label} ({groups[value].length})
          </button>
        ))}
      </div>

      {loading ? (
        <StateCard title={tr("جاري تحميل المهام...", "Loading tasks...")} description={tr("بنرتب مواعيدك حسب الأقرب.", "Sorting by the nearest deadline.")} />
      ) : visible.length === 0 ? (
        <StateCard
          title={tr("مفيش مهام في القسم ده", "No tasks here")}
          description={tr("غيّر الفلتر أو ضيف مهمة جديدة بموعد نهائي من زرار «إضافة موعد» اللي فوق.", "Change the filter or add a task with a deadline using the button above.")}
        />
      ) : (
        <div className="mt-4 grid min-w-0 gap-4 md:grid-cols-2">
          {visible.map((task) => {
            const overdue =
              new Date(task.due_at) < new Date() && !["completed", "cancelled"].includes(task.status);
            const directUrl = task.task_url || task.courses?.course_url;
            return (
              <Card key={task.id} className={`min-w-0 p-4 ${overdue ? "border-red-200" : ""}`}>
                <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
                  <h2 className="min-w-0 break-words text-lg font-extrabold sm:text-xl">{task.title}</h2>
                  <span
                    className={`rounded-full px-3 py-1 text-sm font-bold ${
                      overdue ? "bg-red-50 text-red-800" : "bg-violet-50 text-violet-800"
                    }`}
                  >
                    {timeRemainingLabel(task.due_at, new Date(), language)}
                  </span>
                </div>
                {task.courses?.title && (
                  <p className="mt-2 break-words font-bold text-violet-700">{task.courses.title}</p>
                )}
                {task.description && (
                  <p className="mt-3 break-words leading-7 text-slate-600">{task.description}</p>
                )}
                <p className="mt-3 leading-7 text-slate-600">
                  الموعد: <strong className="text-slate-900">{formatDateTime(task.due_at, locale)}</strong>
                  <br />
                  الأولوية: {priorityLabels[task.priority]} • الحالة: {taskStatusLabels[task.status]}
                  {task.estimated_minutes ? ` • حوالي ${task.estimated_minutes} دقيقة` : ""}
                </p>
                <div className="mt-5 grid grid-cols-2 gap-2 min-[430px]:flex min-[430px]:flex-wrap">
                  {directUrl && (
                    <a href={directUrl} target="_blank" rel="noreferrer" className={secondaryButtonClass}>
                      {tr("فتح المهمة", "Open task")}
                    </a>
                  )}
                  {task.status !== "completed" ? (
                    <button type="button" className={secondaryButtonClass} onClick={() => void setStatus(task, "completed")}>
                      {tr("خلصتها", "Done")}
                    </button>
                  ) : (
                    <button type="button" className={secondaryButtonClass} onClick={() => void setStatus(task, "pending")}>
                      {tr("إعادة فتح", "Reopen")}
                    </button>
                  )}
                  <button type="button" className={secondaryButtonClass} onClick={() => edit(task)}>
                    {tr("تعديل", "Edit")}
                  </button>
                  <button type="button" className={dangerButtonClass} onClick={() => setPendingDelete(task)}>
                    {tr("حذف", "Delete")}
                  </button>
                </div>
              </Card>
            );
          })}
        </div>
      )}
      </>
      )}
      <ConfirmDeleteModal
        open={pendingDelete !== null}
        title={tr("حذف المهمة؟", "Delete this task?")}
        description={
          pendingDelete
            ? tr(
                `هيتم حذف مهمة «${pendingDelete.title}» نهائيًا.`,
                `“${pendingDelete.title}” will be permanently deleted.`,
              )
            : ""
        }
        cancelLabel={tr("إلغاء", "Cancel")}
        confirmLabel={deleting ? tr("جاري الحذف...", "Deleting...") : tr("حذف", "Delete")}
        busy={deleting}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => void remove()}
      />
    </section>
  );
}

export default function DeadlinesPage() {
  const { tr } = useLanguage();
  return (
    <Suspense fallback={<StateCard title={tr("جاري تحميل مواعيدك...", "Loading your deadlines...")} description={tr("لحظات ونرتب مهامك.", "Ordering your tasks.")} />}>
      <DeadlinesContent />
    </Suspense>
  );
}
