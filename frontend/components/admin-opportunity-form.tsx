"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  deadlineDaysFromToday,
  FAR_DEADLINE_DAYS,
  opportunityColumns,
  opportunityStatusOptions,
  type Opportunity,
  type OpportunityStatus,
} from "@/lib/opportunities";
import { supabase } from "@/lib/supabase";
import { cairoTodayKey } from "@/lib/dates";
import {
  categoryLabel,
  educationSystemOptions,
  governorateOptions,
  gradeOptions,
  opportunityCategoryOptions,
  opportunityTrackOptions,
  optionLabel,
  optionLabels,
  stageOptions,
  type Option,
  type Stage,
} from "@/lib/taxonomy";

type FormState = {
  title: string;
  provider: string;
  description: string;
  category: string;
  stage: Stage | "";
  grades: string[];
  educationSystems: string[];
  tracks: string[];
  governorates: string[];
  deadline: string;
  applicationUrl: string;
  sourceUrl: string;
  verified: boolean;
  confidence: string;
  status: OpportunityStatus;
};

function initialState(opportunity: Opportunity | null): FormState {
  if (!opportunity) {
    return {
      title: "",
      provider: "",
      description: "",
      category: "",
      stage: "",
      grades: [],
      educationSystems: [],
      tracks: [],
      governorates: [],
      deadline: "",
      applicationUrl: "",
      sourceUrl: "",
      verified: false,
      confidence: "",
      status: "draft",
    };
  }
  return {
    title: opportunity.title,
    provider: opportunity.provider,
    description: opportunity.description,
    category: opportunity.category,
    stage: opportunity.stage,
    grades: opportunity.grades ?? [],
    educationSystems: opportunity.education_systems ?? [],
    tracks: opportunity.tracks ?? [],
    governorates: opportunity.governorates ?? [],
    deadline: opportunity.deadline,
    applicationUrl: opportunity.application_url,
    sourceUrl: opportunity.source_url,
    verified: opportunity.verified,
    confidence:
      opportunity.verification_confidence === null
        ? ""
        : String(opportunity.verification_confidence),
    status: opportunity.status,
  };
}

function toggle(values: string[], value: string) {
  return values.includes(value)
    ? values.filter((item) => item !== value)
    : [...values, value];
}

function isHttpUrl(value: string) {
  try {
    const url = new URL(value.trim());
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function SingleCards({
  title,
  hint,
  options,
  value,
  onChange,
}: {
  title: string;
  hint?: string;
  options: Option[];
  value: string;
  onChange: (value: string) => void;
}) {
  const selectedLabel = options.find((option) => option.value === value)?.label;
  return (
    <details className="group mt-4 rounded-2xl bg-slate-50 p-3">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-lg font-black [&::-webkit-details-marker]:hidden">
        <span>{title}{selectedLabel ? ` • ${selectedLabel}` : ""}</span>
        <span aria-hidden="true" className="transition group-open:rotate-180">▾</span>
      </summary>
      {hint && <p className="mt-2 leading-7 text-slate-600">{hint}</p>}
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {options.map((option) => {
          const selected = option.value === value;
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={selected}
              onClick={() => onChange(option.value)}
              className={`rounded-2xl border p-4 text-right font-bold transition ${
                selected
                  ? "border-violet-700 bg-violet-700 text-white shadow-sm"
                  : "border-slate-200 bg-white text-slate-800 hover:border-violet-400 hover:bg-violet-50"
              }`}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </details>
  );
}

function MultiCards({
  title,
  hint,
  options,
  values,
  onChange,
}: {
  title: string;
  hint?: string;
  options: Option[];
  values: string[];
  onChange: (values: string[]) => void;
}) {
  return (
    <details className="group mt-4 rounded-2xl bg-slate-50 p-3">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-lg font-black [&::-webkit-details-marker]:hidden">
        <span>{title} • {values.length === 0 ? "الكل / غير محدد" : values.length}</span>
        <span aria-hidden="true" className="transition group-open:rotate-180">▾</span>
      </summary>
      {hint && <p className="mt-2 leading-7 text-slate-600">{hint}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        {options.map((option) => {
          const selected = values.includes(option.value);
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={selected}
              onClick={() => onChange(toggle(values, option.value))}
              className={`rounded-full border px-4 py-2 font-bold transition ${
                selected
                  ? "border-violet-700 bg-violet-700 text-white"
                  : "border-slate-200 bg-white text-slate-800 hover:border-violet-400 hover:bg-violet-50"
              }`}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </details>
  );
}

export function AdminOpportunityForm({
  opportunity,
  adminId,
  onSaved,
  onCancel,
}: {
  opportunity: Opportunity | null;
  adminId: string;
  onSaved: (saved: Opportunity) => void;
  onCancel: () => void;
}) {
  const [form, setForm] = useState<FormState>(() => initialState(opportunity));
  const [freeConfirmed, setFreeConfirmed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  const trackOptions = useMemo(
    () => opportunityTrackOptions(form.stage, form.educationSystems),
    [form.stage, form.educationSystems],
  );

  function patch(next: Partial<FormState>) {
    setForm((current) => ({ ...current, ...next }));
  }

  function chooseStage(stage: string) {
    patch({
      stage: stage as Stage,
      category: "",
      grades: [],
      educationSystems: [],
      tracks: [],
    });
  }

  function chooseSystems(educationSystems: string[]) {
    const available = new Set(
      opportunityTrackOptions(form.stage, educationSystems).map(
        (option) => option.value,
      ),
    );
    patch({
      educationSystems,
      tracks: form.tracks.filter((track) => available.has(track)),
    });
  }

  function validate(): string {
    if (!form.title.trim()) return "اكتب عنوان الفرصة.";
    if (!form.provider.trim()) return "اكتب الجهة المقدمة للفرصة.";
    if (!form.description.trim()) return "اكتب وصف الفرصة.";
    if (!form.stage) return "اختار مرحلة الفرصة.";
    if (!form.category) return "اختار تصنيف الفرصة.";
    // Stored values outside the stage taxonomy (legacy/hand-edited
    // rows) are invisible in the pickers; name them instead of
    // silently saving a cross-stage leak.
    const invalid = (values: string[], options: Option[]) => {
      const allowed = new Set(options.map((option) => option.value));
      return values.filter((value) => !allowed.has(value));
    };
    if (
      !opportunityCategoryOptions[form.stage].some(
        (option) => option.value === form.category,
      )
    ) {
      return "التصنيف المختار مش تابع للمرحلة دي؛ اختار تصنيفًا من المرحلة نفسها.";
    }
    const badGrades = invalid(form.grades, gradeOptions[form.stage]);
    if (badGrades.length > 0) {
      return `في صفوف مش تابعة للمرحلة دي: ${badGrades.join("، ")}. امسح اختيار الصفوف واختار من المرحلة دي بس.`;
    }
    const badSystems = invalid(
      form.educationSystems,
      educationSystemOptions[form.stage],
    );
    if (badSystems.length > 0) {
      return `في أنظمة تعليم مش تابعة للمرحلة دي: ${badSystems.join("، ")}. امسح اختيار الأنظمة واختار من المرحلة دي بس.`;
    }
    if (form.stage === "youth" && form.tracks.length > 0) {
      return "مرحلة النشء مالهاش مسار؛ امسح اختيار المسارات.";
    }
    const badTracks = invalid(
      form.tracks,
      opportunityTrackOptions(form.stage, form.educationSystems),
    );
    if (badTracks.length > 0) {
      return `في مسارات مش تابعة للمرحلة أو الأنظمة المختارة: ${badTracks.join("، ")}. امسح اختيار المسارات واختار من المرحلة دي بس.`;
    }
    const badGovernorates = invalid(form.governorates, governorateOptions);
    if (badGovernorates.length > 0) {
      return `في محافظات غير معروفة: ${badGovernorates.join("، ")}. امسح اختيار المحافظات واختار من القائمة.`;
    }
    if (form.grades.length === 0) {
      return "اختار صفًا واحدًا على الأقل؛ الفرصة لازم تستهدف صفوف محددة.";
    }
    if (!form.deadline) return "اختار الموعد النهائي.";
    if (!isHttpUrl(form.applicationUrl)) {
      return "رابط التقديم لازم يكون رابطًا صحيحًا يبدأ بـ http:// أو https://.";
    }
    if (!isHttpUrl(form.sourceUrl)) {
      return "رابط المصدر لازم يكون رابطًا صحيحًا يبدأ بـ http:// أو https://.";
    }
    if (form.verified && !form.sourceUrl.trim()) {
      return "الفرصة الموثقة لازم يكون ليها رابط مصدر.";
    }
    if (form.confidence.trim()) {
      const confidence = Number(form.confidence);
      if (!Number.isInteger(confidence) || confidence < 0 || confidence > 100) {
        return "درجة الثقة لازم تكون رقمًا صحيحًا من 0 إلى 100.";
      }
    }
    if (form.status === "published") {
      const today = cairoTodayKey();
      if (form.deadline < today) {
        return "مش ممكن تنشر فرصة موعدها النهائي عدى. حدّث الموعد أو احفظها مسودة/مغلقة.";
      }
      if (!freeConfirmed) {
        return "قبل النشر لازم تأكد إن الفرصة مجانية بالكامل للطالب من مربع التأكيد تحت.";
      }
    }
    return "";
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setMessage("");
    if (!supabase || saving) return;
    const validationError = validate();
    if (validationError) {
      setMessage(validationError);
      return;
    }

    const sourceUrl = form.sourceUrl.trim();
    const newlyVerified =
      form.verified &&
      (!opportunity?.verified || opportunity.source_url !== sourceUrl);
    const payload = {
      organization_id: opportunity?.organization_id ?? null,
      title: form.title.trim(),
      provider: form.provider.trim(),
      description: form.description.trim(),
      category: form.category,
      stage: form.stage as Stage,
      grades: form.grades,
      education_systems: form.educationSystems,
      tracks: form.stage === "youth" ? [] : form.tracks,
      governorates: form.governorates,
      deadline: form.deadline,
      application_url: form.applicationUrl.trim(),
      source_url: sourceUrl,
      verified: form.verified,
      verification_confidence: form.confidence.trim()
        ? Number(form.confidence)
        : null,
      last_verified_at: form.verified
        ? newlyVerified || !opportunity?.last_verified_at
          ? new Date().toISOString()
          : opportunity.last_verified_at
        : null,
      status: form.status,
      created_by: opportunity?.created_by ?? adminId,
      updated_at: new Date().toISOString(),
    };

    setSaving(true);
    const query = opportunity
      ? supabase
          .from("opportunities")
          .update(payload)
          .eq("id", opportunity.id)
          // Optimistic concurrency: never overwrite a row changed
          // since it was opened for editing.
          .eq("updated_at", opportunity.updated_at)
      : supabase.from("opportunities").insert(payload);
    const { data, error } = await query
      .select(opportunityColumns)
      .maybeSingle();
    setSaving(false);

    if (error || !data) {
      setMessage(
        opportunity && !error
          ? "الفرصة اتغيّرت من مكان تاني وانت بتعدّلها؛ ما حفظناش فوق التغيير. اقفل النموذج وافتحها تاني من القائمة بعد تحديث الصفحة."
          : "تعذر حفظ الفرصة. اتأكد إن حسابك أدمن وإن البيانات مطابقة لقواعد قاعدة البيانات، وحاول تاني.",
      );
      return;
    }
    onSaved(data as Opportunity);
  }

  const deadlineDays = form.deadline
    ? deadlineDaysFromToday(form.deadline)
    : null;
  const farDeadline = deadlineDays !== null && deadlineDays > FAR_DEADLINE_DAYS;
  const unconfirmedDeadline =
    Boolean(form.deadline) &&
    (!form.verified || !form.confidence.trim() || !form.sourceUrl.trim());

  const previewSystems =
    form.stage && form.educationSystems.length > 0
      ? optionLabels(
          educationSystemOptions[form.stage],
          form.educationSystems,
        ).join("، ")
      : "كل أنظمة التعليم في المرحلة";
  const previewTracks =
    form.stage === "youth"
      ? "لا يوجد مسار/شعبة لمرحلة النشء"
      : form.tracks.length > 0
        ? optionLabels(trackOptions, form.tracks).join("، ")
        : "كل المسارات/الشعب في المرحلة والصفوف المختارة";

  return (
    <form onSubmit={submit}>
      <h2 className="summ-page-title">
        {opportunity ? "تعديل فرصة" : "إضافة فرصة جديدة"}
      </h2>

      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <label className="block font-bold">
          عنوان الفرصة
          <input
            className="mt-2 w-full rounded-xl border border-slate-300 p-3"
            value={form.title}
            onChange={(event) => patch({ title: event.target.value })}
            required
          />
        </label>
        <label className="block font-bold">
          الجهة المقدمة
          <input
            className="mt-2 w-full rounded-xl border border-slate-300 p-3"
            value={form.provider}
            onChange={(event) => patch({ provider: event.target.value })}
            required
          />
        </label>
      </div>

      <label className="mt-4 block font-bold">
        الوصف
        <textarea
          className="mt-2 min-h-32 w-full rounded-xl border border-slate-300 p-3"
          value={form.description}
          onChange={(event) => patch({ description: event.target.value })}
          required
        />
      </label>

      <SingleCards
        title="مرحلة الفرصة"
        hint="اختيار المرحلة بيصفّي الصفوف وأنظمة التعليم والمسارات اللي تحتها، عشان ما تظهرش اختيارات من مرحلة تانية."
        options={stageOptions}
        value={form.stage}
        onChange={chooseStage}
      />

      {form.stage && (
        <>
          <SingleCards
            title="تصنيف الفرصة"
            options={opportunityCategoryOptions[form.stage]}
            value={form.category}
            onChange={(category) => patch({ category })}
          />
          <MultiCards
            title="الصفوف المستهدفة"
            hint="لازم تختار صفًا واحدًا على الأقل. الطالب مش هيشوف الفرصة إلا لو صفّه من الصفوف دي بالضبط."
            options={gradeOptions[form.stage]}
            values={form.grades}
            onChange={(grades) => patch({ grades })}
          />
          <MultiCards
            title="أنظمة التعليم المستهدفة"
            hint="اختياري: سيبها فاضية لو الفرصة متاحة لكل أنظمة التعليم داخل المرحلة والصفوف المختارة. لو اخترت أنظمة، الطالب لازم يكون من واحد منها."
            options={educationSystemOptions[form.stage]}
            values={form.educationSystems}
            onChange={chooseSystems}
          />
          {form.stage === "youth" ? (
            <p className="mt-8 rounded-2xl bg-slate-50 p-4 leading-7 text-slate-600">
              مرحلة النشء ملهاش مسار/شعبة في نموذج الاستهداف الحالي، فالفرصة
              هتتحدد بالمرحلة والصف ونظام التعليم بس.
            </p>
          ) : (
            <MultiCards
              title={form.stage === "university" ? "الكليات/المجالات المستهدفة" : "المسارات/الشعب المستهدفة"}
              hint="اختياري: سيبها فاضية لو الفرصة متاحة لكل المسارات/الكليات داخل المرحلة والصفوف المختارة. لو اخترت مسارات، الطالب لازم يكون من واحد منها."
              options={trackOptions}
              values={form.tracks}
              onChange={(tracks) => patch({ tracks })}
            />
          )}
        </>
      )}

      <MultiCards
        title="المحافظات"
        hint="اختياري: سيبها فاضية لو الفرصة متاحة لكل المحافظات."
        options={governorateOptions}
        values={form.governorates}
        onChange={(governorates) => patch({ governorates })}
      />

      <div className="mt-8 grid gap-4 md:grid-cols-2">
        <label className="block font-bold">
          الموعد النهائي
          <input
            className="mt-2 w-full rounded-xl border border-slate-300 p-3"
            type="date"
            value={form.deadline}
            onChange={(event) => patch({ deadline: event.target.value })}
            required
          />
        </label>
        <label className="block font-bold">
          درجة ثقة التحقق (0–100، اختياري)
          <input
            className="mt-2 w-full rounded-xl border border-slate-300 p-3"
            type="number"
            min={0}
            max={100}
            step={1}
            value={form.confidence}
            onChange={(event) => patch({ confidence: event.target.value })}
            dir="ltr"
          />
        </label>
        <label className="block font-bold">
          رابط التقديم المباشر
          <input
            className="mt-2 w-full rounded-xl border border-slate-300 p-3"
            type="url"
            value={form.applicationUrl}
            onChange={(event) => patch({ applicationUrl: event.target.value })}
            placeholder="https://..."
            dir="ltr"
            required
          />
        </label>
        <label className="block font-bold">
          رابط المصدر
          <input
            className="mt-2 w-full rounded-xl border border-slate-300 p-3"
            type="url"
            value={form.sourceUrl}
            onChange={(event) => patch({ sourceUrl: event.target.value })}
            placeholder="https://..."
            dir="ltr"
            required
          />
        </label>
      </div>

      {(farDeadline || unconfirmedDeadline) && (
        <p
          role="alert"
          className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-sm font-bold leading-6 text-amber-900"
        >
          {farDeadline && unconfirmedDeadline
            ? "تحذير: الموعد النهائي بعيد (أكتر من سنة) ولسه غير مؤكد بدليل توثيق كامل؛ اتأكد إنه مذكور صراحة في المصدر، ووثّق المصدر وحط درجة ثقة قبل النشر."
            : farDeadline
              ? "تنبيه: الموعد النهائي بعيد (أكتر من سنة)؛ اتأكد إنه مذكور صراحة في المصدر ومش تاريخ متخمن."
              : "تنبيه: الموعد النهائي لسه غير مؤكد بدليل توثيق كامل؛ راجع المصدر ووثّقه وحط درجة ثقة قبل الاعتماد على الموعد."}
        </p>
      )}

      <SingleCards
        title="حالة توثيق المصدر"
        hint="لو علّمتها موثقة، هيتسجل وقت آخر تحقق دلوقتي عند الحفظ لو دي أول مرة تتوثق أو رابط المصدر اتغير."
        options={[
          { value: "verified", label: "مصدر موثق" },
          { value: "unverified", label: "لسه مش موثق" },
        ]}
        value={form.verified ? "verified" : "unverified"}
        onChange={(value) => patch({ verified: value === "verified" })}
      />

      <details className="group mt-4 rounded-2xl bg-slate-50 p-3">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-lg font-black [&::-webkit-details-marker]:hidden">
          <span>حالة الفرصة • {opportunityStatusOptions.find((option) => option.value === form.status)?.label}</span>
          <span aria-hidden="true" className="transition group-open:rotate-180">▾</span>
        </summary>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {opportunityStatusOptions.map((option) => {
            const selected = form.status === option.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={selected}
                onClick={() => {
                  patch({ status: option.value });
                  if (option.value !== "published") setFreeConfirmed(false);
                }}
                className={`rounded-2xl border p-4 text-right transition ${
                  selected
                    ? "border-violet-700 bg-violet-700 text-white shadow-sm"
                    : "border-slate-200 bg-white text-slate-800 hover:border-violet-400 hover:bg-violet-50"
                }`}
              >
                <span className="block font-black">{option.label}</span>
                <span className="mt-1 block text-sm opacity-80">{option.hint}</span>
              </button>
            );
          })}
        </div>
      </details>

      <div className="mt-8 rounded-3xl border border-violet-200 bg-violet-50 p-5">
        <h3 className="text-xl font-black">معاينة الاستهداف قبل الحفظ</h3>
        {form.stage ? (
          <ul className="mt-3 list-disc space-y-2 pr-5 leading-7 text-slate-700">
            <li>المرحلة: {optionLabel(stageOptions, form.stage)}</li>
            <li>
              الصفوف:{" "}
              {form.grades.length > 0
                ? optionLabels(gradeOptions[form.stage], form.grades).join("، ")
                : "لسه ما اخترتش صفوف"}
            </li>
            <li>أنظمة التعليم: {previewSystems}</li>
            <li>المسارات/الكليات: {previewTracks}</li>
            <li>
              المحافظات:{" "}
              {form.governorates.length > 0
                ? form.governorates.join("، ")
                : "كل المحافظات"}
            </li>
            <li>
              التصنيف: {form.category ? categoryLabel(form.stage, form.category) : "لسه ما اخترتش"}
              {" • "}الحالة:{" "}
              {opportunityStatusOptions.find((option) => option.value === form.status)?.label}
              {" • "}الموعد النهائي: {form.deadline || "لسه ما اخترتش"}
            </li>
            <li>
              {form.status === "published"
                ? "بعد الحفظ هتظهر فقط للطالب اللي مرحلته وصفّه ونظام تعليمه ومساره مطابقين للاستهداف ده."
                : "بالحالة الحالية مش هتظهر للطلاب؛ النشر بس هو اللي بيخليها ظاهرة للمطابقين."}
            </li>
          </ul>
        ) : (
          <p className="mt-3 leading-7 text-slate-600">
            اختار المرحلة الأول عشان تشوف ملخص الطلاب اللي الفرصة هتوصلهم.
          </p>
        )}
      </div>

      {form.status === "published" && (
        <label className="mt-6 flex min-h-11 cursor-pointer items-start gap-3 rounded-2xl border border-emerald-300 bg-emerald-50 p-4 font-bold leading-7 text-emerald-950">
          <input
            type="checkbox"
            className="mt-1 h-5 w-5 shrink-0 accent-emerald-700"
            checked={freeConfirmed}
            onChange={(event) => setFreeConfirmed(event.target.checked)}
          />
          <span>
            أؤكد إني راجعت المصدر الرسمي وإن الفرصة دي مجانية بالكامل
            للطالب: مفيش رسوم تقديم ولا اشتراك ولا دفع مطلوب عشان يستفيد
            منها. (SUMM بينشر فرص مجانية بس، والتأكيد ده شرط قبل النشر.)
          </span>
        </label>
      )}

      {message && (
        <p className="mt-6 rounded-xl bg-amber-50 p-3 leading-7 text-amber-900">
          {message}
        </p>
      )}

      <div className="mt-6 flex flex-wrap gap-3">
        <Button
          type="submit"
          disabled={saving || (form.status === "published" && !freeConfirmed)}
          title={
            form.status === "published" && !freeConfirmed
              ? "النشر مقفول لحد ما تأكد إن الفرصة مجانية بالكامل"
              : undefined
          }
        >
          {saving ? "جاري الحفظ..." : opportunity ? "حفظ التعديلات" : "حفظ الفرصة"}
        </Button>
        <button
          type="button"
          onClick={onCancel}
          disabled={saving}
          className="rounded-xl border border-slate-300 px-5 py-3 font-bold text-slate-700 disabled:cursor-not-allowed disabled:border-slate-300 disabled:bg-slate-200 disabled:text-slate-700"
        >
          إلغاء
        </button>
      </div>
    </form>
  );
}
