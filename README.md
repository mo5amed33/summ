# SUMM Production Foundation

أساس إنتاج حقيقي قابل للتشغيل محليًا لمنصة **SUMM** لفرص ومنح الطلاب المصريين،
منفصل عن النسخة التجريبية داخل Muse.

## ما تم بناؤه

- `frontend/`: Next.js + TypeScript + Tailwind، عربي RTL، صفحات رئيسية ودخول وفرص ومساعد SUMM (الاسم الرسمي دائمًا «مساعد SUMM»).
- `backend/`: FastAPI مع:
  - Health/Readiness
  - حد مصادقة آمن: Supabase JWT بنوعيه HS256 وJWKS في الإنتاج، ووضع تطوير صريح محليًا فقط
  - فرص مع عزل صارم حسب المرحلة والصف ونظام التعليم والمسار
  - ملف طالب: الاهتمامات والمهارات قابلة للتعديل، وبيانات المرحلة مقفولة؛
    اسم المدرسة/الجامعة إلزامي عند إكمال التسجيل، مع محافظة/مدينة وصورة
    شخصية ونبذة وروابط ونسبة اكتمال للملف
  - اكتشاف فرص بمراجعة أدمن فقط (لا نشر تلقائي أبدًا)، مع tombstones
    تمنع عودة المرشحات المرفوضة/المحذوفة، وسقف Gemini لكل تشغيل
  - طلب تغيير مرحلة دون تغيير البيانات قبل الاعتماد
  - محادثات ورسائل وتحويل لموظف
  - AI Chat مؤسس على الفرص الظاهرة للطالب فقط
  - AI Tools محددة، وتأكيد قبل الإجراءات المؤثرة
  - Gemini اختياري عند توفر مفتاح خادم، مع timeout وحدود استخدام يومية وfallback صادق
  - WhatsApp Webhook verification + HMAC signature + idempotency
  - Audit وUsage للأدمن
- `supabase/migrations/`: مخطط PostgreSQL وRLS للمؤسسات والعضويات والملفات والفرص والمحادثات والرسائل وحسابات واتساب والقوالب والاستخدام والتدقيق والاشتراكات.
- `docker-compose.yml`: تشغيل Frontend وBackend، وn8n اختياري بملف automation.
- `.github/workflows/ci.yml`: اختبارات Backend وبناء Frontend.
- `.env.example`: أسماء المتغيرات فقط، من غير أي أسرار.

## ملحوظة مهمة عن البيانات الحالية

الـBackend فيه Adapter إنتاجي عبر Supabase PostgREST/PostgreSQL باستخدام مفتاح
خادمي فقط، مع فحوص صلاحية وعزل صريحة في FastAPI لأن مفتاح الخادم يتجاوز RLS.
وضع الذاكرة `REPOSITORY_BACKEND=memory` للتشغيل المحلي والاختبارات فقط؛
الإنتاج يرفضه ويرفض Dev Auth ويفشل مغلقًا لو إعداد Supabase ناقص.

الحالة الحالية (2026-12-19): المنصة منشورة في تجربة مغلقة — الواجهة على
Vercel (`https://summ-rose.vercel.app`)، والـBackend على Azure Container
Apps، وقاعدة البيانات والمصادقة على Supabase، وGemini متصل فعليًا من
الخادم. أي تعديل جديد يمر بمراجعة ونشر متحقق منه قبل اعتباره حيًا.

## التشغيل المحلي من غير Docker

### 1. Backend

```bash
cd backend
python3 -m venv .venv
. .venv/bin/activate
pip install -r requirements-dev.txt
cp .env.example .env
REPOSITORY_BACKEND=memory ALLOW_DEV_AUTH=true uvicorn app.main:app --reload --port 8000
```

افتح:

- API: `http://localhost:8000/health`
- Swagger: `http://localhost:8000/docs`

في وضع التطوير المحلي فقط يمكن إرسال:

```http
X-Dev-User: dev-student
```

لا تفعّل `ALLOW_DEV_AUTH` في الإنتاج أبدًا.

### 2. Frontend

في نافذة طرفية أخرى:

```bash
cd frontend
npm install
cp .env.example .env.local
npm run dev
```

افتح `http://localhost:3000`.

## التشغيل بـ Docker Compose

```bash
cp backend/.env.example backend/.env
docker compose up --build
```

- Frontend: `http://localhost:3000`
- Backend: `http://localhost:8000`

لتشغيل n8n الاختياري:

```bash
docker compose --profile automation up n8n
```

## الاختبارات والبناء

```bash
cd backend
. .venv/bin/activate
pytest -q

cd ../frontend
npm test          # node:test + type stripping، بدون dependencies جديدة (Node >= 22.6)
npm run typecheck
npm run build
```

اختبارات عزل RLS والقيود في `supabase/tests/rls_isolation.sql`: الصق
الملف كله في Supabase SQL Editor وشغّله مرة واحدة بعد تطبيق كل
الهجرات حتى `202612190003_remaining_fixes.sql`. كل شيء داخل Transaction
تنتهي بـ`ROLLBACK` فلا تبقى بيانات اختبار، والنجاح يطبع
`SUMM RLS tests: PASS`. تغطي عزل المرحلة/الصف/النظام/الشعبة/الكلية/
المحافظة، وتسرب تطبيق صيدلة مقيد بـ`tracks` فقط، وعدّاد `public_stats`
دون تكرار، وقيود قاعدة البيانات.

آخر هجرة: `supabase/migrations/202612190003_remaining_fixes.sql`
(نسخة للتشغيل اليدوي: `SUMM-remaining-fixes.sql`). آمنة لإعادة التشغيل،
وتضيف قيود اكتمال الملف الشخصي والمحافظات الصحيحة وفرص منشورة مجانية
مكتملة وحقول سعر/سن/جنسية للمرشحات والفرص، وتصلح عدّاد التطبيقات
المجانية في الصفحة الرئيسية بحيث لا يُحسب التطبيق الواحد أكثر من مرة
عبر صفوف المراحل أو الدليلين. القيود التي قد تخالفها صفوف قديمة تُضاف
`NOT VALID` ثم تُحاول الهجرة التحقق منها وتطبع `NOTICE` بدل أن تفشل.

## إعداد الحسابات للإنتاج الحقيقي

### GitHub

1. أنشئ Repository خاصًا باسم مثل `summ-production`.
2. ارفع هذا المجلد فقط، وتأكد أن `.env` غير موجود في Git.
3. فعّل Branch Protection وRequired Checks لاحقًا.

### Supabase

1. أنشئ مشروع Supabase جديدًا.
2. من Project Settings انسخ:
   - Project URL
   - Anon/Public key للواجهة
   - Service Role key للBackend فقط
   - JWT secret أو إعداد JWKS حسب نوع مفاتيح المشروع
3. ثبّت Supabase CLI وسجّل الدخول واربط المشروع.
4. طبّق Migration:

```bash
supabase link --project-ref YOUR_PROJECT_REF
supabase db push
```

5. فعّل Email/Password من Authentication Providers، مع **Confirm email**
   مفعّلًا: التسجيل يرسل رسالة تأكيد فيها رابط وكود من 8 أرقام يُدخل في
   صفحة التأكيد (الكود الأحدث فقط هو الصالح). الإرسال مضبوط عبر Gmail
   Custom SMTP باسم المرسل SUMM، وقد تصل الرسالة إلى Spam/العروض
   الترويجية أحيانًا — الواجهة تنبّه الطالب لذلك وتوفر إعادة إرسال مع
   احترام حد المعدل. الحل الأطول أجلًا: خدمة بريد معاملية موثقة بمجال
   خاص وSPF/DKIM.
6. أضف Redirect URLs الخاصة بالمجال المحلي ومجال الإنتاج.
7. أنشئ مستخدم أدمن، ثم حدّث `profiles.role` إلى `admin` من SQL Editor بعناية.
8. اختبر RLS بحساب طالب ثانوي وحساب طالب جامعة وجهتين مختلفتين قبل أي إطلاق.

> الـBackend يدعم `SUPABASE_JWT_SECRET` للمشاريع القديمة HS256، ويدعم مفاتيح
> Supabase غير المتماثلة عبر JWKS. رابط JWKS يُشتق من `SUPABASE_URL` تلقائيًا
> أو يمكن ضبطه صراحة في `SUPABASE_JWKS_URL`.

### Gemini

1. أنشئ API key من Google AI Studio أو Google Cloud.
2. ضعه في `GEMINI_API_KEY` داخل بيئة Backend فقط.
3. حدّد ميزانية وتنبيهات تكلفة وحدود استخدام.
4. لا تضعه أبدًا في متغير يبدأ بـ `NEXT_PUBLIC_`.

عند غياب المفتاح أو فشل المزود، مساعد SUMM يرد برد احتياطي حتمي من الفرص المنشورة
المطابقة لمرحلة الطالب وصفّه بالضبط فقط (عناوين/مواعيد/روابط)، ويصرّح
أن الذكاء الاصطناعي غير مفعّل حاليًا؛ الاستجابة تحمل `ai_status`
(`not_configured|unavailable|enabled`) و`notice` و`referenced_opportunities`
لتعرضها الواجهة دون ادعاء أنه رد ذكاء اصطناعي.

### Meta WhatsApp Cloud API

1. أنشئ Meta Developer App وWhatsApp Business Account.
2. أضف رقم عمل ووثّق النشاط حسب متطلبات Meta.
3. انسخ Phone Number ID وAccess Token وApp Secret إلى بيئة Backend.
4. اختر Verify Token عشوائيًا طويلًا وضعه في `WHATSAPP_VERIFY_TOKEN`.
5. انشر Backend على HTTPS أولًا، ثم اضبط Webhook:
   - Callback URL: `https://api.YOUR_DOMAIN/webhooks/whatsapp`
   - Verify Token: نفس القيمة في البيئة
   - اشترك في أحداث الرسائل وحالاتها.
6. أنشئ قوالب عربية لتنبيه فرصة جديدة وقرب القفل وانتظر اعتماد Meta.
   الحالة الحالية: حساب Meta والـWebhook موثقان ومشتركان، وقالب تذكير
   المواعيد قيد مراجعة Meta؛ **لا تُرسل تذكيرات واتساب حقيقية بعد**
   حتى يُعتمد القالب وتُضاف وسيلة دفع ويوافق Mohamed صراحة على الإرسال.
   حتى ذلك الحين التذكيرات داخل التطبيق فقط، ولا تدّعي الواجهة غير ذلك.
7. لا ترسل خارج نافذة خدمة العميل إلا بقالب معتمد وموافقة صريحة، ووفر إلغاء اشتراك واضحًا.
8. راجع تسعير Meta الحالي لمصر وفئة كل رسالة قبل الإطلاق.

### الاستضافة والمجال

خيار عملي للبداية:

- Frontend على Vercel.
- Backend على Railway أو Render أو VPS/Docker.
- Supabase لقاعدة البيانات والمصادقة.
- مجال مثل `summ.app` أو بديل متاح، مع `api.` للBackend.

قبل الإطلاق:

1. عطّل `ALLOW_DEV_AUTH` و`NEXT_PUBLIC_ENABLE_DEV_AUTH`.
2. اضبط CORS على مجال الواجهة الحقيقي فقط.
3. فعّل HTTPS ونسخًا احتياطيًا ومراقبة أخطاء وتنبيهات تكلفة.
4. انشر سياسة خصوصية وشروط استخدام ومدة احتفاظ وحذف بيانات.
5. اختبر استعادة نسخة احتياطية فعليًا.
6. نفّذ اختبار عزل RLS وWebhook replay وصلاحيات AI Tools.

## متغيرات البيئة

راجع `.env.example` و`backend/.env.example` و`frontend/.env.example`.
المتغيرات العامة الوحيدة في الواجهة هي URL الـAPI وSupabase URL وAnon key.
كل المفاتيح الأخرى خادمية.

## الخطوات التالية المقترحة

1. تشغيل `SUMM-remaining-fixes.sql` في Supabase ثم
   `supabase/tests/rls_isolation.sql` والتحقق من نتيجة PASS وعدّاد
   الصفحة الرئيسية.
2. إكمال اعتماد قالب WhatsApp ووسيلة الدفع وتوثيق النشاط قبل أي إرسال
   حقيقي، بموافقة صريحة.
3. خدمة بريد معاملية موثقة بمجال خاص (SPF/DKIM) بدل Gmail SMTP.
4. مجال خاص مؤجل حاليًا بقرار Mohamed؛ البقاء على نطاق Vercel.
5. سياسة خصوصية وشروط استخدام ونسخ احتياطي مختبر قبل الإطلاق العام.
