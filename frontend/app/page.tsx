import Link from "next/link";
import { Card } from "@/components/ui/card";

export default function HomePage() {
  return (
    <section className="py-14 text-center">
      <p className="font-bold text-violet-700">منصة فرص الطلاب المصريين</p>
      <h1 className="mx-auto mt-4 max-w-3xl text-5xl font-black leading-tight">
        فرصتك الجاية مش هتضيع منك
      </h1>
      <p className="mx-auto mt-5 max-w-2xl text-lg text-slate-600">
        منح وتدريبات ومسابقات مجانية مناسبة لصفك وقسمك، مع مصدر واضح وتنبيه قبل ما تقفل.
      </p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Link href="/signup" className="rounded-xl bg-violet-700 px-6 py-3 font-bold text-white">
          ابدأ دلوقتي مجانًا
        </Link>
        <Link href="/dashboard" className="rounded-xl border border-violet-700 px-6 py-3 font-bold text-violet-800">
          شوف فرصي
        </Link>
      </div>
      <div className="mt-12 grid gap-4 text-right md:grid-cols-3">
        <Card>
          <h2 className="text-xl font-black">اختار بياناتك مرة واحدة</h2>
          <p className="mt-2 text-slate-600">المرحلة والصف ونظام التعليم أو المسار يحددوا مساحتك المعزولة.</p>
        </Card>
        <Card>
          <h2 className="text-xl font-black">شوف اللي يناسبك بس</h2>
          <p className="mt-2 text-slate-600">من غير فرص أو اختيارات من مراحل وصفوف تانية.</p>
        </Card>
        <Card>
          <h2 className="text-xl font-black">احفظ وخلي التنبيه يوصلك</h2>
          <p className="mt-2 text-slate-600">تابع حالة التقديم واستلم تنبيهًا قبل الموعد النهائي.</p>
        </Card>
      </div>
    </section>
  );
}
