"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  ConfirmDeleteModal,
  MessageBanner,
  dangerButtonClass,
} from "@/components/workspace-ui";
import { useLanguage } from "@/lib/i18n";
import { supabase, withTimeout } from "@/lib/supabase";

/**
 * Export-my-data + account-deletion request (audit 2026-12-20).
 *
 * Export reads only the signed-in student's own rows (RLS owner-only
 * tables, always filtered by their id) and downloads them as JSON.
 * Full account deletion cannot be done safely from the browser — it
 * needs the auth admin API / a reviewed backend step — so this sends
 * a deletion *request* to the platform contact instead of pretending
 * to delete, and says so plainly.
 */

// Same public contact the drawer/footer already show visitors.
const CONTACT_EMAIL = "mohamedawadallah563@gmail.com";

const OWNED_TABLES = [
  "courses",
  "course_tasks",
  "notes",
  "yearly_goals",
  "study_reminder_preferences",
  "saved_ministry_apps",
  "saved_university_apps",
  "stage_change_requests",
  "saved_opportunities",
  "reminders",
] as const;

export function PrivacyDataControls({
  userId,
  email,
}: {
  userId: string;
  email: string | null;
}) {
  const { tr } = useLanguage();
  const [exporting, setExporting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [message, setMessage] = useState("");
  const [messageTone, setMessageTone] = useState<"info" | "error" | "success">(
    "info",
  );

  async function exportMyData() {
    const client = supabase;
    if (!client || exporting) return;
    setExporting(true);
    setMessage("");
    try {
      const tables: Record<string, unknown> = {};
      const unavailable: string[] = [];

      const profileResult = await withTimeout(
        client.from("profiles").select("*").eq("id", userId).maybeSingle(),
      ).catch(() => ({ data: null, error: new Error("timeout") }));
      if (profileResult.error) unavailable.push("profiles");
      else tables.profiles = profileResult.data;

      await Promise.all(
        OWNED_TABLES.map(async (table) => {
          const result = await withTimeout(
            client.from(table).select("*").eq("user_id", userId),
          ).catch(() => ({ data: null, error: new Error("timeout") }));
          if (result.error) unavailable.push(table);
          else tables[table] = result.data ?? [];
        }),
      );

      const payload = {
        exported_at: new Date().toISOString(),
        account_email: email,
        tables,
        ...(unavailable.length > 0
          ? { unavailable_tables: unavailable.sort() }
          : {}),
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `summ-my-data-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);

      setMessageTone(unavailable.length > 0 ? "info" : "success");
      setMessage(
        unavailable.length > 0
          ? tr(
              `نزّلنا بياناتك، لكن جداول (${unavailable.sort().join("، ")}) ما اتقرتش دلوقتي واتسجلت في الملف كغير متاحة.`,
              `Your data was downloaded, but these tables could not be read now and are marked unavailable in the file: ${unavailable.sort().join(", ")}.`,
            )
          : tr(
              "نزّلنا نسخة من بياناتك في ملف JSON. احتفظ بيه في مكان آمن، لأنه فيه بياناتك الشخصية.",
              "A copy of your data was downloaded as a JSON file. Keep it somewhere safe; it contains your personal data.",
            ),
      );
    } catch {
      setMessageTone("error");
      setMessage(
        tr(
          "تعذر تصدير بياناتك دلوقتي. حدّث الصفحة وحاول تاني.",
          "We could not export your data right now. Refresh and try again.",
        ),
      );
    } finally {
      setExporting(false);
    }
  }

  function requestDeletion() {
    setConfirmDelete(false);
    const subject = encodeURIComponent(
      tr("طلب حذف حساب SUMM", "SUMM account deletion request"),
    );
    const body = encodeURIComponent(
      tr(
        `أطلب حذف حسابي وبياناتي من SUMM نهائيًا.\nالبريد المسجل: ${email ?? ""}\nأفهم إن الحذف نهائي ومش هيقدر يترجع.`,
        `I request permanent deletion of my SUMM account and data.\nRegistered email: ${email ?? ""}\nI understand deletion is permanent and cannot be undone.`,
      ),
    );
    window.location.href = `mailto:${CONTACT_EMAIL}?subject=${subject}&body=${body}`;
    setMessageTone("info");
    setMessage(
      tr(
        "فتحنا رسالة بريد جاهزة بطلب الحذف — ابعتها من نفس البريد المسجل، والحذف هيتم بعد مراجعة الطلب والتأكد إنه من صاحب الحساب. حسابك لسه موجود لحد ما يوصلك تأكيد الحذف.",
        "We opened a ready-made deletion-request email — send it from your registered email address. Deletion happens after the request is reviewed and confirmed as yours; your account still exists until you receive deletion confirmation.",
      ),
    );
  }

  return (
    <div className="grid min-w-0 gap-3">
      <p className="text-[14px] leading-6 text-slate-600">
        {tr(
          "تقدر تنزّل نسخة كاملة من بياناتك، أو تطلب حذف حسابك وبياناتك نهائيًا. الحذف بيتم بعد مراجعة الطلب، ومش بيترجع بعده — نزّل نسختك الأول لو محتاجها.",
          "You can download a full copy of your data, or request permanent deletion of your account and data. Deletion happens after review and cannot be undone — download your copy first if you need it.",
        )}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          disabled={exporting}
          onClick={() => void exportMyData()}
          className="min-h-11 px-4 py-1.5 text-sm"
        >
          {exporting
            ? tr("جاري تجهيز الملف...", "Preparing the file...")
            : tr("تنزيل بياناتي (JSON)", "Download my data (JSON)")}
        </Button>
        <button
          type="button"
          onClick={() => setConfirmDelete(true)}
          className={dangerButtonClass}
        >
          {tr("طلب حذف الحساب", "Request account deletion")}
        </button>
      </div>
      <MessageBanner message={message} tone={messageTone} />
      <ConfirmDeleteModal
        open={confirmDelete}
        title={tr("طلب حذف الحساب نهائيًا؟", "Request permanent account deletion?")}
        description={tr(
          "هنفتح رسالة بريد جاهزة لإدارة SUMM بطلب حذف حسابك وبياناتك. الحذف مش فوري: بيتم بعد مراجعة الطلب والتأكد إنه من صاحب الحساب، وبعده مش هنقدر نرجّع أي بيانات.",
          "We will open a ready-made email to SUMM admin requesting deletion of your account and data. Deletion is not instant: it happens after review and confirmation that the request is yours, and afterwards no data can be recovered.",
        )}
        cancelLabel={tr("إلغاء", "Cancel")}
        confirmLabel={tr("فتح رسالة الطلب", "Open request email")}
        onCancel={() => setConfirmDelete(false)}
        onConfirm={requestDeletion}
      />
    </div>
  );
}
