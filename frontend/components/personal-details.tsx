"use client";

import { useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { profileAvatarColor, profileAvatarUrl, profileCompleteness, type Profile } from "@/lib/profile";
import { supabase, withTimeout } from "@/lib/supabase";
import { governorateOptions, interestOptions } from "@/lib/taxonomy";

export const AVATAR_COLORS = ["violet", "teal", "orange", "pink", "blue", "green"] as const;
export const AVATAR_BG: Record<string, string> = {
  violet: "bg-violet-600", teal: "bg-teal-600", orange: "bg-orange-500",
  pink: "bg-pink-500", blue: "bg-blue-600", green: "bg-green-600",
};
const SKILL_OPTIONS = [
  "البرمجة", "التصميم", "الكتابة", "اللغة الإنجليزية", "الرياضيات",
  "القيادة", "العمل الجماعي", "البحث العلمي", "التسويق", "الفيديو والمونتاج",
];

const chip = (active: boolean) =>
  `inline-flex min-h-11 items-center rounded-full border px-2.5 py-1 text-[13px] font-bold transition ${
    active
      ? "border-violet-700 bg-violet-700 text-white"
      : "border-slate-200 bg-white text-slate-700 hover:border-violet-300"
  }`;
const smallInput =
  "min-h-11 w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 text-base outline-none focus:border-violet-600";
const smallLabel = "grid min-w-0 gap-1 text-[13px] font-extrabold text-slate-600";

/**
 * Compact personal details inside Settings: avatar, completeness,
 * mandatory institution name, governorate/city, interests and skills.
 * Extended columns need SUMM-profile-personal.sql; before it runs, base
 * fields still save and the user gets a clear note instead of an error.
 */
export function PersonalDetails({
  profile,
  onSaved,
  showHeader = true,
}: {
  profile: Profile;
  onSaved: (profile: Profile) => void;
  /** The profile page has its own photo/completeness header; hide this one. */
  showHeader?: boolean;
}) {
  const { tr } = useLanguage();
  const [institution, setInstitution] = useState(profile.institution_name ?? "");
  const [governorate, setGovernorate] = useState(profile.governorate ?? "");
  const [city, setCity] = useState(profile.city ?? "");
  const [interests, setInterests] = useState<string[]>(profile.interests ?? []);
  const [skills, setSkills] = useState<string[]>(profile.skills ?? []);
  const [customSkill, setCustomSkill] = useState("");
  const [avatar, setAvatar] = useState(profileAvatarColor(profile) ?? "violet");
  const [avatarColorDirty, setAvatarColorDirty] = useState(false);
  const photoUrl = profileAvatarUrl(profile);
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState("");
  const [noteIsError, setNoteIsError] = useState(false);

  const draft: Profile = {
    ...profile, institution_name: institution, governorate, city,
    interests, skills,
    // Never overwrite a photo stored in avatar_style with a color name
    // unless the student actually picked a new color here.
    avatar_style: avatarColorDirty ? avatar : profile.avatar_style,
  };
  const completeness = profileCompleteness(draft);
  const initials = `${profile.first_name?.[0] ?? ""}${profile.last_name?.[0] ?? ""}` || "S";
  const institutionLabel =
    profile.stage === "university"
      ? tr("اسم الجامعة", "University name")
      : tr("اسم المدرسة", "School name");

  const toggle = (list: string[], set: (v: string[]) => void, value: string) =>
    set(list.includes(value) ? list.filter((v) => v !== value) : [...list, value].slice(0, 12));

  async function save() {
    if (!supabase || saving) return;
    if (institution.trim().length < 3) {
      setNote(tr(`${institutionLabel} إلزامي، اكتبه كامل.`, `${institutionLabel} is required.`));
      return;
    }
    if (!governorate || !city.trim()) {
      setNote(tr("اختار المحافظة واكتب المدينة أو المركز.", "Choose governorate and city."));
      return;
    }
    setSaving(true);
    setNote("");
    setNoteIsError(false);
    // Institution first: NOT VALID mandatory constraint rejects any update
    // of an old onboarded row still missing it.
    let extendedError: unknown = null;
    let baseError: unknown = null;
    try {
      const extended = await withTimeout(
        supabase
          .from("profiles")
          .update({
            institution_name: institution.trim(),
            skills,
            ...(avatarColorDirty ? { avatar_style: avatar } : {}),
          })
          .eq("id", profile.id),
      );
      extendedError = extended.error;
    } catch (error) {
      extendedError = error;
    }
    try {
      const base = await withTimeout(
        supabase
          .from("profiles")
          .update({ governorate, city: city.trim(), interests })
          .eq("id", profile.id),
      );
      baseError = base.error;
    } catch (error) {
      baseError = error;
    }
    setSaving(false);
    // Any failure must surface as a failure — never a fake "Saved." —
    // and onSaved only receives the parts that actually persisted.
    if (baseError && extendedError) {
      setNoteIsError(true);
      setNote(tr("تعذر الحفظ، حاول تاني.", "Could not save, try again."));
      return;
    }
    if (baseError) {
      onSaved({
        ...profile,
        institution_name: institution.trim(),
        skills,
        avatar_style: draft.avatar_style,
      });
      setNoteIsError(true);
      setNote(
        tr(
          "اتحفظ اسم الجامعة/المدرسة والمهارات، لكن تعذر حفظ المحافظة والمدينة والاهتمامات. حاول تاني.",
          "Institution and skills saved, but governorate, city and interests could not be saved. Try again.",
        ),
      );
      return;
    }
    if (extendedError) {
      onSaved({ ...draft, institution_name: profile.institution_name, skills: profile.skills, avatar_style: profile.avatar_style });
      setNoteIsError(true);
      setNote(
        tr(
          "اتحفظت المحافظة والمدينة والاهتمامات، لكن تعذر حفظ اسم الجامعة/المدرسة والمهارات والأفاتار. لو المشكلة استمرت كلّم إدارة SUMM.",
          "Governorate, city and interests saved, but institution, skills and avatar could not be saved. Contact SUMM admin if it persists.",
        ),
      );
      return;
    }
    onSaved(draft);
    setNote(tr("تم الحفظ.", "Saved."));
  }

  return (
    <div className="grid min-w-0 gap-3">
      {showHeader && (
      <div className="flex items-center gap-2.5">
        {photoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- user photo / data URL
          <img src={photoUrl} alt="" className="h-11 w-11 shrink-0 rounded-full object-cover" />
        ) : (
          <span aria-hidden="true" className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[15px] font-black text-white ${AVATAR_BG[avatar] ?? AVATAR_BG.violet}`}>
            {initials}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-extrabold">
            {profile.first_name} {profile.last_name}
          </p>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100" aria-label={`${completeness}%`}>
            <div className="h-full bg-teal-500 transition-all" style={{ width: `${completeness}%` }} />
          </div>
          <p className="mt-0.5 text-[12px] font-bold text-slate-500">
            {tr(`اكتمال الملف ${completeness}%`, `Profile ${completeness}% complete`)}
          </p>
        </div>
      </div>
      )}

      {showHeader && !photoUrl && (
      <div className="flex flex-wrap items-center gap-1" role="group" aria-label={tr("لون الأفاتار", "Avatar color")}>
        {AVATAR_COLORS.map((color) => (
          <button
            key={color}
            type="button"
            aria-pressed={avatar === color}
            aria-label={color}
            onClick={() => { setAvatar(color); setAvatarColorDirty(true); }}
            className="flex min-h-11 min-w-11 items-center justify-center"
          >
            <span className={`h-7 w-7 rounded-full ${AVATAR_BG[color]} ${avatar === color ? "ring-2 ring-violet-700 ring-offset-2" : ""}`} />
          </button>
        ))}
      </div>
      )}

      <label className={smallLabel}>
        {institutionLabel} <span className="text-violet-700">*</span>
        <input className={smallInput} value={institution} required
          onChange={(e) => setInstitution(e.target.value)}
          placeholder={profile.stage === "university" ? tr("مثال: جامعة المنصورة الأهلية", "e.g. Mansoura National University") : tr("مثال: مدرسة النور الثانوية", "School name")} />
      </label>

      <div className="grid min-w-0 gap-1">
        <p className="text-[13px] font-extrabold text-slate-600">{tr("المحافظة", "Governorate")}</p>
        <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto pe-1">
          {governorateOptions.map((option) => (
            <button key={option.value} type="button" aria-pressed={governorate === option.value}
              onClick={() => setGovernorate(option.value)} className={chip(governorate === option.value)}>
              {option.label}
            </button>
          ))}
        </div>
      </div>

      <label className={smallLabel}>
        {tr("المدينة أو المركز", "City / district")}
        <input className={smallInput} value={city} onChange={(e) => setCity(e.target.value)} />
      </label>

      <div className="grid min-w-0 gap-1">
        <p className="text-[13px] font-extrabold text-slate-600">{tr("اهتماماتك", "Interests")}</p>
        <div className="flex flex-wrap gap-1.5">
          {interestOptions.map((option) => (
            <button key={option.value} type="button" aria-pressed={interests.includes(option.value)}
              onClick={() => toggle(interests, setInterests, option.value)} className={chip(interests.includes(option.value))}>
              {option.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid min-w-0 gap-1">
        <p className="text-[13px] font-extrabold text-slate-600">{tr("مهاراتك", "Skills")}</p>
        <div className="flex flex-wrap gap-1.5">
          {[...new Set([...SKILL_OPTIONS, ...skills])].map((skill) => (
            <button key={skill} type="button" aria-pressed={skills.includes(skill)}
              onClick={() => toggle(skills, setSkills, skill)} className={chip(skills.includes(skill))}>
              {skill}
            </button>
          ))}
        </div>
        <div className="mt-1 flex gap-1.5">
          <input className={smallInput} value={customSkill}
            onChange={(e) => setCustomSkill(e.target.value)}
            placeholder={tr("مهارة تانية…", "Another skill…")} aria-label={tr("مهارة تانية", "Another skill")} />
          <button type="button" className="min-h-11 shrink-0 rounded-xl bg-violet-700 px-3 text-sm font-extrabold text-white disabled:opacity-50"
            disabled={!customSkill.trim()}
            onClick={() => { toggle(skills, setSkills, customSkill.trim()); setCustomSkill(""); }}>
            {tr("ضيف", "Add")}
          </button>
        </div>
      </div>

      {note && <p role={noteIsError ? "alert" : "status"} className={`rounded-xl px-3 py-2 text-[13px] font-bold leading-5 ${noteIsError ? "bg-red-50 text-red-900" : "bg-violet-50 text-violet-900"}`}>{note}</p>}
      <button type="button" onClick={() => void save()} disabled={saving}
        className="min-h-11 rounded-full bg-violet-700 px-4 text-sm font-extrabold text-white disabled:opacity-60">
        {saving ? tr("جاري الحفظ...", "Saving...") : tr("حفظ البيانات", "Save details")}
      </button>
    </div>
  );
}
