"use client";

import {
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type ReactNode,
} from "react";
import { PastelIcon, type PastelIconName, type PastelTone } from "@/components/pastel-icon";
import { AVATAR_BG, AVATAR_COLORS, PersonalDetails } from "@/components/personal-details";
import { ProfileSegmentSummary } from "@/components/profile-segment-summary";
import {
  StateCard,
  inputClass,
  labelClass,
  useWorkspaceProfile,
} from "@/components/workspace-ui";
import { useLanguage } from "@/lib/i18n";
import {
  localEgyptianWhatsappNumber,
  normalizeEgyptianWhatsappNumber,
  parseProfileGoals,
  profileAvatarColor,
  profileAvatarUrl,
  profileCompleteness,
  serializeProfileGoals,
  type Profile,
} from "@/lib/profile";
import { supabase } from "@/lib/supabase";
import { goalOptions, gradeOptions, optionLabel, stageOptions } from "@/lib/taxonomy";

const chip = (active: boolean) =>
  `inline-flex min-h-9 items-center rounded-full border px-2.5 py-1 text-[13px] font-bold transition ${
    active
      ? "border-violet-700 bg-violet-700 text-white"
      : "border-slate-200 bg-white text-slate-700 hover:border-violet-300"
  }`;

/** One data item: 44px summary row with ▾, tap to expand its editor. */
function ProfileRow({
  title,
  summary,
  icon,
  tone,
  open,
  onToggle,
  children,
}: {
  title: string;
  summary: string;
  icon: PastelIconName;
  tone: PastelTone;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const panelId = useId();
  return (
    <section className="min-w-0 rounded-2xl border border-slate-200 bg-white shadow-sm">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={onToggle}
        className="summ-row w-full min-w-0 text-start"
      >
        <PastelIcon name={icon} tone={tone} />
        <span className="min-w-0 flex-1">
          <span className="summ-row-title block truncate">{title}</span>
          <span className="summ-row-sub block truncate text-slate-500">{summary}</span>
        </span>
        <span
          aria-hidden="true"
          className={`shrink-0 text-lg leading-none text-violet-700 transition-transform ${open ? "rotate-180" : ""}`}
        >
          ▾
        </span>
      </button>
      {open && (
        <div id={panelId} className="grid min-w-0 gap-2.5 px-2.5 pb-3 pt-1">
          {children}
        </div>
      )}
    </section>
  );
}

/** Center-crop + resize to a 512px JPEG so uploads/data URLs stay small. */
async function compressAvatar(file: File): Promise<{ blob: Blob; dataUrl: string }> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("bad image"));
      img.src = objectUrl;
    });
    const size = 512;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("no canvas");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, size, size);
    const side = Math.min(image.naturalWidth, image.naturalHeight);
    context.drawImage(
      image,
      (image.naturalWidth - side) / 2,
      (image.naturalHeight - side) / 2,
      side,
      side,
      0,
      0,
      size,
      size,
    );
    const dataUrl = canvas.toDataURL("image/jpeg", 0.82);
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (value) => (value ? resolve(value) : reject(new Error("no blob"))),
        "image/jpeg",
        0.82,
      ),
    );
    return { blob, dataUrl };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function normalizeLink(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    if (!url.hostname.includes(".")) return null;
    return url.toString();
  } catch {
    return null;
  }
}

export default function ProfilePage() {
  const { profile, setProfile, loadingProfile, profileError } = useWorkspaceProfile();
  const { tr } = useLanguage();

  if (loadingProfile) {
    return (
      <StateCard
        title={tr("جاري تحميل ملفك...", "Loading your profile...")}
        description={tr("بنجهز بياناتك.", "Getting your details ready.")}
      />
    );
  }
  if (profileError || !profile) {
    return (
      <StateCard
        title={tr("تعذر فتح الملف الشخصي", "Could not open your profile")}
        description={profileError || tr("حدّث الصفحة وحاول تاني.", "Refresh and try again.")}
      />
    );
  }
  return (
    <ProfileForm
      key={profile.id}
      profile={profile}
      onPatch={(patch) =>
        setProfile((previous) => (previous ? { ...previous, ...patch } : previous))
      }
      onReplace={setProfile}
    />
  );
}

function ProfileForm({
  profile,
  onPatch,
  onReplace,
}: {
  profile: Profile;
  onPatch: (patch: Partial<Profile>) => void;
  onReplace: (profile: Profile) => void;
}) {
  const { tr } = useLanguage();
  const [openId, setOpenId] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const fileRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);

  const [firstName, setFirstName] = useState(profile.first_name ?? "");
  const [lastName, setLastName] = useState(profile.last_name ?? "");
  const [bio, setBio] = useState(profile.bio ?? "");
  const [phone, setPhone] = useState(localEgyptianWhatsappNumber(profile.whatsapp_number));
  const [whatsappOptIn, setWhatsappOptIn] = useState(profile.whatsapp_opt_in);
  const [birthYear, setBirthYear] = useState(profile.birth_year ? String(profile.birth_year) : "");
  const [goals, setGoals] = useState<string[]>(parseProfileGoals(profile.goal));
  const [links, setLinks] = useState<string[]>([
    profile.links?.[0] ?? "",
    profile.links?.[1] ?? "",
    profile.links?.[2] ?? "",
  ]);

  const photoUrl = preview ?? profileAvatarUrl(profile);
  const avatarColor = profileAvatarColor(profile) ?? "violet";
  const initials = `${profile.first_name?.[0] ?? ""}${profile.last_name?.[0] ?? ""}` || "S";
  const completeness = profileCompleteness(profile);
  const empty = tr("مش مكتوب — اضغط للإضافة", "Not added yet — tap to add");
  const sqlNote = tr(
    "الحقل ده محتاج تشغيل ملف SQL من الإدارة الأول، فلسه ما اتحفظش.",
    "This field needs the admin SQL file first, so it was not saved yet.",
  );

  const setNote = (section: string, message: string) =>
    setNotes((previous) => ({ ...previous, [section]: message }));

  async function update(
    section: string,
    fields: Record<string, unknown>,
    patch: Partial<Profile>,
    options?: { needsSql?: boolean; success?: string },
  ): Promise<boolean> {
    if (!supabase) return false;
    const { error } = await supabase.from("profiles").update(fields).eq("id", profile.id);
    if (error) {
      setNote(
        section,
        options?.needsSql
          ? sqlNote
          : tr("تعذر الحفظ، حاول تاني.", "Could not save, try again."),
      );
      return false;
    }
    onPatch(patch);
    setNote(section, options?.success ?? tr("تم الحفظ.", "Saved."));
    return true;
  }

  async function saveSection(
    section: string,
    run: () => Promise<boolean>,
  ) {
    if (busy) return;
    setBusy(section);
    setNote(section, "");
    try {
      await run();
    } finally {
      setBusy(null);
    }
  }

  async function handlePhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !supabase || busy) return;
    if (!file.type.startsWith("image/")) {
      setNote("photo", tr("اختار ملف صورة.", "Choose an image file."));
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setNote("photo", tr("الصورة أكبر من 8MB، اختار صورة أصغر.", "Image is over 8MB, pick a smaller one."));
      return;
    }
    setBusy("photo");
    setNote("photo", "");
    try {
      const { blob, dataUrl } = await compressAvatar(file);
      setPreview(dataUrl);
      // Preferred: Supabase Storage bucket `avatars` (public read, owner
      // write). If the bucket/policies are not set up yet, fall back to
      // the compressed data URL so the photo still saves.
      let value = dataUrl;
      let viaStorage = false;
      const path = `${profile.id}/avatar.jpg`;
      const upload = await supabase.storage
        .from("avatars")
        .upload(path, blob, { upsert: true, contentType: "image/jpeg", cacheControl: "3600" });
      if (!upload.error) {
        const { data } = supabase.storage.from("avatars").getPublicUrl(path);
        value = `${data.publicUrl}?v=${Date.now()}`;
        viaStorage = true;
      }
      const saved = await update(
        "photo",
        { avatar_url: value },
        { avatar_url: value },
        {
          success: viaStorage
            ? tr("تم حفظ صورتك.", "Your photo was saved.")
            : tr("تم حفظ صورتك مضغوطة داخل ملفك.", "Your photo was saved compressed in your profile."),
        },
      );
      if (!saved) {
        // avatar_url column not migrated yet: avatar_style (text) holds
        // the photo URL/data URL until then; profileAvatarUrl reads both.
        const fallback = await supabase
          .from("profiles")
          .update({ avatar_style: value })
          .eq("id", profile.id);
        if (!fallback.error) {
          onPatch({ avatar_url: value, avatar_style: value });
          setNote("photo", tr("تم حفظ صورتك.", "Your photo was saved."));
        } else {
          setNote("photo", sqlNote);
        }
      }
    } catch {
      setNote("photo", tr("تعذر قراءة الصورة، جرّب صورة تانية.", "Could not read that image, try another."));
    } finally {
      setPreview(null);
      setBusy(null);
    }
  }

  async function removePhoto() {
    if (!supabase || busy) return;
    setBusy("photo");
    setNote("photo", "");
    await supabase.storage.from("avatars").remove([`${profile.id}/avatar.jpg`]);
    await supabase.from("profiles").update({ avatar_url: null }).eq("id", profile.id);
    const photoInStyle = Boolean(
      profile.avatar_style && profileAvatarUrl({ avatar_url: null, avatar_style: profile.avatar_style }),
    );
    if (photoInStyle) {
      await supabase
        .from("profiles")
        .update({ avatar_style: "violet" })
        .eq("id", profile.id);
    }
    onPatch({
      avatar_url: null,
      avatar_style: photoInStyle ? "violet" : profile.avatar_style,
    });
    setNote("photo", tr("اتشالت الصورة.", "Photo removed."));
    setBusy(null);
  }

  const row = (
    id: string,
    title: string,
    summary: string,
    icon: PastelIconName,
    tone: PastelTone,
    children: ReactNode,
  ) => (
    <ProfileRow
      key={id}
      title={title}
      summary={summary}
      icon={icon}
      tone={tone}
      open={openId === id}
      onToggle={() => setOpenId(openId === id ? null : id)}
    >
      {children}
      {notes[id] && (
        <p role="status" className="rounded-xl bg-violet-50 px-3 py-2 text-[13px] font-bold leading-5 text-violet-900">
          {notes[id]}
        </p>
      )}
    </ProfileRow>
  );

  const saveButton = (section: string, run: () => Promise<boolean>) => (
    <button
      type="button"
      disabled={busy !== null}
      onClick={() => void saveSection(section, run)}
      className="min-h-11 rounded-full bg-violet-700 px-4 text-sm font-extrabold text-white disabled:opacity-60"
    >
      {busy === section ? tr("جاري الحفظ...", "Saving...") : tr("حفظ", "Save")}
    </button>
  );

  const goalLabels = goals
    .map((goal) => optionLabel(goalOptions, goal))
    .filter(Boolean)
    .join("، ");
  const savedGoalLabels = parseProfileGoals(profile.goal)
    .map((goal) => optionLabel(goalOptions, goal))
    .filter(Boolean)
    .join("، ");
  const stageLabel = profile.stage ? optionLabel(stageOptions, profile.stage) : "";
  const gradeLabel =
    profile.stage && profile.grade
      ? optionLabel(gradeOptions[profile.stage], profile.grade)
      : "";
  const studySummary =
    [profile.institution_name, profile.governorate, profile.city]
      .filter(Boolean)
      .join(" • ") || empty;

  return (
    <section className="mx-auto max-w-3xl py-4 sm:py-6">
      <h1 className="text-[22px] font-extrabold leading-7 sm:text-2xl">
        {tr("الملف الشخصي", "My profile")}
      </h1>
      <p className="mt-1 text-[15px] leading-6 text-slate-600">
        {tr(
          "بياناتك في مكان واحد — اضغط على أي سطر عشان تعدّله.",
          "Your details in one place — tap any row to edit it.",
        )}
      </p>

      <div className="mt-3 flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
        {photoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- user photo / data URL
          <img src={photoUrl} alt="" className="h-16 w-16 shrink-0 rounded-full object-cover" />
        ) : (
          <span
            aria-hidden="true"
            className={`flex h-16 w-16 shrink-0 items-center justify-center rounded-full text-xl font-black text-white ${AVATAR_BG[avatarColor] ?? AVATAR_BG.violet}`}
          >
            {initials}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-[17px] font-extrabold leading-6">
            {profile.first_name} {profile.last_name}
          </p>
          <p className="truncate text-[13px] font-bold text-slate-500">
            {[profile.institution_name, stageLabel, gradeLabel].filter(Boolean).join(" • ") ||
              profile.email}
          </p>
          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100" aria-label={`${completeness}%`}>
            <div className="h-full bg-teal-500 transition-all" style={{ width: `${completeness}%` }} />
          </div>
          <p className="mt-0.5 text-[12px] font-bold text-slate-500">
            {tr(`اكتمال الملف ${completeness}%`, `Profile ${completeness}% complete`)}
          </p>
        </div>
      </div>

      <div className="mt-2 grid min-w-0 gap-2">
        {row(
          "photo",
          tr("الصورة الشخصية", "Profile photo"),
          profileAvatarUrl(profile) ? tr("في صورة محفوظة", "Photo saved") : empty,
          "user",
          "violet",
          <>
            <div className="flex items-center gap-3">
              {photoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- user photo / data URL
                <img src={photoUrl} alt="" className="h-14 w-14 shrink-0 rounded-full object-cover" />
              ) : (
                <span
                  aria-hidden="true"
                  className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-full text-lg font-black text-white ${AVATAR_BG[avatarColor] ?? AVATAR_BG.violet}`}
                >
                  {initials}
                </span>
              )}
              <div className="grid min-w-0 flex-1 gap-1.5">
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => fileRef.current?.click()}
                  className="min-h-11 rounded-full bg-violet-700 px-4 text-sm font-extrabold text-white disabled:opacity-60"
                >
                  {busy === "photo"
                    ? tr("جاري رفع الصورة...", "Uploading photo...")
                    : profileAvatarUrl(profile)
                      ? tr("غيّر الصورة", "Change photo")
                      : tr("ارفع صورة", "Upload a photo")}
                </button>
                {profileAvatarUrl(profile) && (
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => void removePhoto()}
                    className="min-h-11 rounded-full border border-red-300 px-4 text-sm font-extrabold text-red-700 disabled:opacity-60"
                  >
                    {tr("شيل الصورة", "Remove photo")}
                  </button>
                )}
              </div>
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              aria-label={tr("اختار صورة شخصية", "Choose a profile photo")}
              onChange={(event) => void handlePhoto(event)}
            />
            {!profileAvatarUrl(profile) && (
              <div className="grid gap-1">
                <p className="text-[13px] font-extrabold text-slate-600">
                  {tr("أو اختار لون الحروف الأولى", "Or pick an initials color")}
                </p>
                <div className="flex flex-wrap items-center gap-1" role="group" aria-label={tr("لون الأفاتار", "Avatar color")}>
                  {AVATAR_COLORS.map((color) => (
                    <button
                      key={color}
                      type="button"
                      aria-pressed={avatarColor === color}
                      aria-label={color}
                      disabled={busy !== null}
                      onClick={() =>
                        void saveSection("photo", () =>
                          update("photo", { avatar_style: color }, { avatar_style: color }, { needsSql: true }),
                        )
                      }
                      className="flex min-h-11 min-w-11 items-center justify-center"
                    >
                      <span className={`h-7 w-7 rounded-full ${AVATAR_BG[color]} ${avatarColor === color ? "ring-2 ring-violet-700 ring-offset-2" : ""}`} />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </>,
        )}

        {row(
          "name",
          tr("الاسم والبريد", "Name and email"),
          `${profile.first_name} ${profile.last_name}`.trim() || empty,
          "mail",
          "sky",
          <>
            <div className="grid grid-cols-2 gap-2">
              <label className={labelClass}>
                {tr("الاسم الأول", "First name")}
                <input className={inputClass} value={firstName} onChange={(e) => setFirstName(e.target.value)} />
              </label>
              <label className={labelClass}>
                {tr("اسم العيلة", "Last name")}
                <input className={inputClass} value={lastName} onChange={(e) => setLastName(e.target.value)} />
              </label>
            </div>
            <p className="min-w-0 break-all rounded-xl bg-slate-50 px-3 py-2 text-[13px] font-bold text-slate-600" dir="ltr">
              {profile.email}
            </p>
            {saveButton("name", async () => {
              if (!firstName.trim() || !lastName.trim()) {
                setNote("name", tr("اكتب الاسم الأول واسم العيلة.", "Enter first and last name."));
                return false;
              }
              return update(
                "name",
                { first_name: firstName.trim(), last_name: lastName.trim() },
                { first_name: firstName.trim(), last_name: lastName.trim() },
              );
            })}
          </>,
        )}

        {row(
          "bio",
          tr("نبذة عني", "About me"),
          profile.bio?.trim() || empty,
          "note",
          "teal",
          <>
            <label className={labelClass}>
              {tr("اكتب سطرين عن نفسك واهتماماتك", "A couple of lines about you and your interests")}
              <textarea
                className={`${inputClass} min-h-20 resize-y`}
                value={bio}
                maxLength={280}
                rows={3}
                onChange={(e) => setBio(e.target.value)}
                placeholder={tr("مثال: طالب هندسة بحب الروبوتات وبدوّر على تدريب صيفي.", "e.g. Engineering student into robotics, looking for a summer internship.")}
              />
            </label>
            <p className="text-end text-[12px] font-bold text-slate-400">{bio.length}/280</p>
            {saveButton("bio", () =>
              update("bio", { bio: bio.trim() || null }, { bio: bio.trim() || null }, { needsSql: true }),
            )}
          </>,
        )}

        {row(
          "phone",
          tr("رقم الهاتف / WhatsApp", "Phone / WhatsApp"),
          profile.whatsapp_number || empty,
          "phone",
          "emerald",
          <>
            <label className={labelClass}>
              {tr("رقم موبايل مصري", "Egyptian mobile number")}
              <span className="flex min-w-0 items-center gap-1.5" dir="ltr">
                <span className="flex min-h-11 shrink-0 items-center rounded-xl border border-slate-300 bg-slate-50 px-2.5 font-extrabold text-slate-600">
                  +20
                </span>
                <input
                  className={inputClass}
                  inputMode="tel"
                  autoComplete="tel-national"
                  placeholder="10xxxxxxxx"
                  value={phone}
                  onChange={(e) => setPhone(localEgyptianWhatsappNumber(e.target.value).slice(0, 10))}
                />
              </span>
            </label>
            <label className="flex min-h-11 items-center gap-2 text-[14px] font-bold text-slate-700">
              <input
                type="checkbox"
                className="h-5 w-5 shrink-0 accent-violet-700"
                checked={whatsappOptIn}
                onChange={(e) => setWhatsappOptIn(e.target.checked)}
              />
              {tr("موافق أستقبل تنبيهات الفرص على WhatsApp", "Send me opportunity alerts on WhatsApp")}
            </label>
            {saveButton("phone", async () => {
              const normalized = phone ? normalizeEgyptianWhatsappNumber(phone) : null;
              if (phone && !normalized) {
                setNote("phone", tr("اكتب رقم مصري صحيح من غير كود الدولة، مثال: 10xxxxxxxx", "Enter a valid Egyptian number without the country code."));
                return false;
              }
              if (whatsappOptIn && !normalized) {
                setNote("phone", tr("اكتب الرقم الأول عشان تفعّل تنبيهات WhatsApp.", "Add your number first to enable WhatsApp alerts."));
                return false;
              }
              return update(
                "phone",
                { whatsapp_number: normalized, whatsapp_opt_in: Boolean(normalized && whatsappOptIn) },
                { whatsapp_number: normalized, whatsapp_opt_in: Boolean(normalized && whatsappOptIn) },
              );
            })}
          </>,
        )}

        {row(
          "birth",
          tr("سنة الميلاد", "Birth year"),
          profile.birth_year ? String(profile.birth_year) : empty,
          "calendar",
          "amber",
          <>
            <label className={labelClass}>
              {tr("سنة الميلاد", "Birth year")}
              <input
                className={inputClass}
                type="number"
                inputMode="numeric"
                min="1990"
                max={new Date().getFullYear()}
                placeholder="2007"
                value={birthYear}
                onChange={(e) => setBirthYear(e.target.value)}
              />
            </label>
            {saveButton("birth", async () => {
              const parsed = birthYear ? Number(birthYear) : null;
              const currentYear = new Date().getFullYear();
              if (parsed !== null && (!Number.isInteger(parsed) || parsed < 1990 || parsed > currentYear)) {
                setNote("birth", tr("اكتب سنة ميلاد صحيحة.", "Enter a valid birth year."));
                return false;
              }
              return update("birth", { birth_year: parsed }, { birth_year: parsed });
            })}
          </>,
        )}

        {row(
          "goals",
          tr("أهدافي", "My goals"),
          savedGoalLabels || empty,
          "target",
          "violet",
          <>
            <p className="text-[13px] font-extrabold text-slate-600">
              {tr("اختار لحد 3 أهداف", "Pick up to 3 goals")}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {goalOptions.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={goals.includes(option.value)}
                  onClick={() => {
                    if (goals.includes(option.value)) {
                      setGoals(goals.filter((goal) => goal !== option.value));
                    } else if (goals.length >= 3) {
                      setNote("goals", tr("أقصى حاجة 3 أهداف، شيل واحد الأول.", "Up to 3 goals — remove one first."));
                    } else {
                      setGoals([...goals, option.value]);
                    }
                  }}
                  className={chip(goals.includes(option.value))}
                >
                  {option.label}
                </button>
              ))}
            </div>
            {goalLabels && (
              <p className="text-[13px] font-bold text-slate-500">{goalLabels}</p>
            )}
            {saveButton("goals", async () => {
              if (goals.length === 0) {
                setNote("goals", tr("اختار هدفًا واحدًا على الأقل.", "Pick at least one goal."));
                return false;
              }
              return update(
                "goals",
                { goal: serializeProfileGoals(goals) },
                { goal: serializeProfileGoals(goals) },
              );
            })}
          </>,
        )}

        {row(
          "links",
          tr("روابطي", "My links"),
          profile.links?.filter(Boolean).join(" • ") || empty,
          "link",
          "sky",
          <>
            <p className="text-[13px] font-extrabold text-slate-600">
              {tr("LinkedIn أو GitHub أو موقعك — لحد 3 روابط", "LinkedIn, GitHub or your site — up to 3 links")}
            </p>
            {links.map((link, index) => (
              <input
                key={index}
                className={inputClass}
                dir="ltr"
                inputMode="url"
                placeholder={index === 0 ? "linkedin.com/in/..." : index === 1 ? "github.com/..." : "https://..."}
                aria-label={tr(`رابط ${index + 1}`, `Link ${index + 1}`)}
                value={link}
                onChange={(e) =>
                  setLinks(links.map((value, i) => (i === index ? e.target.value : value)))
                }
              />
            ))}
            {saveButton("links", async () => {
              const normalized: string[] = [];
              for (const link of links) {
                if (!link.trim()) continue;
                const value = normalizeLink(link);
                if (!value) {
                  setNote("links", tr("في رابط مش صحيح، راجعه وحاول تاني.", "One link looks invalid, check it and retry."));
                  return false;
                }
                normalized.push(value);
              }
              const saved = await update(
                "links",
                { links: normalized },
                { links: normalized },
                { needsSql: true },
              );
              if (saved) setLinks([normalized[0] ?? "", normalized[1] ?? "", normalized[2] ?? ""]);
              return saved;
            })}
          </>,
        )}

        {row(
          "study",
          tr("الدراسة والمكان والاهتمامات", "Study, place and interests"),
          studySummary,
          "building",
          "teal",
          <PersonalDetails profile={profile} onSaved={onReplace} showHeader={false} />,
        )}

        {row(
          "segment",
          tr("المرحلة والصف", "Stage and grade"),
          [stageLabel, gradeLabel].filter(Boolean).join(" • ") || empty,
          "book",
          "amber",
          <ProfileSegmentSummary profile={profile} compact />,
        )}
      </div>
    </section>
  );
}
