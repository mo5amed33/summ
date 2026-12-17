"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { LogoutButton } from "@/components/logout-button";
import { SegmentPicker } from "@/components/segment-picker";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  ensureProfile,
  getCurrentUser,
  profileSegment,
  type Profile,
} from "@/lib/profile";
import { supabase } from "@/lib/supabase";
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
  created_at: string;
};

export default function StageChangeRequestPage() {
  const router = useRouter();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [pending, setPending] = useState<StageChangeRequest | null>(null);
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
      const user = await getCurrentUser();
      if (!user) {
        router.replace("/login");
        return;
      }
      try {
        const loaded = await ensureProfile(user);
        if (!loaded.onboarding_completed) {
          router.replace("/onboarding");
          return;
        }
        const { data, error } = await supabase
          .from("stage_change_requests")
          .select(
            "id,requested_stage,requested_grade,requested_education_system,requested_track,reason,status,created_at",
          )
          .eq("user_id", loaded.id)
          .eq("status", "pending")
          .maybeSingle();
        if (error) throw error;
        if (!active) return;
        setProfile(loaded);
        setPending((data as StageChangeRequest | null) ?? null);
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
    const { data, error } = await supabase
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
      .select(
        "id,requested_stage,requested_grade,requested_education_system,requested_track,reason,status,created_at",
      )
      .single();
    setSaving(false);
    if (error) {
      setMessage("تعذر إرسال الطلب. ممكن يكون عندك طلب قيد المراجعة بالفعل.");
      return;
    }
    setPending(data as StageChangeRequest);
    setMessage("تم إرسال طلبك. بياناتك ومساحتك الحالية هتفضل زي ما هي لحد ما الإدارة توافق.");
  }

  async function cancelPending() {
    if (!supabase || !pending || saving) return;
    setSaving(true);
    const { error } = await supabase
      .from("stage_change_requests")
      .update({ status: "cancelled" })
      .eq("id", pending.id);
    setSaving(false);
    if (error) {
      setMessage("تعذر إلغاء الطلب. حاول تاني.");
      return;
    }
    setPending(null);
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/dashboard" className="font-bold text-violet-800">
          رجوع لفرصي
        </Link>
        <LogoutButton />
      </div>
      <Card className="mt-5">
        <h1 className="text-4xl font-black">طلب تغيير البيانات الأكاديمية</h1>
        {profile && (
          <p className="mt-4 leading-8 text-slate-600">
            بياناتك الحالية:{" "}
            <strong className="text-violet-900">
              {segmentLabels(profileSegment(profile)).join(" • ")}
            </strong>
            . مش هتتغير إلا بعد موافقة الإدارة على الطلب.
          </p>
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
