"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  dangerButtonClass,
  inputClass,
  labelClass,
  MessageBanner,
  secondaryButtonClass,
} from "@/components/workspace-ui";
import {
  cloneFooterSettings,
  defaultFooterSettings,
  normalizeFooterSettings,
  validateFooterSettings,
  type FooterSettings,
} from "@/lib/site-settings";
import { supabase } from "@/lib/supabase";
import { friendlyWorkspaceError } from "@/lib/student-workspace";

const socialPlatforms = [
  { value: "facebook", label: "Facebook" },
  { value: "instagram", label: "Instagram" },
  { value: "x", label: "X / Twitter" },
  { value: "youtube", label: "YouTube" },
  { value: "linkedin", label: "LinkedIn" },
  { value: "tiktok", label: "TikTok" },
  { value: "whatsapp", label: "WhatsApp" },
  { value: "telegram", label: "Telegram" },
  { value: "github", label: "GitHub" },
  { value: "website", label: "موقع آخر" },
];

const smallButtonClass =
  "inline-flex min-h-10 items-center justify-center rounded-full border border-slate-200 bg-white px-3 py-1.5 text-sm font-bold text-slate-700 transition hover:border-violet-300 hover:bg-violet-50 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-600";

function moveItem<T>(items: T[], index: number, direction: -1 | 1) {
  const target = index + direction;
  if (target < 0 || target >= items.length) return items;
  const next = [...items];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

function ReorderButtons({
  index,
  length,
  onMove,
  label,
}: {
  index: number;
  length: number;
  onMove: (direction: -1 | 1) => void;
  label: string;
}) {
  return (
    <span className="inline-flex gap-1">
      <button
        type="button"
        aria-label={`نقل ${label} لأعلى`}
        disabled={index === 0}
        onClick={() => onMove(-1)}
        className={smallButtonClass}
      >
        ↑
      </button>
      <button
        type="button"
        aria-label={`نقل ${label} لأسفل`}
        disabled={index === length - 1}
        onClick={() => onMove(1)}
        className={smallButtonClass}
      >
        ↓
      </button>
    </span>
  );
}

export function AdminFooterEditor({ adminId }: { adminId: string }) {
  const [settings, setSettings] = useState<FooterSettings>(() =>
    cloneFooterSettings(defaultFooterSettings),
  );
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [messageTone, setMessageTone] = useState<"info" | "error" | "success">(
    "info",
  );
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      if (!supabase) {
        setLoading(false);
        return;
      }
      const { data, error } = await supabase
        .from("site_settings")
        .select("value")
        .eq("key", "footer")
        .maybeSingle();
      if (!active) return;
      if (error) {
        setMessage(
          friendlyWorkspaceError(
            error,
            "تعذر تحميل إعدادات الفوتر؛ ظاهر لك الشكل الافتراضي مؤقتًا.",
          ),
        );
        setMessageTone("error");
      } else if (data) {
        setSettings(normalizeFooterSettings(data.value));
      }
      setLoading(false);
    }
    void load();
    return () => {
      active = false;
    };
  }, []);

  function update(patch: Partial<FooterSettings>) {
    setSettings((current) => ({ ...current, ...patch }));
    setConfirmReset(false);
  }

  async function save() {
    if (!supabase || saving) return;
    const errors = validateFooterSettings(settings);
    if (errors.length > 0) {
      setMessage(errors.join(" "));
      setMessageTone("error");
      return;
    }
    setSaving(true);
    setMessage("");
    const { error } = await supabase.from("site_settings").upsert(
      {
        key: "footer",
        value: settings,
        updated_by: adminId,
      },
      { onConflict: "key" },
    );
    setSaving(false);
    if (error) {
      setMessage(friendlyWorkspaceError(error, "تعذر حفظ إعدادات الفوتر."));
      setMessageTone("error");
      return;
    }
    setMessage("تم حفظ الفوتر. حدّث أي صفحة عشان تشوف الشكل الجديد.");
    setMessageTone("success");
  }

  return (
    <Card id="footer-editor" className="mt-6 scroll-mt-20 p-4 sm:p-5">
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-xl font-extrabold sm:text-2xl">تعديل الفوتر</h2>
          <p className="mt-1 max-w-2xl text-[15px] leading-6 text-slate-600">
            عدّل الاسم والوصف وبيانات التواصل والسوشيال وأعمدة الروابط بالعربي
            والإنجليزي. استخدم {"{year}"} في حقوق النشر عشان السنة تتحدث تلقائيًا.
          </p>
        </div>
        <span className="rounded-full bg-violet-50 px-3 py-1 text-sm font-bold text-violet-900">
          قراءة عامة • تعديل أدمن فقط
        </span>
      </div>

      <MessageBanner message={message} tone={messageTone} />

      {loading ? (
        <p className="mt-4 rounded-2xl bg-slate-50 p-4 font-bold text-slate-600">
          جاري تحميل إعدادات الفوتر...
        </p>
      ) : (
        <div className="mt-4 grid min-w-0 gap-3">
          <details open className="rounded-[18px] border border-slate-200 p-3.5 sm:p-4">
            <summary className="min-h-10 cursor-pointer font-extrabold">
              الاسم والوصف والتواصل
            </summary>
            <div className="mt-3 grid min-w-0 gap-3 sm:grid-cols-2">
              <label className={labelClass}>
                اسم المنصة بالعربي
                <input
                  className={inputClass}
                  value={settings.brandNameAr}
                  onChange={(event) => update({ brandNameAr: event.target.value })}
                />
              </label>
              <label className={labelClass}>
                Brand name in English
                <input
                  className={inputClass}
                  dir="ltr"
                  value={settings.brandNameEn}
                  onChange={(event) => update({ brandNameEn: event.target.value })}
                />
              </label>
              <label className={labelClass}>
                الوصف بالعربي
                <textarea
                  className={`${inputClass} min-h-24 resize-y`}
                  value={settings.descriptionAr}
                  onChange={(event) => update({ descriptionAr: event.target.value })}
                />
              </label>
              <label className={labelClass}>
                Description in English
                <textarea
                  className={`${inputClass} min-h-24 resize-y`}
                  dir="ltr"
                  value={settings.descriptionEn}
                  onChange={(event) => update({ descriptionEn: event.target.value })}
                />
              </label>
              <label className={labelClass}>
                البريد الإلكتروني
                <input
                  className={inputClass}
                  type="email"
                  dir="ltr"
                  placeholder="hello@example.com"
                  value={settings.email}
                  onChange={(event) => update({ email: event.target.value })}
                />
              </label>
              <label className={labelClass}>
                رابط واتساب (تواصل معنا)
                <input
                  className={inputClass}
                  type="url"
                  dir="ltr"
                  placeholder="https://wa.me/2010..."
                  value={settings.whatsapp}
                  onChange={(event) => update({ whatsapp: event.target.value })}
                />
              </label>
              <label className={labelClass}>
                رقم الهاتف
                <input
                  className={inputClass}
                  type="tel"
                  dir="ltr"
                  placeholder="+20 ..."
                  value={settings.phone}
                  onChange={(event) => update({ phone: event.target.value })}
                />
              </label>
            </div>

            <div className="mt-4 grid gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-extrabold">العناوين</h3>
                <button
                  type="button"
                  disabled={settings.addresses.length >= 6}
                  onClick={() =>
                    update({ addresses: [...settings.addresses, { ar: "", en: "" }] })
                  }
                  className={smallButtonClass}
                >
                  + إضافة عنوان
                </button>
              </div>
              {settings.addresses.length === 0 && (
                <p className="text-sm leading-6 text-slate-500">
                  مفيش عناوين ظاهرة حاليًا. ضيف عنوانك لما تكون جاهز.
                </p>
              )}
              {settings.addresses.map((address, index) => (
                <div
                  key={index}
                  className="grid min-w-0 gap-2 rounded-2xl bg-slate-50 p-3 sm:grid-cols-[1fr_1fr_auto]"
                >
                  <label className={labelClass}>
                    العنوان بالعربي
                    <input
                      className={inputClass}
                      value={address.ar}
                      onChange={(event) =>
                        update({
                          addresses: settings.addresses.map((item, itemIndex) =>
                            itemIndex === index
                              ? { ...item, ar: event.target.value }
                              : item,
                          ),
                        })
                      }
                    />
                  </label>
                  <label className={labelClass}>
                    Address in English
                    <input
                      className={inputClass}
                      dir="ltr"
                      value={address.en}
                      onChange={(event) =>
                        update({
                          addresses: settings.addresses.map((item, itemIndex) =>
                            itemIndex === index
                              ? { ...item, en: event.target.value }
                              : item,
                          ),
                        })
                      }
                    />
                  </label>
                  <div className="flex items-end gap-1">
                    <ReorderButtons
                      index={index}
                      length={settings.addresses.length}
                      label="العنوان"
                      onMove={(direction) =>
                        update({
                          addresses: moveItem(settings.addresses, index, direction),
                        })
                      }
                    />
                    <button
                      type="button"
                      onClick={() =>
                        update({
                          addresses: settings.addresses.filter(
                            (_, itemIndex) => itemIndex !== index,
                          ),
                        })
                      }
                      className={dangerButtonClass}
                    >
                      حذف
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </details>

          <details className="rounded-[18px] border border-slate-200 p-3.5 sm:p-4">
            <summary className="min-h-10 cursor-pointer font-extrabold">
              SUMM Plus وعنا / ماذا نقدم
            </summary>
            <div className="mt-3 grid min-w-0 gap-3 sm:grid-cols-2">
              {(
                [
                  ["plusTitleAr", "plusTitleEn", "plusTextAr", "plusTextEn", "SUMM Plus"],
                  ["aboutTitleAr", "aboutTitleEn", "aboutTextAr", "aboutTextEn", "عنا / ماذا نقدم"],
                ] as const
              ).map(([titleAr, titleEn, textAr, textEn, heading]) => (
                <div key={heading} className="grid min-w-0 gap-2 rounded-2xl bg-slate-50 p-3">
                  <h3 className="font-extrabold">{heading}</h3>
                  <label className={labelClass}>
                    العنوان بالعربي
                    <input className={inputClass} value={settings[titleAr]} onChange={(e) => update({ [titleAr]: e.target.value })} />
                  </label>
                  <label className={labelClass}>
                    Title in English
                    <input className={inputClass} dir="ltr" value={settings[titleEn]} onChange={(e) => update({ [titleEn]: e.target.value })} />
                  </label>
                  <label className={labelClass}>
                    النص بالعربي
                    <textarea className={`${inputClass} min-h-24 resize-y`} value={settings[textAr]} onChange={(e) => update({ [textAr]: e.target.value })} />
                  </label>
                  <label className={labelClass}>
                    Text in English
                    <textarea className={`${inputClass} min-h-24 resize-y`} dir="ltr" value={settings[textEn]} onChange={(e) => update({ [textEn]: e.target.value })} />
                  </label>
                </div>
              ))}
            </div>
          </details>

          <details className="rounded-[18px] border border-slate-200 p-3.5 sm:p-4">
            <summary className="min-h-10 cursor-pointer font-extrabold">
              روابط السوشيال ({settings.socialLinks.length})
            </summary>
            <div className="mt-3 grid gap-3">
              {settings.socialLinks.map((link, index) => (
                <div
                  key={index}
                  className="grid min-w-0 gap-2 rounded-2xl bg-slate-50 p-3 sm:grid-cols-2"
                >
                  <label className={labelClass}>
                    المنصة
                    <select
                      className={inputClass}
                      value={link.platform}
                      onChange={(event) =>
                        update({
                          socialLinks: settings.socialLinks.map((item, itemIndex) =>
                            itemIndex === index
                              ? { ...item, platform: event.target.value }
                              : item,
                          ),
                        })
                      }
                    >
                      {socialPlatforms.map((platform) => (
                        <option key={platform.value} value={platform.value}>
                          {platform.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className={labelClass}>
                    الرابط
                    <input
                      className={inputClass}
                      type="url"
                      dir="ltr"
                      placeholder="https://... (فاضي = مخفي)"
                      value={link.url}
                      onChange={(event) =>
                        update({
                          socialLinks: settings.socialLinks.map((item, itemIndex) =>
                            itemIndex === index
                              ? { ...item, url: event.target.value }
                              : item,
                          ),
                        })
                      }
                    />
                  </label>
                  <label className={labelClass}>
                    الاسم الظاهر بالعربي
                    <input
                      className={inputClass}
                      value={link.labelAr}
                      onChange={(event) =>
                        update({
                          socialLinks: settings.socialLinks.map((item, itemIndex) =>
                            itemIndex === index
                              ? { ...item, labelAr: event.target.value }
                              : item,
                          ),
                        })
                      }
                    />
                  </label>
                  <label className={labelClass}>
                    Label in English
                    <input
                      className={inputClass}
                      dir="ltr"
                      value={link.labelEn}
                      onChange={(event) =>
                        update({
                          socialLinks: settings.socialLinks.map((item, itemIndex) =>
                            itemIndex === index
                              ? { ...item, labelEn: event.target.value }
                              : item,
                          ),
                        })
                      }
                    />
                  </label>
                  <div className="flex flex-wrap gap-1 sm:col-span-2">
                    <ReorderButtons
                      index={index}
                      length={settings.socialLinks.length}
                      label="رابط السوشيال"
                      onMove={(direction) =>
                        update({
                          socialLinks: moveItem(settings.socialLinks, index, direction),
                        })
                      }
                    />
                    <button
                      type="button"
                      onClick={() =>
                        update({
                          socialLinks: settings.socialLinks.filter(
                            (_, itemIndex) => itemIndex !== index,
                          ),
                        })
                      }
                      className={dangerButtonClass}
                    >
                      حذف الرابط
                    </button>
                  </div>
                </div>
              ))}
              <button
                type="button"
                disabled={settings.socialLinks.length >= 12}
                onClick={() =>
                  update({
                    socialLinks: [
                      ...settings.socialLinks,
                      { platform: "facebook", labelAr: "", labelEn: "", url: "" },
                    ],
                  })
                }
                className={secondaryButtonClass}
              >
                + إضافة رابط سوشيال
              </button>
            </div>
          </details>

          <details className="rounded-[18px] border border-slate-200 p-3.5 sm:p-4">
            <summary className="min-h-10 cursor-pointer font-extrabold">
              أعمدة الروابط ({settings.columns.length})
            </summary>
            <div className="mt-3 grid gap-3">
              {settings.columns.map((column, columnIndex) => (
                <div
                  key={columnIndex}
                  className="min-w-0 rounded-2xl bg-slate-50 p-3"
                >
                  <div className="grid min-w-0 gap-2 sm:grid-cols-[1fr_1fr_auto]">
                    <label className={labelClass}>
                      عنوان العمود بالعربي
                      <input
                        className={inputClass}
                        value={column.titleAr}
                        onChange={(event) =>
                          update({
                            columns: settings.columns.map((item, itemIndex) =>
                              itemIndex === columnIndex
                                ? { ...item, titleAr: event.target.value }
                                : item,
                            ),
                          })
                        }
                      />
                    </label>
                    <label className={labelClass}>
                      Column title in English
                      <input
                        className={inputClass}
                        dir="ltr"
                        value={column.titleEn}
                        onChange={(event) =>
                          update({
                            columns: settings.columns.map((item, itemIndex) =>
                              itemIndex === columnIndex
                                ? { ...item, titleEn: event.target.value }
                                : item,
                            ),
                          })
                        }
                      />
                    </label>
                    <div className="flex items-end gap-1">
                      <ReorderButtons
                        index={columnIndex}
                        length={settings.columns.length}
                        label="عمود الروابط"
                        onMove={(direction) =>
                          update({
                            columns: moveItem(settings.columns, columnIndex, direction),
                          })
                        }
                      />
                      <button
                        type="button"
                        onClick={() =>
                          update({
                            columns: settings.columns.filter(
                              (_, itemIndex) => itemIndex !== columnIndex,
                            ),
                          })
                        }
                        className={dangerButtonClass}
                      >
                        حذف العمود
                      </button>
                    </div>
                  </div>

                  <div className="mt-3 grid gap-2">
                    {column.links.map((link, linkIndex) => (
                      <div
                        key={linkIndex}
                        className="grid min-w-0 gap-2 rounded-xl border border-slate-200 bg-white p-2.5 sm:grid-cols-3"
                      >
                        <label className={labelClass}>
                          الاسم بالعربي
                          <input
                            className={inputClass}
                            value={link.labelAr}
                            onChange={(event) =>
                              update({
                                columns: settings.columns.map((item, itemIndex) =>
                                  itemIndex === columnIndex
                                    ? {
                                        ...item,
                                        links: item.links.map((nested, nestedIndex) =>
                                          nestedIndex === linkIndex
                                            ? { ...nested, labelAr: event.target.value }
                                            : nested,
                                        ),
                                      }
                                    : item,
                                ),
                              })
                            }
                          />
                        </label>
                        <label className={labelClass}>
                          Label in English
                          <input
                            className={inputClass}
                            dir="ltr"
                            value={link.labelEn}
                            onChange={(event) =>
                              update({
                                columns: settings.columns.map((item, itemIndex) =>
                                  itemIndex === columnIndex
                                    ? {
                                        ...item,
                                        links: item.links.map((nested, nestedIndex) =>
                                          nestedIndex === linkIndex
                                            ? { ...nested, labelEn: event.target.value }
                                            : nested,
                                        ),
                                      }
                                    : item,
                                ),
                              })
                            }
                          />
                        </label>
                        <label className={labelClass}>
                          الرابط أو المسار
                          <input
                            className={inputClass}
                            dir="ltr"
                            placeholder="/dashboard أو https://..."
                            value={link.href}
                            onChange={(event) =>
                              update({
                                columns: settings.columns.map((item, itemIndex) =>
                                  itemIndex === columnIndex
                                    ? {
                                        ...item,
                                        links: item.links.map((nested, nestedIndex) =>
                                          nestedIndex === linkIndex
                                            ? { ...nested, href: event.target.value }
                                            : nested,
                                        ),
                                      }
                                    : item,
                                ),
                              })
                            }
                          />
                        </label>
                        <div className="flex flex-wrap gap-1 sm:col-span-3">
                          <ReorderButtons
                            index={linkIndex}
                            length={column.links.length}
                            label="الرابط"
                            onMove={(direction) =>
                              update({
                                columns: settings.columns.map((item, itemIndex) =>
                                  itemIndex === columnIndex
                                    ? {
                                        ...item,
                                        links: moveItem(item.links, linkIndex, direction),
                                      }
                                    : item,
                                ),
                              })
                            }
                          />
                          <button
                            type="button"
                            onClick={() =>
                              update({
                                columns: settings.columns.map((item, itemIndex) =>
                                  itemIndex === columnIndex
                                    ? {
                                        ...item,
                                        links: item.links.filter(
                                          (_, nestedIndex) => nestedIndex !== linkIndex,
                                        ),
                                      }
                                    : item,
                                ),
                              })
                            }
                            className={dangerButtonClass}
                          >
                            حذف الرابط
                          </button>
                        </div>
                      </div>
                    ))}
                    <button
                      type="button"
                      disabled={column.links.length >= 12}
                      onClick={() =>
                        update({
                          columns: settings.columns.map((item, itemIndex) =>
                            itemIndex === columnIndex
                              ? {
                                  ...item,
                                  links: [
                                    ...item.links,
                                    { labelAr: "", labelEn: "", href: "" },
                                  ],
                                }
                              : item,
                          ),
                        })
                      }
                      className={smallButtonClass}
                    >
                      + إضافة رابط للعمود
                    </button>
                  </div>
                </div>
              ))}
              <button
                type="button"
                disabled={settings.columns.length >= 6}
                onClick={() =>
                  update({
                    columns: [
                      ...settings.columns,
                      { titleAr: "", titleEn: "", links: [] },
                    ],
                  })
                }
                className={secondaryButtonClass}
              >
                + إضافة عمود روابط
              </button>
            </div>
          </details>

          <details className="rounded-[18px] border border-slate-200 p-3.5 sm:p-4">
            <summary className="min-h-10 cursor-pointer font-extrabold">
              الخصوصية والشروط وحقوق النشر
            </summary>
            <div className="mt-3 grid min-w-0 gap-3 sm:grid-cols-2">
              {(
                [
                  ["privacy", "سياسة الخصوصية"],
                  ["terms", "شروط الخدمة"],
                ] as const
              ).map(([key, title]) => (
                <div key={key} className="grid min-w-0 gap-2 rounded-2xl bg-slate-50 p-3">
                  <h3 className="font-extrabold">{title}</h3>
                  <label className={labelClass}>
                    الاسم بالعربي
                    <input
                      className={inputClass}
                      value={settings[key].labelAr}
                      onChange={(event) =>
                        update({
                          [key]: { ...settings[key], labelAr: event.target.value },
                        })
                      }
                    />
                  </label>
                  <label className={labelClass}>
                    Label in English
                    <input
                      className={inputClass}
                      dir="ltr"
                      value={settings[key].labelEn}
                      onChange={(event) =>
                        update({
                          [key]: { ...settings[key], labelEn: event.target.value },
                        })
                      }
                    />
                  </label>
                  <label className={labelClass}>
                    الرابط أو المسار
                    <input
                      className={inputClass}
                      dir="ltr"
                      value={settings[key].href}
                      onChange={(event) =>
                        update({
                          [key]: { ...settings[key], href: event.target.value },
                        })
                      }
                    />
                  </label>
                </div>
              ))}
              <label className={labelClass}>
                حقوق النشر بالعربي
                <input
                  className={inputClass}
                  value={settings.copyrightAr}
                  onChange={(event) => update({ copyrightAr: event.target.value })}
                />
              </label>
              <label className={labelClass}>
                Copyright in English
                <input
                  className={inputClass}
                  dir="ltr"
                  value={settings.copyrightEn}
                  onChange={(event) => update({ copyrightEn: event.target.value })}
                />
              </label>
            </div>
          </details>

          <div className="flex min-w-0 flex-wrap gap-2">
            <Button type="button" disabled={saving} onClick={() => void save()}>
              {saving ? "جاري حفظ الفوتر..." : "حفظ الفوتر"}
            </Button>
            {confirmReset ? (
              <>
                <button
                  type="button"
                  className={dangerButtonClass}
                  onClick={() => {
                    setSettings(cloneFooterSettings(defaultFooterSettings));
                    setConfirmReset(false);
                    setMessage("رجعنا النموذج للشكل الافتراضي. اضغط حفظ لو عاوز تطبقه.");
                    setMessageTone("info");
                  }}
                >
                  تأكيد الرجوع للافتراضي
                </button>
                <button
                  type="button"
                  className={secondaryButtonClass}
                  onClick={() => setConfirmReset(false)}
                >
                  إلغاء
                </button>
              </>
            ) : (
              <button
                type="button"
                className={secondaryButtonClass}
                onClick={() => setConfirmReset(true)}
              >
                الرجوع للشكل الافتراضي
              </button>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}
