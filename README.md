# SUMM Production Foundation

أساس إنتاج حقيقي قابل للتشغيل محليًا لمنصة **SUMM** لفرص ومنح الطلاب المصريين،
منفصل عن النسخة التجريبية داخل Muse.

## ما تم بناؤه

- `frontend/`: Next.js + TypeScript + Tailwind، عربي RTL، صفحات رئيسية ودخول وفرص ومساعد بوصلة.
- `backend/`: FastAPI مع:
  - Health/Readiness
  - حد مصادقة آمن: Supabase JWT بنوعيه HS256 وJWKS في الإنتاج، ووضع تطوير صريح محليًا فقط
  - فرص مع عزل صارم حسب المرحلة والصف ونظام التعليم والمسار
  - ملف طالب: الاهتمامات قابلة للتعديل، وبيانات المرحلة مقفولة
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

الكود جاهز للاستضافة لكنه **غير منشور وغير متصل بـGemini فعليًا بعد**. بعد نشر
الـBackend على HTTPS وضبط أسراره في الاستضافة، يوضع رابطه في
`NEXT_PUBLIC_API_URL` في Vercel حتى تعمل بوصلة في الإنتاج.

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
npm run typecheck
npm run build
```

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

5. فعّل Email/Password وGoogle OAuth من Authentication Providers.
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

1. اختيار استضافة Backend ونشره من `backend/Dockerfile` على HTTPS.
2. ضبط متغيرات Supabase الخادمية في الاستضافة والتحقق من `/health` و`/ready`.
3. إنشاء مفتاح Gemini وحفظه في أسرار الـBackend فقط مع تنبيهات تكلفة.
4. ضبط `NEXT_PUBLIC_API_URL` في Vercel وإعادة نشر الواجهة واختبار بوصلة والعزل.
5. اختبار RLS والعزل بحسابات من قطاعات وجهات مختلفة.
6. ربط WhatsApp برقم اختبار ثم رقم إنتاج وقوالب معتمدة.
7. نشر تجريبي مغلق لمجموعة صغيرة قبل الإطلاق العام.
