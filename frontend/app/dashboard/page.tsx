"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { LogoutButton } from "@/components/logout-button";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  ensureProfile,
  getCurrentUser,
  profileSegment,
  type Profile,
} from "@/lib/profile";
import { supabase } from "@/lib/supabase";
import { interestOptions, segmentLabels } from "@/lib/taxonomy";

type Opportunity = {
  id: string;
  title: string;
  provider: string;
  description: string;
  category: string;
  deadline: string;
  application_url: string;
  source_url: string;
  verified: boolean;
  last_verified_at: string | null;
  education_systems: string[];
  tracks: string[];
};

export default function DashboardPage() {
  const router = useRouter();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [interests, setInterests] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingInterests, setSavingInterests] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      if (!supabase) {
        if (active) {
          setMessage("Supabase غير مضبوط بعد.");
          setLoading(false);
        }
        return;
      }
      const user = await getCurrentUser();
      if (!user) {
        router.replace("/login");
        return;
      }
      try {
        const loadedProfile = await ensureProfile(user);
        if (!loadedProfile.onboarding_completed) {
          router.replace("/onboarding");
          return;
        }
        if (!active) return;
        setProfile(loadedProfile);
        setInterests(loadedProfile.interests ?? []);

        if (loadedProfile.role !== "student") {
          setLoading(false);
          return;
        }
        if (!loadedProfile.stage || !loadedProfile.grade || !loadedProfile.education_system) {
          router.replace("/onboarding");
          return;
        }

        const today = new Date().toISOString().slice(0, 10);
        let query = supabase
          .from("opportunities")
          .select(
            "id,title,provider,description,category,deadline,application_url,source_url,verified,last_verified_at,education_systems,tracks",
          )
          .eq("status", "published")
          .eq("stage", loadedProfile.stage)
          .contains("grades", [loadedProfile.grade])
          .gte("deadline", today)
          .or(
            `education_systems.eq.{},education_systems.cs.{${loadedProfile.education_system}}`,
          );

        query = loadedProfile.track
          ? query.or(`tracks.eq.{},tracks.cs.{${loadedProfile.track}}`)
          : query.eq("tracks", "{}");

        const { data, error } = await query.order("deadline", { ascending: true });
        if (error) throw error;

        const exact = ((data ?? []) as Opportunity[]).filter(
          (opportunity) =>
            (opportunity.education_systems.length === 0 ||
              opportunity.education_systems.includes(loadedProfile.education_system!)) &&
            (opportunity.tracks.length === 0 ||
              (loadedProfile.track !== null &&
                opportunity.tracks.includes(loadedProfile.track))),
        );
        if (active) setOpportunities(exact);
      } catch {
        if (active) setMessage("تعذر تحميل فرصك الآن. حدّث الصفحة وحاول تاني.");
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [router]);

  function toggleInterest(value: string) {
    setInterests((current) =>
      current.includes(value)
        ? current.filter((item) => item !== value)
        : [...current, value],
    );
  }

  async function saveInterests() {
    if (!supabase || !profile || savingInterests) return;
    setSavingInterests(true);
    setMessage("");
    const { error } = await supabase
      .from("profiles")
      .update({ interests })
      .eq("id", profile.id);
    setSavingInterests(false);
    if (error) {
      setMessage("تعذر حفظ الاهتمامات. حاول تاني.");
      return;
    }
    setProfile({ ...profile, interests });
    setMessage("تم حفظ اهتماماتك.");
  }

  if (loading) {
    return (
      <section className="py-8">
        <Card>
          <p className="font-bold">جاري تحميل فرصك...</p>
        </Card>
      </section>
    );
  }

  return (
    <section className="py-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-4xl font-black">فرص مناسبة لبياناتك</h1>
          <p className="mt-3 text-slate-600">
            تظهر هنا فقط الفرص المنشورة المطابقة لمرحلتك وصفك ونظام تعليمك ومسارك.
          </p>
        </div>
        <LogoutButton className="rounded-xl border border-violet-700 px-4 py-2" />
      </div>

      {profile && (
        <Card className="mt-8">
          <h2 className="text-2xl font-black">
            أهلًا {profile.first_name || "بيك"} في مساحتك
          </h2>
          <p className="mt-3 font-bold text-violet-900">
            {segmentLabels(profileSegment(profile)).join(" • ")}
          </p>
          <p className="mt-3 leading-7 text-slate-600">
            البيانات الأكاديمية دي مقفولة لحماية عزل الفرص. لو اتغيرت مرحلتك أو صفك أو
            نظام تعليمك، ابعت طلب تغيير وهنراجعه قبل ما تتغير مساحتك.
          </p>
          <Link
            href="/stage-change-request"
            className="mt-4 inline-block font-bold text-violet-800"
          >
            طلب تغيير المرحلة أو الصف أو النظام
          </Link>

          <h3 className="mt-8 text-xl font-black">اهتماماتي</h3>
          <p className="mt-2 text-slate-600">تقدر تغيّر اهتماماتك بحرية في أي وقت.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            {interestOptions.map((option) => {
              const selected = interests.includes(option.value);
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => toggleInterest(option.value)}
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
          <Button className="mt-5" onClick={saveInterests} disabled={savingInterests}>
            {savingInterests ? "جاري الحفظ..." : "حفظ الاهتمامات"}
          </Button>
        </Card>
      )}

      {message && (
        <p className="mt-6 rounded-xl bg-amber-50 p-3 leading-7 text-amber-900">{message}</p>
      )}

      {profile?.role !== "student" ? (
        <Card className="mt-8">
          <h2 className="text-2xl font-black">حسابك مش حساب طالب</h2>
          <p className="mt-2 text-slate-600">
            لوحة فرص الطلاب متاحة لحسابات الطلاب بعد إكمال بيانات المرحلة.
          </p>
        </Card>
      ) : opportunities.length === 0 ? (
        <Card className="mt-8">
          <h2 className="text-2xl font-black">لا توجد فرص مطابقة الآن</h2>
          <p className="mt-2 leading-7 text-slate-600">
            لسه مفيش فرص منشورة مطابقة لبياناتك بالضبط. هنظهر هنا أي فرصة جديدة تناسب
            مرحلتك وصفك ونظام تعليمك ومسارك أول ما تتنشر وتتوثق.
          </p>
        </Card>
      ) : (
        <div className="mt-8 grid gap-4 md:grid-cols-2">
          {opportunities.map((opportunity) => (
            <Card key={opportunity.id}>
              <p className="font-bold text-violet-700">{opportunity.provider}</p>
              <h2 className="mt-2 text-2xl font-black">{opportunity.title}</h2>
              <p className="mt-3 leading-7 text-slate-600">{opportunity.description}</p>
              <p className="mt-4 font-bold">الموعد النهائي: {opportunity.deadline}</p>
              <p className="mt-1 text-sm text-slate-500">
                {opportunity.verified ? "مصدر موثق" : "لسه مش موثق"}
                {opportunity.last_verified_at
                  ? ` • آخر تحقق: ${new Date(opportunity.last_verified_at).toLocaleDateString("ar-EG")}`
                  : ""}
              </p>
              <div className="mt-5 flex flex-wrap gap-3">
                <a
                  className="inline-block rounded-xl bg-violet-700 px-5 py-3 font-bold text-white"
                  href={opportunity.application_url}
                  target="_blank"
                  rel="noreferrer"
                >
                  رابط التقديم
                </a>
                <a
                  className="inline-block rounded-xl border border-violet-700 px-5 py-3 font-bold text-violet-800"
                  href={opportunity.source_url}
                  target="_blank"
                  rel="noreferrer"
                >
                  المصدر
                </a>
              </div>
            </Card>
          ))}
        </div>
      )}
    </section>
  );
}
