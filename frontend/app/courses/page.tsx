"use client";

import Link from "next/link";
import { PastelIcon } from "@/components/pastel-icon";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  ChoiceCards,
  ConfirmDeleteModal,
  MessageBanner,
  StateCard,
  dangerButtonClass,
  inputClass,
  labelClass,
  secondaryButtonClass,
  useWorkspaceProfile,
} from "@/components/workspace-ui";
import {
  courseColumns,
  courseStatusLabels,
  formatDate,
  friendlyWorkspaceError,
  validOptionalUrl,
  type Course,
} from "@/lib/student-workspace";
import { supabase, withTimeout } from "@/lib/supabase";
import { isHttpUrl } from "@/lib/links";
import { useLanguage } from "@/lib/i18n";

type CourseForm = {
  title: string;
  provider: string;
  course_url: string;
  goal: string;
  status: Course["status"];
  starts_on: string;
  ends_on: string;
};

const emptyForm: CourseForm = {
  title: "",
  provider: "",
  course_url: "",
  goal: "",
  status: "active",
  starts_on: "",
  ends_on: "",
};

export default function CoursesPage() {
  const { profile, loadingProfile, profileError } = useWorkspaceProfile();
  const { language, locale, tr } = useLanguage();
  const [courses, setCourses] = useState<Course[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<CourseForm>(emptyForm);
  const [message, setMessage] = useState("");
  const [messageTone, setMessageTone] = useState<"info" | "error" | "success">("info");
  const [formOpen, setFormOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<Course | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    if (!profile || !supabase) return;
    setLoading(true);
    const { data, error } = await withTimeout(
      supabase
        .from("courses")
        .select(courseColumns)
        .eq("user_id", profile.id)
        .order("updated_at", { ascending: false }),
    ).catch(() => ({ data: null, error: new Error("timeout") }));
    if (error) {
      setMessage(friendlyWorkspaceError(error, "تعذر تحميل كورساتك الآن."));
      setMessageTone("error");
    } else {
      setCourses((data ?? []) as Course[]);
    }
    setLoading(false);
  }, [profile]);

  useEffect(() => {
    if (profile) void load();
  }, [load, profile]);

  function edit(course: Course) {
    setFormOpen(true);
    setEditingId(course.id);
    setForm({
      title: course.title,
      provider: course.provider ?? "",
      course_url: course.course_url ?? "",
      goal: course.goal ?? "",
      status: course.status,
      starts_on: course.starts_on ?? "",
      ends_on: course.ends_on ?? "",
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!profile || !supabase || saving) return;
    if (!form.title.trim()) {
      setMessage("اكتب اسم الكورس.");
      setMessageTone("error");
      return;
    }
    if (!validOptionalUrl(form.course_url)) {
      setMessage("رابط الكورس لازم يبدأ بـ http:// أو https://");
      setMessageTone("error");
      return;
    }
    if (form.starts_on && form.ends_on && form.ends_on < form.starts_on) {
      setMessage("تاريخ نهاية الكورس قبل تاريخ البداية.");
      setMessageTone("error");
      return;
    }

    setSaving(true);
    setMessage("");
    const payload = {
      user_id: profile.id,
      title: form.title.trim(),
      provider: form.provider.trim() || null,
      course_url: form.course_url.trim() || null,
      goal: form.goal.trim() || null,
      status: form.status,
      starts_on: form.starts_on || null,
      ends_on: form.ends_on || null,
    };
    const result = editingId
      ? await supabase.from("courses").update(payload).eq("id", editingId).eq("user_id", profile.id)
      : await supabase.from("courses").insert(payload);
    setSaving(false);
    if (result.error) {
      setMessage(friendlyWorkspaceError(result.error, "تعذر حفظ الكورس. حاول تاني."));
      setMessageTone("error");
      return;
    }
    setForm(emptyForm);
    setEditingId(null);
    setFormOpen(false);
    setMessage(editingId ? "تم تحديث الكورس." : "تمت إضافة الكورس.");
    setMessageTone("success");
    await load();
  }

  async function remove() {
    const course = pendingDelete;
    if (!profile || !supabase || !course || deleting) return;
    setDeleting(true);
    const { error } = await supabase
      .from("courses")
      .delete()
      .eq("id", course.id)
      .eq("user_id", profile.id);
    setDeleting(false);
    setPendingDelete(null);
    if (error) {
      setMessage(friendlyWorkspaceError(error, "تعذر حذف الكورس."));
      setMessageTone("error");
      return;
    }
    setCourses((current) => current.filter((item) => item.id !== course.id));
    setMessage("تم حذف الكورس.");
    setMessageTone("success");
  }

  if (loadingProfile) return <StateCard title={tr("جاري تحميل كورساتك...", "Loading your courses...")} description={tr("لحظات ونجهز مساحتك.", "Preparing your workspace.")} />;
  if (profileError) return <StateCard title={tr("تعذر فتح كورساتي", "Could not open My courses")} description={profileError} />;

  return (
    <section className="py-4 sm:py-6">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-[22px] font-extrabold">{tr("كورساتي", "My courses")}</h1>
        <Button type="button" onClick={() => { setEditingId(null); setForm(emptyForm); setFormOpen((open) => !open); }} aria-expanded={formOpen}>
          {formOpen ? tr("إغلاق النموذج", "Close form") : tr("إضافة كورس", "Add a course")}
        </Button>
      </div>
      <MessageBanner message={message} tone={messageTone} />

      {formOpen && (
      <Card className="mt-4 p-4 sm:p-5">
        <h2 className="text-xl font-extrabold">{editingId ? tr("تعديل الكورس", "Edit course") : tr("إضافة كورس", "Add a course")}</h2>
        <form className="mt-4 grid min-w-0 gap-3.5" onSubmit={submit}>
          <label className={labelClass}>
            {tr("اسم الكورس", "Course name")}
            <input
              className={inputClass}
              value={form.title}
              onChange={(event) => setForm({ ...form, title: event.target.value })}
              placeholder="مثال: أساسيات البرمجة"
              autoComplete="off"
              required
            />
          </label>
          <div className="grid min-w-0 gap-4 sm:grid-cols-2">
            <label className={labelClass}>
              {tr("الجهة أو المنصة", "Provider or platform")}
              <input
                className={inputClass}
                value={form.provider}
                onChange={(event) => setForm({ ...form, provider: event.target.value })}
                placeholder="اختياري"
                autoComplete="organization"
              />
            </label>
            <label className={labelClass}>
              {tr("رابط الكورس", "Course link")}
              <input
                className={inputClass}
                type="url"
                inputMode="url"
                dir="ltr"
                value={form.course_url}
                onChange={(event) => setForm({ ...form, course_url: event.target.value })}
                placeholder="https://..."
              />
            </label>
          </div>
          <label className={labelClass}>
            {tr("هدفي من الكورس", "My goal")}
            <textarea
              className={`${inputClass} min-h-20 resize-y`}
              value={form.goal}
              onChange={(event) => setForm({ ...form, goal: event.target.value })}
              placeholder="إيه اللي عاوز تطلع بيه من الكورس؟"
            />
          </label>
          <div className="grid min-w-0 gap-4 sm:grid-cols-2">
            <label className={labelClass}>
              {tr("تاريخ البداية", "Start date")}
              <input
                className={inputClass}
                type="date"
                value={form.starts_on}
                onChange={(event) => setForm({ ...form, starts_on: event.target.value })}
              />
            </label>
            <label className={labelClass}>
              {tr("تاريخ النهاية", "End date")}
              <input
                className={inputClass}
                type="date"
                value={form.ends_on}
                onChange={(event) => setForm({ ...form, ends_on: event.target.value })}
              />
            </label>
          </div>
          <ChoiceCards
            label={tr("حالة الكورس", "Course status")}
            value={form.status}
            onChange={(status) => setForm({ ...form, status })}
            options={(Object.keys(courseStatusLabels) as Course["status"][]).map((status) => ({
              value: status,
              label: courseStatusLabels[status],
            }))}
          />
          <div className="flex flex-col gap-3 min-[430px]:flex-row">
            <Button type="submit" disabled={saving} className="w-full min-[430px]:w-auto">
              {saving ? tr("جاري الحفظ...", "Saving...") : editingId ? tr("حفظ التعديل", "Save changes") : tr("إضافة الكورس", "Add course")}
            </Button>
            <button
              type="button"
              className={secondaryButtonClass}
              onClick={() => {
                setEditingId(null);
                setForm(emptyForm);
                setFormOpen(false);
              }}
            >
              {tr("إلغاء", "Cancel")}
            </button>
          </div>
        </form>
      </Card>
      )}

      {loading ? (
        <StateCard title={tr("جاري تحميل الكورسات...", "Loading courses...")} description={tr("بنراجع كورساتك المحفوظة.", "Checking your saved courses.")} />
      ) : courses.length === 0 && messageTone !== "error" ? (
        <StateCard
          title={tr("لسه ما ضفتش كورسات", "No courses yet")}
          description={tr("ضيف أول كورس من زرار «إضافة كورس» اللي فوق، وبعدها اربط مهامه بمواعيد نهائية عشان مساعد SUMM يتابعك.", "Add your first course with the button above, then connect its tasks to deadlines so SUMM Assistant can follow up.")}
        />
      ) : (
        <div className="mt-3 grid min-w-0 gap-2.5 md:grid-cols-2">
          {courses.map((course) => (
            <Card key={course.id} className="min-w-0 p-2.5">
              <div className="summ-row min-w-0"><PastelIcon name="book" tone="emerald" /><h2 className="summ-row-title min-w-0 flex-1 break-words">{course.title}</h2><button type="button" aria-expanded={expandedId === course.id} onClick={() => setExpandedId(expandedId === course.id ? null : course.id)} className="flex min-h-11 w-11 shrink-0 items-center justify-center text-lg text-violet-700" aria-label={tr("التفاصيل", "Details")}>{expandedId === course.id ? "▴" : "▾"}</button></div>
              {course.provider && <p className="mt-1 text-[13px] font-bold text-violet-700">{course.provider}</p>}
              <p className="mt-1 text-[13px] leading-5 text-slate-500">{tr("تاريخ البداية", "Start date")}: {formatDate(course.starts_on, locale)}</p>
              {expandedId === course.id && (<>
              <span className="rounded-full bg-violet-50 px-3 py-1 text-sm font-bold text-violet-800">{courseStatusLabels[course.status]}</span>
              {course.goal && <p className="mt-3 break-words leading-7 text-slate-600">{course.goal}</p>}
              <p className="mt-3 text-sm leading-6 text-slate-500">{tr("تاريخ النهاية", "End date")}: {formatDate(course.ends_on, locale)}</p>
              <div className="mt-5 grid grid-cols-2 gap-2 min-[430px]:flex min-[430px]:flex-wrap">
                <Link href={`/deadlines?course=${course.id}`} className={secondaryButtonClass}>
                  {tr("إضافة مهمة", "Add task")}
                </Link>
                {isHttpUrl(course.course_url) && (
                  <a href={course.course_url} target="_blank" rel="noreferrer" className={secondaryButtonClass}>
                    {tr("فتح الكورس", "Open course")}
                  </a>
                )}
                <button type="button" className={secondaryButtonClass} onClick={() => edit(course)}>
                  {tr("تعديل", "Edit")}
                </button>
                <button type="button" className={dangerButtonClass} onClick={() => setPendingDelete(course)}>
                  {tr("حذف", "Delete")}
                </button>
              </div>
              </>)}
            </Card>
          ))}
        </div>
      )}
      <ConfirmDeleteModal
        open={pendingDelete !== null}
        title={tr("حذف الكورس؟", "Delete this course?")}
        description={
          pendingDelete
            ? tr(
                `هيتم حذف كورس «${pendingDelete.title}» ومهامه وملاحظاته المرتبطة نهائيًا.`,
                `“${pendingDelete.title}” and its linked tasks and notes will be permanently deleted.`,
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
