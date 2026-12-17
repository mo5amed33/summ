import { Card } from "@/components/ui/card";
import { getOpportunities } from "@/lib/api";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const opportunities = await getOpportunities();
  return (
    <section className="py-8">
      <h1 className="text-4xl font-black">فرص مناسبة لبياناتك</h1>
      <p className="mt-3 text-slate-600">
        تظهر هنا فقط الفرص المطابقة لمرحلتك وصفك ونظام تعليمك أو مسارك.
      </p>
      {opportunities.length === 0 ? (
        <Card className="mt-8">
          <h2 className="text-2xl font-black">لا توجد فرص ظاهرة الآن</h2>
          <p className="mt-2 text-slate-600">
            شغّل Backend محليًا وفعّل وضع التطوير، أو سجّل الدخول بعد ضبط Supabase.
          </p>
        </Card>
      ) : (
        <div className="mt-8 grid gap-4 md:grid-cols-2">
          {opportunities.map((opportunity) => (
            <Card key={opportunity.id}>
              <p className="font-bold text-violet-700">{opportunity.provider}</p>
              <h2 className="mt-2 text-2xl font-black">{opportunity.title}</h2>
              <p className="mt-3 text-slate-600">{opportunity.description}</p>
              <p className="mt-4 font-bold">الموعد النهائي: {opportunity.deadline}</p>
              <p className="mt-1 text-sm text-slate-500">
                {opportunity.verified ? "مصدر موثق" : "لسه مش موثق"}
              </p>
              <a
                className="mt-5 inline-block rounded-xl bg-violet-700 px-5 py-3 font-bold text-white"
                href={opportunity.application_url}
                target="_blank"
                rel="noreferrer"
              >
                رابط التقديم
              </a>
            </Card>
          ))}
        </div>
      )}
    </section>
  );
}
