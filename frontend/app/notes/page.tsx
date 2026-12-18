"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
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
  friendlyWorkspaceError,
  noteColumns,
  type Course,
  type Note,
} from "@/lib/student-workspace";
import { PastelIcon } from "@/components/pastel-icon";
import { supabase, withTimeout } from "@/lib/supabase";
import { useLanguage } from "@/lib/i18n";

type NoteForm = {
  title: string;
  body: string;
  course_id: string;
  is_pinned: boolean;
};

const emptyForm: NoteForm = { title: "", body: "", course_id: "", is_pinned: false };

export default function NotesPage() {
  const { profile, loadingProfile, profileError } = useWorkspaceProfile();
  const { language, locale, tr } = useLanguage();
  const [notes, setNotes] = useState<Note[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [query, setQuery] = useState("");
  const [form, setForm] = useState<NoteForm>(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [messageTone, setMessageTone] = useState<"info" | "error" | "success">("info");
  const [formOpen, setFormOpen] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Note | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    if (!profile || !supabase) return;
    setLoading(true);
    const [notesResult, coursesResult] = await withTimeout(Promise.all([
      supabase
        .from("notes")
        .select(noteColumns)
        .eq("user_id", profile.id)
        .order("is_pinned", { ascending: false })
        .order("updated_at", { ascending: false }),
      supabase
        .from("courses")
        .select(courseColumns)
        .eq("user_id", profile.id)
        .neq("status", "archived")
        .order("title"),
    ])).catch(() => [
      { data: null, error: new Error("timeout") },
      { data: null, error: new Error("timeout") },
    ] as const);
    const error = notesResult.error ?? coursesResult.error;
    if (error) {
      setMessage(friendlyWorkspaceError(error, "تعذر تحميل ملاحظاتك الآن."));
      setMessageTone("error");
    } else {
      setNotes((notesResult.data ?? []) as unknown as Note[]);
      setCourses((coursesResult.data ?? []) as Course[]);
    }
    setLoading(false);
  }, [profile]);

  useEffect(() => {
    if (profile) void load();
  }, [load, profile]);

  const visibleNotes = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return notes;
    return notes.filter((note) =>
      `${note.title} ${note.body} ${note.courses?.title ?? ""}`.toLowerCase().includes(normalized),
    );
  }, [notes, query]);

  function edit(note: Note) {
    setFormOpen(true);
    setEditingId(note.id);
    setForm({
      title: note.title,
      body: note.body,
      course_id: note.course_id ?? "",
      is_pinned: note.is_pinned,
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!profile || !supabase || saving) return;
    if (!form.title.trim()) {
      setMessage("اكتب عنوان للملاحظة.");
      setMessageTone("error");
      return;
    }
    setSaving(true);
    setMessage("");
    const payload = {
      user_id: profile.id,
      course_id: form.course_id || null,
      title: form.title.trim(),
      body: form.body.trim(),
      is_pinned: form.is_pinned,
    };
    const result = editingId
      ? await supabase.from("notes").update(payload).eq("id", editingId).eq("user_id", profile.id)
      : await supabase.from("notes").insert(payload);
    setSaving(false);
    if (result.error) {
      setMessage(friendlyWorkspaceError(result.error, "تعذر حفظ الملاحظة. حاول تاني."));
      setMessageTone("error");
      return;
    }
    setEditingId(null);
    setForm(emptyForm);
    setFormOpen(false);
    setMessage(editingId ? "تم تحديث الملاحظة." : "تم حفظ الملاحظة.");
    setMessageTone("success");
    await load();
  }

  async function togglePin(note: Note) {
    if (!profile || !supabase) return;
    const { error } = await supabase
      .from("notes")
      .update({ is_pinned: !note.is_pinned })
      .eq("id", note.id)
      .eq("user_id", profile.id);
    if (error) {
      setMessage(friendlyWorkspaceError(error, "تعذر تثبيت الملاحظة."));
      setMessageTone("error");
      return;
    }
    await load();
  }

  async function remove() {
    const note = pendingDelete;
    if (!profile || !supabase || !note || deleting) return;
    setDeleting(true);
    const { error } = await supabase
      .from("notes")
      .delete()
      .eq("id", note.id)
      .eq("user_id", profile.id);
    setDeleting(false);
    setPendingDelete(null);
    if (error) {
      setMessage(friendlyWorkspaceError(error, "تعذر حذف الملاحظة."));
      setMessageTone("error");
      return;
    }
    setNotes((current) => current.filter((item) => item.id !== note.id));
    setMessage("تم حذف الملاحظة.");
    setMessageTone("success");
  }

  if (loadingProfile) return <StateCard title={tr("جاري تحميل ملاحظاتك...", "Loading your notes...")} description={tr("لحظات ونجهز ملاحظاتك.", "Preparing your notes.")} />;
  if (profileError) return <StateCard title={tr("تعذر فتح ملاحظاتي", "Could not open My notes")} description={profileError} />;

  return (
    <section className="py-4 sm:py-6">
      <WorkspaceHeader
        title={tr("ملاحظاتي", "My notes")}
        description=""
        action={
          <Button type="button" onClick={() => { setEditingId(null); setForm(emptyForm); setFormOpen((open) => !open); }} aria-expanded={formOpen}>
            {formOpen ? tr("إغلاق النموذج", "Close form") : tr("إضافة ملاحظة", "Add a note")}
          </Button>
        }
      />
      <MessageBanner message={message} tone={messageTone} />

      {formOpen && (
      <Card className="mt-4 p-4 sm:p-5">
        <h2 className="text-xl font-extrabold">{editingId ? tr("تعديل الملاحظة", "Edit note") : tr("ملاحظة جديدة", "New note")}</h2>
        <form className="mt-4 grid min-w-0 gap-3.5" onSubmit={submit}>
          <label className={labelClass}>
            {tr("العنوان", "Title")}
            <input
              className={inputClass}
              value={form.title}
              onChange={(event) => setForm({ ...form, title: event.target.value })}
              placeholder="عنوان يفكرك بسرعة"
              required
            />
          </label>
          <label className={labelClass}>
            {tr("الملاحظة", "Note")}
            <textarea
              className={`${inputClass} min-h-28 resize-y leading-6`}
              value={form.body}
              onChange={(event) => setForm({ ...form, body: event.target.value })}
              placeholder="اكتب اللي عاوز تفتكره..."
            />
          </label>
          <label className={labelClass}>
            {tr("مرتبطة بكورس", "Linked course")}
            <select
              className={inputClass}
              value={form.course_id}
              onChange={(event) => setForm({ ...form, course_id: event.target.value })}
            >
              <option value="">من غير كورس</option>
              {courses.map((course) => (
                <option key={course.id} value={course.id}>
                  {course.title}
                </option>
              ))}
            </select>
          </label>
          <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-[15px] font-bold">
            <input
              type="checkbox"
              className="h-5 w-5 shrink-0 accent-violet-700"
              checked={form.is_pinned}
              onChange={(event) => setForm({ ...form, is_pinned: event.target.checked })}
            />
            {tr("تثبيت الملاحظة فوق", "Pin this note")}
          </label>
          <div className="flex flex-col gap-3 min-[430px]:flex-row">
            <Button type="submit" disabled={saving} className="w-full min-[430px]:w-auto">
              {saving ? tr("جاري الحفظ...", "Saving...") : editingId ? tr("حفظ التعديل", "Save changes") : tr("حفظ الملاحظة", "Save note")}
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

      <label className={`${labelClass} mt-8`}>
        {tr("ابحث في ملاحظاتك", "Search your notes")}
        <input
          className={inputClass}
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="اكتب كلمة من العنوان أو الملاحظة"
        />
      </label>

      {loading ? (
        <StateCard title={tr("جاري تحميل الملاحظات...", "Loading notes...")} description={tr("بنرتب المثبتة والأحدث الأول.", "Pinned and newest notes first.")} />
      ) : visibleNotes.length === 0 && messageTone !== "error" ? (
        <StateCard
          title={notes.length === 0 ? "لسه ما كتبتش ملاحظات" : "مفيش نتيجة مطابقة"}
          description={
            notes.length === 0
              ? "اكتب أول ملاحظة من زرار «إضافة ملاحظة» اللي فوق."
              : "جرّب كلمة بحث مختلفة أو امسح البحث."
          }
        />
      ) : (
        <div className="mt-3 grid min-w-0 gap-2">
          {visibleNotes.map((note) => (
            <Card key={note.id} className="min-w-0 p-2.5">
              <div className="summ-row min-w-0">
                <PastelIcon name="note" tone={note.is_pinned ? "amber" : "violet"} />
                <h2 className="summ-row-title min-w-0 flex-1 break-words">{note.title}</h2>
                {note.is_pinned && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">مثبتة</span>}
                <button type="button" aria-expanded={expandedId === note.id} onClick={() => setExpandedId(expandedId === note.id ? null : note.id)} className="flex min-h-11 w-11 items-center justify-center text-lg text-violet-700" aria-label={tr("التفاصيل", "Details")}>{expandedId === note.id ? "▴" : "▾"}</button>
              </div>
              {expandedId === note.id && (<div className="mt-1 border-t border-slate-100 pt-2">
                {note.courses?.title && <p className="break-words text-[13px] font-bold text-violet-700">{note.courses.title}</p>}
                {note.body && <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-6 text-slate-600">{note.body}</p>}
                <p className="mt-1 text-xs text-slate-500">آخر تعديل: {new Date(note.updated_at).toLocaleDateString(locale)}</p>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  <button type="button" className={`${secondaryButtonClass} px-2 text-sm`} onClick={() => void togglePin(note)}>{note.is_pinned ? "إلغاء التثبيت" : "تثبيت"}</button>
                  <button type="button" className={`${secondaryButtonClass} px-2 text-sm`} onClick={() => edit(note)}>تعديل</button>
                  <button type="button" className={`${dangerButtonClass} px-2 text-sm`} onClick={() => setPendingDelete(note)}>{tr("حذف", "Delete")}</button>
                </div>
              </div>)}
            </Card>
          ))}
        </div>
      )}
      <ConfirmDeleteModal
        open={pendingDelete !== null}
        title={tr("حذف الملاحظة؟", "Delete this note?")}
        description={
          pendingDelete
            ? tr(
                `هيتم حذف ملاحظة «${pendingDelete.title}» نهائيًا.`,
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
