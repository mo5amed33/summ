"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Card } from "@/components/ui/card";
import {
  inputClass,
  labelClass,
  secondaryButtonClass,
} from "@/components/workspace-ui";
import {
  yearlyGoalColumns,
  type YearlyGoal,
} from "@/lib/engagement";
import { useLanguage } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { friendlyWorkspaceError } from "@/lib/student-workspace";

/**
 * «أهداف السنة»: per-user goals with target date and progress %.
 * Owner-only RLS (yearly_goals table). Until its SQL runs, shows the
 * honest database-activation message instead of failing silently.
 */
export function YearlyGoals({ userId, embedded = false }: { userId: string; embedded?: boolean }) {
  const { locale, tr } = useLanguage();
  const [goals, setGoals] = useState<YearlyGoal[]>([]);
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState("");
  const [targetDate, setTargetDate] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      if (!supabase) {
        if (active) {
          setUnavailable(true);
          setLoading(false);
        }
        return;
      }
      const { data, error } = await supabase
        .from("yearly_goals")
        .select(yearlyGoalColumns)
        .eq("user_id", userId)
        .neq("status", "archived")
        .order("target_date", { ascending: true, nullsFirst: false });
      if (!active) return;
      if (error) {
        setUnavailable(true);
      } else {
        setGoals((data ?? []) as YearlyGoal[]);
      }
      setLoading(false);
    }
    void load();
    return () => {
      active = false;
    };
  }, [userId]);

  async function addGoal(event: FormEvent) {
    event.preventDefault();
    if (!supabase || !title.trim() || saving) return;
    setSaving(true);
    setMessage("");
    const { data, error } = await supabase
      .from("yearly_goals")
      .insert({
        user_id: userId,
        title: title.trim(),
        target_date: targetDate || null,
        progress: 0,
        status: "active",
      })
      .select(yearlyGoalColumns)
      .single();
    setSaving(false);
    if (error) {
      setMessage(
        friendlyWorkspaceError(
          error,
          tr("تعذر حفظ الهدف. حاول تاني.", "Couldn't save the goal. Try again."),
        ),
      );
      return;
    }
    setGoals((current) => [...current, data as YearlyGoal]);
    setTitle("");
    setTargetDate("");
    setShowForm(false);
  }

  async function updateGoal(goal: YearlyGoal, patch: Partial<YearlyGoal>) {
    if (!supabase) return;
    const next = { ...goal, ...patch };
    if (next.progress >= 100) next.status = "completed";
    else if (next.status === "completed") next.status = "active";
    setGoals((current) =>
      current.map((item) => (item.id === goal.id ? next : item)),
    );
    const { error } = await supabase
      .from("yearly_goals")
      .update({ progress: next.progress, status: next.status })
      .eq("id", goal.id)
      .eq("user_id", userId);
    if (error) {
      setGoals((current) =>
        current.map((item) => (item.id === goal.id ? goal : item)),
      );
      setMessage(
        tr("تعذر تحديث الهدف. حاول تاني.", "Couldn't update the goal. Try again."),
      );
    }
  }

  async function removeGoal(goal: YearlyGoal) {
    if (!supabase) return;
    const previous = goals;
    setGoals((current) => current.filter((item) => item.id !== goal.id));
    const { error } = await supabase
      .from("yearly_goals")
      .delete()
      .eq("id", goal.id)
      .eq("user_id", userId);
    if (error) {
      setGoals(previous);
      setMessage(
        tr("تعذر حذف الهدف. حاول تاني.", "Couldn't delete the goal. Try again."),
      );
    }
  }

  return (
    <Card className={embedded ? "border-0 p-0 shadow-none" : "mt-4 p-4 sm:p-5"}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          {!embedded && (
            <h2 className="text-lg font-extrabold">
              {tr("أهداف السنة", "Yearly goals")}
            </h2>
          )}
          <p className="mt-0.5 text-sm leading-6 text-slate-600">
            {tr(
              "حط أهدافك للسنة وتابع تقدمك خطوة بخطوة.",
              "Set your goals for the year and track your progress step by step.",
            )}
          </p>
        </div>
        {!unavailable && (
          <button
            type="button"
            onClick={() => setShowForm((open) => !open)}
            className="inline-flex min-h-11 items-center rounded-full bg-violet-700 px-4 py-2 text-sm font-bold text-white"
          >
            {showForm
              ? tr("إلغاء", "Cancel")
              : tr("إضافة هدف", "Add a goal")}
          </button>
        )}
      </div>

      {message && (
        <p role="alert" className="mt-3 rounded-xl bg-amber-50 p-3 text-sm leading-6 text-amber-900">
          {message}
        </p>
      )}

      {loading ? (
        <p className="mt-3 text-[15px] font-bold text-slate-500">
          {tr("جاري تحميل أهدافك...", "Loading your goals...")}
        </p>
      ) : unavailable ? (
        <p className="mt-3 rounded-2xl bg-slate-50 p-4 leading-7 text-slate-600">
          {tr(
            "الميزة جاهزة في التطبيق، لكن جدولها لسه محتاج تفعيل في قاعدة البيانات. جرّب بعد تشغيل تحديث قاعدة البيانات.",
            "This feature is ready in the app, but its table still needs database activation. Try again after the database update runs.",
          )}
        </p>
      ) : (
        <>
          {showForm && (
            <form onSubmit={addGoal} className="mt-4 grid gap-3">
              <label className={labelClass}>
                {tr("هدفك إيه؟", "What is your goal?")}
                <input
                  className={inputClass}
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  maxLength={160}
                  required
                  placeholder={tr(
                    "مثال: أقدم على منحة تبادل ثقافي",
                    "e.g. Apply for an exchange scholarship",
                  )}
                />
              </label>
              <label className={labelClass}>
                {tr("عايز تحققه قبل إمتى؟ (اختياري)", "Target date (optional)")}
                <input
                  className={inputClass}
                  type="date"
                  value={targetDate}
                  onChange={(event) => setTargetDate(event.target.value)}
                />
              </label>
              <button
                type="submit"
                disabled={saving || !title.trim()}
                className="inline-flex min-h-11 items-center justify-center rounded-full bg-violet-700 px-5 py-2.5 font-bold text-white disabled:opacity-60"
              >
                {saving
                  ? tr("جاري الحفظ...", "Saving...")
                  : tr("حفظ الهدف", "Save goal")}
              </button>
            </form>
          )}

          {goals.length === 0 && !showForm ? (
            <p className="mt-3 rounded-2xl bg-slate-50 p-4 leading-7 text-slate-600">
              {tr(
                "لسه ما حطيتش أهداف للسنة. اضغط «إضافة هدف» وابدأ بأهم هدف عندك.",
                "You have not set yearly goals yet. Tap “Add a goal” and start with your most important one.",
              )}
            </p>
          ) : (
            <div className="mt-4 grid gap-3">
              {goals.map((goal) => (
                <article
                  key={goal.id}
                  className={`rounded-2xl border p-3.5 ${
                    goal.status === "completed"
                      ? "border-teal-300 bg-teal-50"
                      : "border-slate-200 bg-white"
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="font-extrabold leading-6">{goal.title}</h3>
                      <p className="text-sm leading-6 text-slate-500">
                        {goal.status === "completed"
                          ? tr("اتحقق ✓", "Achieved ✓")
                          : goal.target_date
                            ? `${tr("قبل", "By")} ${new Intl.DateTimeFormat(locale, {
                                day: "numeric",
                                month: "long",
                                year: "numeric",
                              }).format(new Date(`${goal.target_date}T12:00:00`))}`
                            : tr("من غير موعد محدد", "No target date")}
                      </p>
                    </div>
                    <span className="rounded-full bg-violet-100 px-2.5 py-1 text-sm font-extrabold text-violet-900">
                      {goal.progress.toLocaleString(locale)}%
                    </span>
                  </div>
                  <div
                    className="mt-2.5 h-2.5 overflow-hidden rounded-full bg-slate-200"
                    role="progressbar"
                    aria-valuenow={goal.progress}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={goal.title}
                  >
                    <div
                      className="h-full rounded-full bg-gradient-to-l from-violet-700 to-teal-500 transition-all"
                      style={{ width: `${goal.progress}%` }}
                    />
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {[0, 25, 50, 75, 100].map((step) => (
                      <button
                        key={step}
                        type="button"
                        aria-pressed={goal.progress === step}
                        onClick={() => updateGoal(goal, { progress: step })}
                        className={`min-h-11 rounded-full border px-3.5 py-1.5 text-sm font-bold transition ${
                          goal.progress === step
                            ? "border-violet-700 bg-violet-700 text-white"
                            : "border-slate-200 bg-white text-slate-800 hover:border-violet-400"
                        }`}
                      >
                        {step.toLocaleString(locale)}%
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => removeGoal(goal)}
                      className={`${secondaryButtonClass} !border-red-300 !text-red-700`}
                    >
                      {tr("حذف", "Delete")}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}
    </Card>
  );
}
