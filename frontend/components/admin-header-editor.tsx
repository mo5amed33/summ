"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { MessageBanner, secondaryButtonClass } from "@/components/workspace-ui";
import { useLanguage } from "@/lib/i18n";
import {
  cloneHeaderSettings,
  defaultHeaderSettings,
  MAX_HEADER_ITEMS,
  normalizeHeaderSettings,
  type HeaderSettings,
} from "@/lib/site-settings";
import {
  isNavigationItemId,
  navigationItemById,
  navigationItems,
} from "@/lib/navigation";
import { supabase } from "@/lib/supabase";
import { SummLogo } from "@/components/summ-logo";

const smallButtonClass =
  "inline-flex min-h-10 items-center justify-center rounded-full border border-slate-200 bg-white px-3 py-1.5 text-sm font-bold text-slate-700 transition hover:border-violet-300 hover:bg-violet-50 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-600";

function catalogItem(id: string) {
  return isNavigationItemId(id) ? navigationItemById.get(id) : undefined;
}

export function AdminHeaderEditor({ adminId }: { adminId: string }) {
  const { language, tr } = useLanguage();
  const [settings, setSettings] = useState<HeaderSettings>(() =>
    cloneHeaderSettings(defaultHeaderSettings),
  );
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [messageTone, setMessageTone] = useState<"info" | "error" | "success">("info");

  function showMessage(text: string, tone: "info" | "error" | "success") {
    setMessage(text);
    setMessageTone(tone);
  }

  function describeError(error: unknown, fallbackAr: string, fallbackEn: string) {
    const raw =
      error && typeof error === "object" && "message" in error
        ? String((error as { message?: unknown }).message ?? "")
        : "";
    const code =
      error && typeof error === "object" && "code" in error
        ? String((error as { code?: unknown }).code ?? "")
        : "";
    const normalized = `${raw} ${code}`.toLowerCase();
    if (
      normalized.includes("does not exist") ||
      normalized.includes("schema cache") ||
      normalized.includes("could not find the table") ||
      normalized.includes("42p01") ||
      normalized.includes("pgrst205")
    ) {
      return tr(
        "جدول site_settings لسه مش موجود: ملف SQL ‏(202612180001_student_workspace.sql) لم يُشغَّل بعد في Supabase. شغّله الأول وبعدين ارجع احفظ هنا؛ لحد وقتها الهيدر شغال بالإعداد الافتراضي.",
        "The site_settings table does not exist yet: the SQL file (202612180001_student_workspace.sql) has not been run in Supabase. Run it first, then save here; until then the header uses the bundled defaults.",
      );
    }
    return tr(fallbackAr, fallbackEn);
  }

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
        .eq("key", "header")
        .maybeSingle();
      if (!active) return;
      if (error) {
        showMessage(
          describeError(
            error,
            "تعذر تحميل إعدادات الهيدر؛ ظاهر لك الشكل الافتراضي مؤقتًا.",
            "Could not load the header settings; showing the defaults for now.",
          ),
          "error",
        );
      } else if (data) {
        setSettings(normalizeHeaderSettings(data.value));
      }
      setLoading(false);
    }
    void load();
    return () => {
      active = false;
    };
    // describeError/tr are stable enough for a one-time load; re-running on
    // language change would discard unsaved edits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function toggle(id: string) {
    if (settings.items.includes(id)) {
      setSettings({ items: settings.items.filter((item) => item !== id) });
      return;
    }
    if (settings.items.length >= MAX_HEADER_ITEMS) {
      showMessage(
        tr(
          `الحد الأقصى ${MAX_HEADER_ITEMS} عناصر في الهيدر. شيل عنصر الأول عشان تضيف غيره.`,
          `The header holds at most ${MAX_HEADER_ITEMS} items. Remove one before adding another.`,
        ),
        "error",
      );
      return;
    }
    setSettings({ items: [...settings.items, id] });
  }

  function move(index: number, direction: -1 | 1) {
    setSettings((current) => {
      const target = index + direction;
      if (target < 0 || target >= current.items.length) return current;
      const items = [...current.items];
      [items[index], items[target]] = [items[target], items[index]];
      return { items };
    });
  }

  async function save() {
    if (!supabase || saving) return;
    const value = normalizeHeaderSettings(settings);
    setSettings(value);
    setSaving(true);
    setMessage("");
    const { error } = await supabase.from("site_settings").upsert(
      { key: "header", value, updated_by: adminId },
      { onConflict: "key" },
    );
    setSaving(false);
    if (error) {
      showMessage(
        describeError(
          error,
          "تعذر حفظ إعدادات الهيدر. حاول تاني.",
          "Could not save the header settings. Please try again.",
        ),
        "error",
      );
      return;
    }
    showMessage(
      tr(
        "تم حفظ الهيدر. حدّث أي صفحة عشان تشوف الشريط العلوي الجديد.",
        "Header saved. Refresh any page to see the new top bar.",
      ),
      "success",
    );
  }

  const label = (id: string) => {
    const item = catalogItem(id);
    if (!item) return id;
    return language === "ar" ? item.labelAr : item.labelEn;
  };

  return (
    <Card id="header-editor" className="mt-6 scroll-mt-20 p-4 sm:p-5">
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-xl font-extrabold text-slate-900 sm:text-2xl">
            {tr("تعديل الهيدر", "Edit header")}
          </h2>
          <p className="mt-1 max-w-2xl text-[15px] leading-6 text-slate-600">
            {tr(
              `اختار عناصر الشريط العلوي (لحد ${MAX_HEADER_ITEMS} عناصر) ورتّبها، وبعدين احفظ. باقي الأقسام بتفضل موجودة في القائمة الجانبية.`,
              `Pick the top-bar items (up to ${MAX_HEADER_ITEMS}) and order them, then save. Everything else stays in the side drawer.`,
            )}
          </p>
        </div>
        <span className="rounded-full bg-violet-50 px-3 py-1 text-sm font-bold text-violet-900">
          {settings.items.length}/{MAX_HEADER_ITEMS}
        </span>
      </div>

      <MessageBanner message={message} tone={messageTone} />

      {loading ? (
        <p className="mt-4 rounded-2xl bg-slate-50 p-4 font-bold text-slate-600">
          {tr("جاري تحميل إعدادات الهيدر...", "Loading header settings...")}
        </p>
      ) : (
        <div className="mt-4 grid min-w-0 gap-4">
          <div
            className="grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5"
            role="group"
            aria-label={tr("عناصر الهيدر المتاحة", "Available header items")}
          >
            {navigationItems.filter((item) => !item.menuHidden).map((item) => {
              const position = settings.items.indexOf(item.id);
              const selected = position >= 0;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => toggle(item.id)}
                  className={`relative min-h-14 min-w-0 rounded-2xl border px-3 py-2.5 text-start transition ${
                    selected
                      ? "border-violet-700 bg-violet-700 text-white"
                      : "border-slate-200 bg-white text-slate-800 hover:border-violet-300 hover:bg-violet-50"
                  }`}
                >
                  {selected && (
                    <span className="absolute end-2 top-2 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-white px-1 text-xs font-black text-violet-800">
                      {position + 1}
                    </span>
                  )}
                  <span className="block break-words pe-6 text-[15px] font-extrabold leading-6">
                    {language === "ar" ? item.labelAr : item.labelEn}
                  </span>
                  <span
                    className={`block break-words text-xs leading-5 ${
                      selected ? "text-violet-100" : "text-slate-500"
                    }`}
                  >
                    {language === "ar" ? item.labelEn : item.labelAr}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="min-w-0 rounded-[18px] border border-slate-200 bg-white p-3.5 sm:p-4">
            <h3 className="font-extrabold text-slate-900">
              {tr("ترتيب العناصر المختارة", "Order of selected items")}
            </h3>
            {settings.items.length === 0 ? (
              <p className="mt-2 text-[15px] leading-6 text-slate-500">
                {tr(
                  "مفيش عناصر مختارة؛ الهيدر هيظهر من غير روابط تنقل.",
                  "No items selected; the header will show without navigation links.",
                )}
              </p>
            ) : (
              <ol className="mt-3 grid min-w-0 gap-2">
                {settings.items.map((id, index) => (
                  <li
                    key={id}
                    className="flex min-w-0 flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2"
                  >
                    <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-violet-700 px-1.5 text-sm font-black text-white">
                      {index + 1}
                    </span>
                    <span className="min-w-0 flex-1 break-words font-bold text-slate-800">
                      {label(id)}
                    </span>
                    <button
                      type="button"
                      aria-label={tr(`نقل ${label(id)} لأعلى`, `Move ${label(id)} up`)}
                      disabled={index === 0}
                      onClick={() => move(index, -1)}
                      className={smallButtonClass}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      aria-label={tr(`نقل ${label(id)} لأسفل`, `Move ${label(id)} down`)}
                      disabled={index === settings.items.length - 1}
                      onClick={() => move(index, 1)}
                      className={smallButtonClass}
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      aria-label={tr(`إزالة ${label(id)} من الهيدر`, `Remove ${label(id)} from the header`)}
                      onClick={() => toggle(id)}
                      className={smallButtonClass}
                    >
                      {tr("إزالة", "Remove")}
                    </button>
                  </li>
                ))}
              </ol>
            )}
          </div>

          <div className="min-w-0">
            <h3 className="font-extrabold text-slate-900">
              {tr("معاينة الشريط العلوي", "Top bar preview")}
            </h3>
            <div className="mt-2 flex min-h-14 min-w-0 items-center gap-2 overflow-x-auto rounded-2xl border border-slate-200 bg-white px-3 py-2 shadow-sm [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <SummLogo className="shrink-0 text-violet-800" markClassName="h-8 w-8" wordmarkClassName="text-lg font-black tracking-tight" />
              <span aria-hidden="true" className="grid shrink-0 gap-1 px-1">
                <span className="block h-0.5 w-5 rounded bg-slate-700" />
                <span className="block h-0.5 w-5 rounded bg-slate-700" />
                <span className="block h-0.5 w-5 rounded bg-slate-700" />
              </span>
              {settings.items.map((id) => (
                <span
                  key={id}
                  className="shrink-0 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-sm font-bold text-slate-700"
                >
                  {label(id)}
                </span>
              ))}
              {settings.items.length === 0 && (
                <span className="shrink-0 text-sm text-slate-500">
                  {tr("من غير روابط", "No links")}
                </span>
              )}
            </div>
          </div>

          <div className="flex min-w-0 flex-wrap gap-2">
            <Button type="button" disabled={saving} onClick={() => void save()}>
              {saving
                ? tr("جاري حفظ الهيدر...", "Saving header...")
                : tr("حفظ الهيدر", "Save header")}
            </Button>
            <button
              type="button"
              className={secondaryButtonClass}
              onClick={() => {
                setSettings(cloneHeaderSettings(defaultHeaderSettings));
                showMessage(
                  tr(
                    "رجعنا النموذج للشكل الافتراضي. اضغط حفظ لو عاوز تطبقه.",
                    "Reset to the defaults. Press save to apply.",
                  ),
                  "info",
                );
              }}
            >
              {tr("الرجوع للشكل الافتراضي", "Reset to defaults")}
            </button>
          </div>
        </div>
      )}
    </Card>
  );
}
