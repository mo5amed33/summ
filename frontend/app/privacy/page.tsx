"use client";

import Link from "next/link";
import { Card } from "@/components/ui/card";
import { WorkspaceHeader } from "@/components/workspace-ui";
import { useLanguage } from "@/lib/i18n";

/**
 * Privacy policy. Must stay truthful about what the platform actually
 * stores and which processors touch it (audit 2026-12-20: the old
 * three-paragraph version was far narrower than reality, especially
 * for youth accounts and the public-by-link profile photo).
 */
export default function PrivacyPage() {
  const { tr } = useLanguage();

  const sections: Array<{ title: string; body: string }> = [
    {
      title: tr("إيه البيانات اللي بنجمعها؟", "What data do we collect?"),
      body: tr(
        "بيانات الحساب: الاسم والبريد الإلكتروني وكلمة المرور (محفوظة مشفرة عند مزود تسجيل الدخول، ومش بنشوفها). بيانات الدراسة: المرحلة والصف أو السنة والمسار أو الكلية، والمحافظة والمدينة، واسم المدرسة أو الجامعة، وسنة الميلاد، والاهتمامات والأهداف. بيانات اختيارية بتضيفها بنفسك: صورة البروفايل، ونبذة قصيرة، وروابطك، وملاحظاتك وكورساتك ومهامك وأهدافك السنوية والتطبيقات اللي حفظتها وتفضيلات التذكير وطلبات تغيير المرحلة. لا نطلب بيانات والدين ولا صور مستندات هوية أثناء التسجيل.",
        "Account data: name, email, and password (stored hashed by the sign-in provider; we never see it). Study data: stage, grade or year, track or faculty, governorate and city, school or university name, birth year, interests, and goals. Optional data you add yourself: profile photo, short bio, your links, notes, courses, tasks, yearly goals, saved apps, reminder preferences, and stage-change requests. We do not request parent data or identity-document images during registration.",
      ),
    },
    {
      title: tr("بنستخدمها في إيه؟", "How do we use it?"),
      body: tr(
        "عشان نعرض الفرص المطابقة لمرحلتك وصفك ومسارك بالضبط ونحافظ على عزل المراحل، ونشغّل مساحتك الدراسية (كورسات وملاحظات ومواعيد)، ونبعت رسائل الحساب الضرورية زي تأكيد البريد واستعادة كلمة المرور. التنبيهات داخل الموقع، والبريد وسيلة إضافية تقدر تتحكم فيها من الإعدادات. مش بنبيع بياناتك ومش بنستخدمها في إعلانات.",
        "To show opportunities matching your exact stage, grade, and track and preserve stage isolation, to run your study workspace (courses, notes, deadlines), and to send essential account emails such as confirmation and password recovery. Alerts are in-site, with email as an extra channel you control in Settings. We do not sell your data or use it for advertising.",
      ),
    },
    {
      title: tr("صورة البروفايل", "Profile photo"),
      body: tr(
        "لو رفعت صورة بروفايل، بتتخزن باسم ملف عشوائي غير قابل للتخمين، لكنها قابلة للفتح لأي حد معاه رابطها المباشر — يعني ما ترفعش صورة ما تحبش إنها تتشاف بره حسابك. تقدر تشيل الصورة في أي وقت من الملف الشخصي، وساعتها بنحذف الملف المخزن. الصورة اختيارية تمامًا، وتقدر تستخدم حروف اسمك ولون بدلها.",
        "If you upload a profile photo, it is stored under a random, unguessable file name, but anyone who has its direct link can open it — so do not upload a photo you would not want seen outside your account. You can remove the photo anytime from your profile, and the stored file is deleted. The photo is entirely optional; initials with a colour work instead.",
      ),
    },
    {
      title: tr("مساعد SUMM", "SUMM Assistant"),
      body: tr(
        "رسالتك للمساعد بتتبعت لخدمة Google Gemini عشان تتولد الإجابة، ومعاها الفرص المنشورة الظاهرة لبياناتك لو سؤالك عن الفرص. مش بنبعت اسمك ولا بريدك ولا معرف حسابك في نص الطلب. ما تكتبش في المحادثة بيانات حساسة مش محتاجها السؤال (زي كلمات مرور أو أرقام مستندات).",
        "Your message to the assistant is sent to Google Gemini to generate the answer, together with the published opportunities visible to your profile when your question is about opportunities. We do not include your name, email, or account ID in that request. Do not put sensitive data the question does not need (such as passwords or document numbers) in the chat.",
      ),
    },
    {
      title: tr("مين بيعالج البيانات معانا؟", "Who processes data with us?"),
      body: tr(
        "بنستخدم مزودين لتشغيل المنصة: Supabase لقاعدة البيانات وتسجيل الدخول وتخزين الصور، وVercel لاستضافة الواجهة، وMicrosoft Azure لتشغيل الخادم، وGoogle (Gemini للمساعد، وGmail لإرسال رسائل الحساب). شعارات الجهات في الصفحة الرئيسية والأدلة ممكن تتحمل من خدمات شعارات خارجية، وده بيكشف عنوان IP بتاعك للخدمة دي وقت التحميل. كل مزود بيعالج البيانات بالقدر اللازم لتشغيل خدمته.",
        "We use providers to run the platform: Supabase for the database, sign-in, and photo storage; Vercel for hosting the interface; Microsoft Azure for the server; and Google (Gemini for the assistant, Gmail for account emails). Organisation logos on the homepage and in directories may load from external logo services, which reveals your IP address to that service when they load. Each provider processes data only as needed to run its service.",
      ),
    },
    {
      title: tr("التخزين على جهازك", "Storage on your device"),
      body: tr(
        "بنحفظ على جهازك جلسة تسجيل الدخول وتفضيلات اللغة والمظهر (فاتح/ليلي) في تخزين المتصفح المحلي. مفيش أدوات تتبع إعلاني أو تحليلات سلوكية في المنصة.",
        "We store your sign-in session and language/theme preferences in your browser's local storage. The platform has no advertising trackers or behavioural analytics.",
      ),
    },
    {
      title: tr("الاحتفاظ والحذف", "Retention and deletion"),
      body: tr(
        "بياناتك بتفضل موجودة طول ما حسابك موجود. تقدر تنزّل نسخة من بياناتك (تصدير JSON) من الإعدادات في أي وقت، وتطلب حذف حسابك وبياناتك نهائيًا من نفس المكان — الحذف بيتم بعد مراجعة الطلب والتأكد إنه من صاحب الحساب، وبعدها مش هنقدر نرجّع البيانات. ملاحظاتك وكورساتك ومهامك خاصة بحسابك ومش ظاهرة لمستخدمين تانيين.",
        "Your data stays while your account exists. You can download a copy of your data (JSON export) from Settings anytime, and request permanent deletion of your account and data from the same place — deletion happens after the request is reviewed and confirmed as coming from the account owner, and cannot be undone afterwards. Your notes, courses, and tasks are private to your account and not visible to other users.",
      ),
    },
    {
      title: tr("النشء والروابط الخارجية", "Youth accounts and external links"),
      body: tr(
        "المنصة فيها حسابات نشء (6–15 سنة)، وعشان كده بنقلل البيانات المطلوبة وما بنطلبش بيانات والدين أو مستندات. روابط التقديم بتوديك لمواقع جهات خارجية ليها سياسات خصوصية خاصة بيها — راجع أي رابط تقديم قبل إدخال بياناتك عليه، وما تدفعش فلوس لأي جهة بتقول إنها SUMM.",
        "The platform includes youth accounts (ages 6–15), which is why we keep required data minimal and never ask for parent data or documents. Application links take you to external organisations' sites with their own privacy policies — review any application link before entering your data there, and never pay anyone claiming to be SUMM.",
      ),
    },
    {
      title: tr("تغييرات السياسة", "Policy changes"),
      body: tr(
        "لو غيّرنا طريقة استخدام البيانات بشكل جوهري، هنحدّث الصفحة دي ونوضح التغيير داخل المنصة قبل تطبيقه على حسابك.",
        "If we materially change how data is used, we will update this page and explain the change inside the platform before it applies to your account.",
      ),
    },
  ];

  return (
    <section className="mx-auto max-w-3xl py-4 sm:py-6">
      <WorkspaceHeader
        title={tr("سياسة الخصوصية", "Privacy policy")}
        description={tr(
          "إيه البيانات اللي SUMM بيجمعها، وليه، ومين بيعالجها، وحقوقك فيها.",
          "What data SUMM collects, why, who processes it, and your rights over it.",
        )}
      />
      <Card className="mt-4 p-4 leading-7 text-slate-600 sm:p-5">
        <div className="grid gap-5">
          {sections.map((section) => (
            <div key={section.title}>
              <h2 className="text-base font-extrabold text-slate-800">
                {section.title}
              </h2>
              <p className="mt-1">{section.body}</p>
            </div>
          ))}
          <p>
            {tr(
              "لتصدير بياناتك أو طلب حذف الحساب روح",
              "To export your data or request account deletion, go to",
            )}{" "}
            <Link
              href="/settings"
              className="inline-flex min-h-11 items-center font-bold text-violet-800 underline underline-offset-4"
            >
              {tr("الإعدادات", "Settings")}
            </Link>
            .
          </p>
        </div>
      </Card>
    </section>
  );
}
