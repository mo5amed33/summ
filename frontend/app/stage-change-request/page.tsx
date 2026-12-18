"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { SegmentPicker } from "@/components/segment-picker";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  ensureProfile,
  getCurrentUser,
  profileSegment,
  type Profile,
} from "@/lib/profile";
import { supabase, withTimeout } from "@/lib/supabase";
import {
  emptySegment,
  isSegmentComplete,
  segmentLabels,
  type Segment,
} from "@/lib/taxonomy";

type StageChangeRequest = {
  id: string;
  requested_stage: Segment["stage"];
  requested_grade: string;
  requested_education_system: string;
  requested_track: string | null;
  reason: string | null;
  status: "pending" | "approved" | "rejected" | "cancelled";
  /** Admin's decision note, when the column exists. */
  review_reason?: string | null;
  reviewed_at?: string | null;
  created_at: string;
};

const requestColumns =
  "id,requested_stage,requested_grade,requested_education_system,requested_track,reason,status,created_at";

export default function StageChangeRequestPage() {
  const router = useRouter();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [pending, setPending] = useState<StageChangeRequest | null>(null);
  const [latest, setLatest] = useState<StageChangeRequest | null>(null);
  const [segment, setSegment] = useState<Segment>(emptySegment);
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      if (!supabase) {
        setLoading(false);
        return;
      }
      try {
        const user = await getCurrentUser();
        if (!user) {
          router.replace("/login");
          return;
        }
        const loaded = await ensureProfile(user);
        if (!loaded.onboarding_completed) {
          router.replace("/onboarding");
          return;
        }
        // Latest request of any status, so the student sees the result
        // (approved/rejected/cancelled + reason), not just pending.
        const fetchLatest = (columns: string) =>
          withTimeout(
            supabase!
              .from("stage_change_requests")
              .select(columns)
              .eq("user_id", loaded.id)
              .order("created_at", { ascending: false })
              .limit(1)
              .maybeSingle(),
          );
        let result = await fetchLatest(`${requestColumns},review_reason,reviewed_at`);
        if (result.error) result = await fetchLatest(requestColumns);
        if (result.error) throw result.error;
        if (!active) return;
        const data = (result.data as StageChangeRequest | null) ?? null;
        setProfile(loaded);
        setLatest(data);
        setPending(data?.status === "pending" ? data : null);
      } catch {
        if (active) setMessage("تعذر تحميل طلباتك. حدّث الصفحة وحاول تاني.");
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [router]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setMessage("");
    if (!supabase || !profile || pending) return;
    if (!isSegmentComplete(segment) || !segment.stage) {
      setMessage("اختار المرحلة والصف ونظام التعليم والمسار أو الكلية المطلوبة.");
      return;
    }
    const current = profileSegment(profile);
    if (
      current.stage === segment.stage &&
      current.grade === segment.grade &&
      current.educationSystem === segment.educationSystem &&
      current.track === segment.track
    ) {
      setMessage("دي نفس بياناتك الحالية. اختار البيانات الجديدة اللي عاوز تنتقل ليها.");
      return;
    }

    setSaving(true);
    let data: StageChangeRequest | null = null;
    let error: unknown = null;
    try {
      const result = await withTimeout(
        supabase
          .from("stage_change_requests")
          .insert({
        user_id: profile.id,
        current_stage: profile.stage,
        current_grade: profile.grade,
        current_education_system: profile.education_system,
        current_track: profile.track,
        requested_stage: segment.stage,
        requested_grade: segment.grade,
        requested_education_system: segment.educationSystem,
        requested_track: segment.track || null,
        reason: reason.trim() || null,
            status: "pending",
          })
          .select(requestColumns)
          .single(),
      );
      data = result.data as StageChangeRequest | null;
      error = result.error;
    } catch (caught) {
      error = caught;
    }
    setSaving(false);
    if (error) {
      setMessage("تعذر إرسال الطلب. ممكن يكون عندك طلب قيد المراجعة بالفعل.");
      return;
    }
    setPending(data);
    setLatest(data);
    setMessage("تم إرسال طلبك. بياناتك ومساحتك الحالية هتفضل زي ما هي لحد ما الإدارة توافق.");
  }

  async function cancelPending() {
    if (!supabase || !pending || saving) return;
    setSaving(true);
    let error: unknown = null;
    try {
      const result = await withTimeout(
        supabase
          .from("stage_change_requests")
          .update({ status: "cancelled" })
          .eq("id", pending.id),
      );
      error = result.error;
    } catch (caught) {
      error = caught;
    }
    setSaving(false);
    if (error) {
      setMessage("تعذر إلغاء الطلب. حاول تاني.");
      return;
    }
    setPending(null);
    setLatest((current) =>
      current && current.id === pending.id
        ? { ...current, status: "cancelled" }
        : current,
    );
    setMessage("تم إلغاء الطلب.");
  }

  if (loading) {
    return (
      <section className="mx-auto max-w-3xl py-8">
        <Card>
          <p className="font-bold">جاري التحميل...</p>
        </Card>
      </section>
    );
  }

  const pendingSegment: Segment | null = pending
    ? {
        stage: pending.requested_stage,
        grade: pending.requested_grade,
        educationSystem: pending.requested_education_system,
        track: pending.requested_track ?? "",
      }
    : null;

  return (
    <section className="mx-auto max-w-4xl py-8">
      <div>
        <Link href="/dashboard" className="inline-flex min-h-11 items-center font-bold text-violet-800">
          رجوع لفرصي
        </Link>
      </div>
      <Card className="mt-5">
        <h1 className="summ-page-title">طلب تغيير البيانات الأكاديمية</h1>
        {profile && (
          <p className="mt-4 leading-8 text-slate-600">
            بياناتك الحالية:{" "}
            <strong className="text-violet-900">
              {segmentLabels(profileSegment(profile)).join(" • ")}
            </strong>
            . مش هتتغير إلا بعد موافقة الإدارة على الطلب.
          </p>
        )}

        {latest && latest.status !== "pending" && (
          <div
            role="status"
            className={`mt-4 rounded-2xl p-4 ${
              latest.status === "approved"
                ? "bg-emerald-50 text-emerald-950"
                : latest.status === "rejected"
                  ? "bg-red-50 text-red-950"
                  : "bg-slate-50 text-slate-800"
            }`}
          >
            <h2 className="text-[15px] font-extrabold">
              {latest.status === "approved"
                ? "آخر طلب: تمت الموافقة عليه"
                : latest.status === "rejected"
                  ? "آخر طلب: تم رفضه"
                  : "آخر طلب: اتلغى"}
            </h2>
            <p className="mt-1 font-bold">
              {segmentLabels({
                stage: latest.requested_stage,
                grade: latest.requested_grade,
                educationSystem: latest.requested_education_system,
                track: latest.requested_track ?? "",
              }).join(" • ")}
            </p>
            {latest.reason && (
              <p className="mt-1 leading-6">سبب طلبك: {latest.reason}</p>
            )}
            {latest.review_reason && (
              <p className="mt-1 leading-6">
                رد الإدارة: {latest.review_reason}
              </p>
            )}
            {latest.status === "rejected" && !latest.review_reason && (
              <p className="mt-1 leading-6">
                بياناتك الحالية ما اتغيرتش. لو البيانات الجديدة صحيحة، ابعت طلب جديد واشرح السبب، أو كلّم إدارة SUMM من «تواصل معنا».
              </p>
            )}
            {latest.reviewed_at && (
              <p className="mt-1 text-[13px] opacity-80">
                اتراجع في {new Date(latest.reviewed_at).toLocaleString("ar-EG")}
              </p>
            )}
          </div>
        )}

        {pending && pendingSegment ? (
          <div className="mt-8 rounded-2xl bg-violet-50 p-5">
            <h2 className="text-xl font-black">عندك طلب قيد المراجعة</h2>
            <p className="mt-3 font-bold text-violet-900">
              {segmentLabels(pendingSegment).join(" • ")}
            </p>
            {pending.reason && <p className="mt-3 text-slate-600">السبب: {pending.reason}</p>}
            <Button className="mt-5" onClick={cancelPending} disabled={saving}>
              {saving ? "جاري الإلغاء..." : "إلغاء الطلب"}
            </Button>
          </div>
        ) : (
          <form onSubmit={submit}>
            <SegmentPicker
              value={segment}
              onChange={setSegment}
              stageTitle="المرحلة الجديدة إيه؟"
            />
            <label className="mt-8 block font-bold">
              سبب التغيير (اختياري)
              <textarea
                className="mt-2 min-h-28 w-full rounded-xl border border-slate-300 p-3"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                placeholder="مثال: انتقلت للصف اللي بعده أو غيّرت نظام التعليم"
              />
            </label>
            <Button className="mt-6 w-full" type="submit" disabled={saving}>
              {saving ? "جاري إرسال الطلب..." : "إرسال طلب التغيير"}
            </Button>
          </form>
        )}

        {message && (
          <p className="mt-6 rounded-xl bg-amber-50 p-3 leading-7 text-amber-900">{message}</p>
        )}
      </Card>
    </section>
  );
}
