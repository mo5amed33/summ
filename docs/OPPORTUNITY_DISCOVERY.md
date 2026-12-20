# اكتشاف الفرص — Opportunity Discovery

نظام يجلب إعلانات الفرص من صفحات رسمية مصرية معتمدة، ويحوّلها إلى
**مرشّحات للمراجعة** (`opportunity_candidates`) فقط. لا ينشر النظام أي فرصة
تلقائيًا أبدًا: النشر قرار أدمن منفصل بعد مراجعة المصدر والموعد والأهلية.

Discovery fetches announcements from admin-approved official Egyptian
listing pages and turns them into **review candidates** only. It never
creates or publishes an `opportunities` row; approval is a separate admin
action after checking the source, deadline, and eligibility.

## المتطلبات — Prerequisites

1. طبّق هجرة قاعدة البيانات أولًا (مرة واحدة، من Supabase SQL Editor أو
   `supabase db push`) — لم تُطبَّق تلقائيًا من هذا العمل:

   `supabase/migrations/202612180001_student_workspace.sql`

   تنشئ الهجرة جداول `discovery_sources` و`discovery_runs`
   و`opportunity_candidates` مع RLS للأدمن فقط (`is_admin()`)، وتبذر مصادر
   رسمية محافظة (MCIT، MOE، MOHESR، EMYS، ITI، Mahara-Tech، NTI مفعّلة؛
   ISF معطّل حتى التحقق من صفحته بعد انتقال النطاق). إعادة تشغيل الهجرة لا
   تمسح تعديلات الأدمن على المصادر (`ON CONFLICT DO NOTHING`).

   بعدها طبّق الهجرة الصغيرة
   `supabase/migrations/202612180002_discovery_source_urls.sql` مرة واحدة:
   تحدّث روابط MCIT/EMYS/Mahara-Tech إلى صفحات قوائم رسمية محددة، فقط إذا
   كانت ما تزال تحمل رابط البذرة الأصلي، فلا تمس تعديلات الأدمن. لم يُشغَّل
   أي SQL حي من هذا العمل.

   Apply the first migration once, then the small source-URL migration.
   The latter only updates rows still carrying the original seeded URLs.
   No live SQL was run by this work.

2. إعدادات الخادم (أسرار في بيئة الاستضافة فقط، لا في الريبو):

   ```env
   REPOSITORY_BACKEND=supabase
   SUPABASE_URL=...
   SUPABASE_SERVICE_ROLE_KEY=...   # server-only, bypasses RLS
   DISCOVERY_ENABLED=true
   DISCOVERY_MAX_SOURCES=25
   DISCOVERY_MAX_PAGES=60
   DISCOVERY_MAX_CANDIDATES_PER_SOURCE=25
   DISCOVERY_TIMEOUT_SECONDS=8
DISCOVERY_INTERACTIVE_DEADLINE_SECONDS=75
DISCOVERY_SCHEDULED_DEADLINE_SECONDS=600
DISCOVERY_CONCURRENCY=4
DISCOVERY_PER_HOST_CONCURRENCY=2
DISCOVERY_INTERACTIVE_MAX_SOURCES=7
DISCOVERY_INTERACTIVE_MAX_PAGES=24
DISCOVERY_INTERACTIVE_MAX_CANDIDATES_PER_SOURCE=8
   DISCOVERY_MAX_RESPONSE_BYTES=2000000
   DISCOVERY_USER_AGENT=SUMM-Discovery/1.0
   DISCOVERY_RESPECT_ROBOTS=true
   DISCOVERY_GEMINI_ENABLED=false  # optional, needs GEMINI_API_KEY too
   DISCOVERY_GEMINI_MAX_CANDIDATES=10
   ```

## التشغيل اليدوي — Manual / dry-run

الوضع الافتراضي دائمًا **dry-run**: يجلب ويستخرج ويطبع ملخص JSON دون أي
كتابة في قاعدة البيانات. الكتابة تتطلب `--write` صراحة (CLI) أو
`dry_run=false` (API).

```bash
cd backend
python -m app.jobs.discover_opportunities                 # dry run, all enabled
python -m app.jobs.discover_opportunities --source moe-news
python -m app.jobs.discover_opportunities --max-sources 3 --max-pages 20
python -m app.jobs.discover_opportunities --write         # persist candidates
python -m app.jobs.discover_opportunities --scheduled --write
```

- `--scheduled` يحترم `frequency_hours` و`last_checked_at` لكل مصدر ولا
  يفحص إلا المصادر المفعّلة المستحقة.
- تسمية مصدر صراحة (`--source slug`) تفحصه حتى لو كان معطّلًا، لاختبار
  الأدمن قبل التفعيل.
- `--write` يرفض العمل على مخزن الذاكرة المحلي؛ يتطلب إعداد Supabase.

واجهة الأدمن (JWT أدمن فقط، الطالب يحصل على 403):

```http
POST /api/v1/admin/discovery/run
{ "dry_run": true, "source_slugs": ["mcit-news"], "max_sources": 5, "max_pages": 30 }
```

الرد ملخص التشغيل: `status` (`completed|partial|failed`)، عدّادات
المصادر/الصفحات/المرشّحات (جديد/محدّث/مكرر/محفوظ)، أخطاء كل مصدر، ومعاينة
المرشّحات. يُسجَّل التشغيل في سجل التدقيق (`discovery.run`).

التشغيل اليدوي من الأدمن تفاعلي ومحدود عمدًا: مهلة اكتشاف 75 ثانية وحد
خارجي صارم للـendpoint يرجع `partial` خلال 80 ثانية كحد أقصى حتى لو علّق
fetch أو store أو audit (الانتظارات محمية بـshield فلا ينتظر إلغاء thread
متزامن، ومهلة الجلب ميزانية كلية تشمل robots والتحويلات والجسم البطيء).
حتى 7 مصادر و24 صفحة و8 مرشّحات لكل مصدر، مهلة جلب 8 ثوانٍ، وتوازٍ حتى
4 مصادر مع حد طلبين متزامنين لكل host واحترام robots. المصدر البطيء يُسجَّل
ويتُجاوز، ومرشّحات المصادر الناجحة ترجع فورًا في `candidates` بعناوينها
وروابطها للمراجعة (في dry-run دون حفظ). التشغيل المجدول/CLI — بما فيه
dry-run المجدول — يحتفظ بالحدود الأكبر (25 مصدرًا/60 صفحة/25 مرشّحًا
افتراضيًا) ومهلة كلية 600 ثانية، فيفحص كل المصادر المفعّلة المستحقة
(13 حاليًا) في التشغيلة الواحدة. صفحات القوائم تُحجز أولًا لكل مصدر
مختار، وباقي ميزانية الصفحات يتقسم حصصًا عادلة لصفحات التفاصيل، فلا
تستهلك المصادر الأولى الحد كله وتتخطى الباقية دون فحص. الاختيار عند
بلوغ حد المصادر للأقدم فحصًا أولًا، ومحدود أيضًا بحد الصفحات فكل مصدر
مختار مضمون له صفحة قائمة (`sources_selected` لا يتجاوز `max_pages`)،
والمصادر المقطوعة بالحد تُسجَّل متخطاة بسببها وتبقى الأقدم فتُفحص في
التشغيلات التالية حتى تُغطى كل المصادر المفعّلة. داخل المصدر، عناصر
القائمة غير المعروفة بعد تتقدم على المعروفة في حد المرشّحات لكل مصدر
(والمعروفة تملأ الباقي لإعادة الاكتشاف)، فلا تحتكر نفس العناصر الحد
كل تشغيلة. المصدر الذي انتهت مهلته يُختم فحصه وتُحفظ سلسلة فشله حتى
بعد مهلة التشغيل، والمصدر الذي لم يُحاول أصلًا لا يُختم فيبقى أول
الدور. مرشّح جديد تثبت صفحة تفاصيله أن موعده انتهى يُفلتر ولا يُنشأ،
والمعروف سابقًا يُحدَّث إلى `expired`. تنبيه الفشل المتكرر (3+) يظهر
حتى لو تُخطي المصدر في هذه التشغيلة بحد أو عدم استحقاق، وفشل حفظ
حالة المصدر نفسه يُسجَّل خطأ مخزن في النتيجة بدل الصمت. ملحوظة نشر:
لو بيئة Azure مضبوطة
صراحة على `DISCOVERY_MAX_SOURCES=10` لازم تتحدث إلى 25 (أو تُحذف
ليسري الافتراضي الجديد) وإلا يبقى السقف القديم.

## الجدولة لاحقًا — Azure Container Apps Job (later)

لا تُنشئ الجدولة قبل تطبيق الهجرة وتجربة dry-run ثم `--write` يدويًا مرة
واحدة على الأقل. عند الجاهزية، أنشئ Job مجدولًا يستخدم نفس صورة الباك إند:

- **Command:** `python -m app.jobs.discover_opportunities --scheduled --write`
- **Schedule:** كل ساعة (`0 * * * *`)؛ التكرار الفعلي لكل مصدر ناجح
  تحكمه `frequency_hours`، فالتشغيل الزائد يتخطى المصادر غير المستحقة،
  أما المصدر الفاشل فيُعاد فحصه في التشغيلة التالية بعد ساعة بدل انتظار
  تكراره الكامل. أخطاء المصادر عربية مختصرة قابلة للعرض
  (`source_errors[].error_ar` و`error_summary` و`last_error`)، وتكرار
  الفشل 3 مرات متتالية يظهر تنبيهًا في `source_alerts` وبيانات التشغيل
  (`discovery_runs.metadata`) دون تغيير schema: سلسلة الفشل محفوظة في
  نص `last_error` الحالي. توصية schema لاحقة (لم تُنفذ): أعمدة
  `consecutive_failures` و`last_failure_at` و`next_check_at` في
  `discovery_sources`.
- **Scale:** نسخة واحدة كحد أقصى (`parallelism=1`, `replicaCompletionCount=1`)،
  موارد صغيرة (0.25 vCPU / 0.5 GiB مثل خدمة الـ API الحالية)، مهلة تنفيذ
  قصيرة (مثلًا 600 ثانية) وبدون إعادة محاولة عدوانية (`replicaRetryLimit=1`).
- **Env/secrets:** نفس أسرار خدمة الـ API من Azure secrets/Key Vault
  (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, اختياريًا `GEMINI_API_KEY`)
  ومتغيرات `DISCOVERY_*` غير السرية. لا تضع أي سر في الريبو أو في تعريف
  الـ Job كنص صريح.
- راقب `discovery_runs` (`status`, `errors`, `error_summary`) و
  `discovery_sources.last_error` بعد أول تشغيلات مجدولة.

Create the scheduled job only after the migration is applied and a manual
dry-run + one `--write` run look sane. One replica, small resources,
secrets from Azure secret store — never in the repo.

## سياسة المصادر وrobots — Source policy

- مصادر رسمية فقط يضيفها/يقرّها الأدمن في `discovery_sources`. لا feeds
  مخترعة: `parser_type` يكون `html` ما لم يوجد RSS/Atom/sitemap رسمي موثّق.
- الجلب **https فقط** ومقيّد بـ `allowed_domains` لكل مصدر (النطاق نفسه أو
  نطاقاته الفرعية)، وإعادة التوجيه تُعاد إعادة التحقق منها في كل خطوة.
- يُحترم `robots.txt` دائمًا (`DISCOVERY_RESPECT_ROBOTS=true`): المنع يُطاع،
  وغياب الملف (404) يعني لا قيود، وأي فشل آخر في جلبه يعني **عدم الجلب**
  (fail-closed). يعرّف النظام نفسه بـ `SUMM-Discovery/1.0`.
- حدود صارمة: مهلة لكل طلب، سقف لحجم الرد، سقف لعدد الصفحات والمصادر
  والمرشّحات لكل مصدر في التشغيل الواحد. خطأ مصدر واحد لا يوقف الباقي
  (النتيجة `partial`).
- قبل تفعيل أي مصدر جديد: افتح صفحته يدويًا، تأكد أنها صفحة قائمة
  إعلانات فعلية، راجع `robots.txt`، ثم شغّل dry-run بمصدر واحد وراجع
  المرشّحات قبل `--write`.

### تدقيق المصادر المحجوبة — 2026-12-18

لم يُعثر على RSS/Atom/sitemap رسمي موثّق لهذه الجهات، فلا تُخترع feeds.
حُدّثت روابط البذرة إلى صفحات قوائم رسمية تحقق منها يدويًا في هذا التاريخ،
مع بقاء فحص robots وقت الجلب هو الحكم (fail-closed):

| المصدر | الرابط الرسمي | ملاحظة |
|---|---|---|
| MCIT | `https://mcit.gov.eg/ar/Whats_New` | «الجديد في الوزارة» بدل الصفحة الرئيسية |
| EMYS | `https://www.emys.gov.eg/en/news?section=news_en` | قائمة أخبار بدل الرئيسية؛ 403 حي سابقًا يبقى خطأ صريحًا إن تكرر، بلا انتحال متصفح |
| Mahara-Tech | `https://maharatech.gov.eg/course/index.php?categoryid=254&lang=ar` | كل الكورسات بدل تصنيف جزئي |
| MOE | `https://moe.gov.eg/what-s-on/news` | قائمة الأخبار الرسمية الحالية؛ لا بديل feed موثّق |

أخطاء robots الآن تميّز بين «غير متاح» (مع سبب الجلب) و«محجوب بقاعدة»،
حتى يقرر الأدمن تعطيل مصدر يمنع الجلب الآلي بدل إعادة محاولات صامتة.
لا تجاوز لـrobots/CAPTCHA/login/paywall أبدًا.

## الاستخراج والثقة — Extraction rules

- **حتمي أولًا** (بدون أي تبعية جديدة): RSS/Atom/sitemap بـ XML، وHTML
  بـ `html.parser` (عناوين، روابط، meta description، نص).
- كلمات مفتاحية عربية/إنجليزية للصلة (منحة/مسابقة/تدريب/دورة/فتح باب
  التقديم…)؛ الروابط غير ذات الصلة تُتجاهل.
- **الموعد النهائي لا يُخترع**: يُستخرج فقط من تاريخ صريح بجوار عبارة موعد
  (آخر موعد/الموعد النهائي/التقديم حتى/deadline/apply by…) بصيغ ISO أو
  يوم/شهر/سنة أو أسماء شهور عربية/إنجليزية. تاريخ النشر ليس موعدًا نهائيًا.
- المرحلة/الصف/النظام/الشعبة/التصنيف/الاهتمامات من كلمات صريحة فقط وضمن
  تصنيف SUMM؛ الغامض أو غير المذكور يبقى فارغًا مع تحذير (`warnings`) وحالة
  `needs_review`. «السنة النهائية» لا تُحوَّل إلى سنة محددة بالتخمين.
- درجة الثقة (`confidence`) جمع شفاف موثّق في `evidence.confidence_parts`
  وبسقف 95 — التحقق البشري دائمًا مطلوب.
- نص التنقل (nav/header/footer/قوائم/تسجيل دخول/روابط ذات صلة) يُستبعد
  من الوصف والشروط والتصنيف. التصنيف والاهتمامات من العنوان أولًا ثم
  مطلع النص المنظّف فقط: «الحوسبة الكمية» علوم وليست لغات/ذكاءً اصطناعيًا
  تلقائيًا، و«Grant announcements» منحة وليست رياضة/ثقافة من قوائم
  الموقع. نواقص الحقول الأساسية ظاهرة في `missing_fields` ووسومها
  العربية `evidence.missing_fields_ar` وتحذيرات `missing_<field>`.
- عناوين Mahara-Tech/Moodle: تُجمّع كل روابط بطاقة الكورس ويُفضَّل اسم
  الكورس الحقيقي من عنوان البطاقة/الصورة على زر «استعراض الدورة التدريبية»،
  وإلا يُستخرج من `coursename`/h1/`og:title`/breadcrumb/`<title>` بعد تنظيف
  لواحق مثل `Course:` و`| Mahara-Tech`. العنوان العام غير المحلول يُعلَّم
  `generic_title_unresolved` ويُستبعد من مرشحات التشغيل بدل حفظ عنوان عديم
  الفائدة.
- أخبار الاختتام/تكريم الفائزين/الحفلات الختامية تُستبعد وتُخفّض ثقتها،
  ولا تنجو إلا بدعوة تقديم/تسجيل مفتوحة وموعد مستقبلي صريح معًا. أولوية
  الترتيب لدعوات التقديم والتسجيل والمنح والتدريب والمسابقات والكورسات
  ذات الموعد، والأخبار العامة الوزارية في آخر الأولوية.
- منع التكرار: داخل التشغيل نفسه أولًا بالرابط المُطبَّع ومعرّف الكورس
  والعنوان الحقيقي+الجهة، قبل العدّ، فلا تظهر تكرارات القائمة الواحدة في
  `candidates_found`/`duplicates` (تُحسب في `filtered_within_run`).
  ثم بصمة (`fingerprint`) من الرابط المُطبَّع + العنوان/الجهة/الموعد،
  إضافة إلى مطابقة الرابط أو العنوان+الجهة ضد المرشّحات والفرص الحالية
  (قراءة فقط). المكرر ضد بيانات سابقة يُحفظ بحالة `duplicate` مع دليل
  `duplicate_of`.
- المرشّح المرفوض/المعتمد **لا يُبعث من جديد**: إعادة اكتشافه تحدّث
  `last_seen_at` ودليل المشاهدة فقط.
- **Tombstones**: رفض مرشّح أو حذفه يكتب صفًا في
  `discovery_tombstones` (trigger في هجرة `202612190002`)، والاكتشاف
  يفحصها بالبصمة والرابط المُطبَّع والعنوان+الجهة قبل أي إدخال، فلا
  يعود الإعلان المرفوض كمرشّح جديد بعد حذفه من واجهة الأدمن. للسماح
  بعودته عمدًا: احذف صف الـtombstone أو ألغِ رفض المرشّح.
- حقول المرشّح للسعر/السن/الجنسية (`is_free` قابل للـnull = غير
  مؤكد بعد، `price_note`، `min_age`/`max_age`،
  `nationality_requirement`) أضافتها هجرة `202612190003`؛ طبّقها قبل
  أي Backend يكتب هذه الأعمدة. مرشّح `is_free=false` مدفوع ولا يُعتمد
  كفرصة SUMM، والمرشّح المعتمد يجب أن يحمل مرحلة وصفوفًا وموعدًا
  (قيد قاعدة بيانات).

### Gemini الاختياري — Optional Gemini

مع `DISCOVERY_GEMINI_ENABLED=true` ومفتاح خادم، تُثرى المرشّحات
`needs_review` فقط بسقف صارم لكل تشغيل
(`DISCOVERY_GEMINI_MAX_CANDIDATES`، الافتراضي 10) بطلب JSON مؤسَّس على
المقتطف؛ ما زاد عن السقف يبقى حتميًا كما هو دون أي استدعاء إضافي،
فلا تتجاوز تكلفة التشغيل الواحد هذا الحد.
تُتحقق القيم ضد قوائم التصنيف، ولا يُقبل موعد أو أهلية (مرحلة/صف/نظام/
شعبة) إلا إذا كانت صريحة أصلًا في المقتطف؛ العنوان/الجهة/الروابط/الوصف
لا تأتي من Gemini أبدًا. أي فشل يعود للمرشّح الحتمي كما هو، ويُوثَّق
المقبول/المرفوض في `evidence.gemini_*`.

## سير مراجعة الأدمن — Review workflow

1. شغّل dry-run وراجع المعاينة، ثم `--write` (أو `dry_run=false`).
2. راجع `opportunity_candidates` بحالة `needs_review` ثم `pending`:
   افتح `source_url`، تحقق من الموعد والأهلية الدقيقة (مرحلة/صف/نظام/
   شعبة) ورابط التقديم، وصحّح الحقول الناقصة يدويًا. انتبه لتحذيرات مثل
   `deadline_not_explicit` و`ambiguous_stage` و`possible_duplicate`.
3. عند الاعتماد: أنشئ الفرصة الحقيقية من نموذج إدارة الفرص الحالي
   (مسودة ثم نشر بقرارك)، وحدّث المرشّح إلى `approved` مع
   `approved_opportunity_id` و`reviewed_by/at` وملاحظاتك.
4. عند الرفض: `rejected` مع `review_notes` — يُكتب tombstone تلقائيًا
   ولن يعيده الاكتشاف لاحقًا حتى لو حُذف صف المرشّح.
5. `duplicate` و`expired` تبقى للتدقيق؛ لا تُنشر.

الطلاب لا يرون أيًا من هذا: الجداول الثلاثة للأدمن فقط عبر RLS، والفرص
المنشورة وحدها تصل للطالب ضمن عزل مرحلته/صفه/نظامه/شعبته كالمعتاد.

### بوابات Copilot — Copilot gates (2026-12-20)

1. **قبل Gemini:** بوابة كلمات/تاريخ صريحة (`pre_gemini_gate`) تتحكم
   في إنفاق Gemini فقط ولا تحذف المرشّح من مراجعة الأدمن. الصلة
   الضعيفة أو إعلان قديم بلا موعد مستقبلي/دعوة مفتوحة يبقى حتميًا،
   ويُحسب في `pre_gemini_filtered_keyword/date`.
2. **JSON صارم:** أي نص حول JSON أو مفتاح غير معروف أو نوع خاطئ أو
   قيمة خارج تصنيف SUMM أو موعد غير ISO يرفض الحمولة كلها ويبقي
   المرشّح الحتمي للمراجعة، ويُحسب في `gemini_invalid_json`.
3. **بعد Gemini:** فلترة حتمية (`post_gemini_filter`) للمرحلة والسنة
   والمسار والموعد؛ القيم غير المتسقة تُحذف، والموعد المنتهي يصبح
   `expired`، وكل نتيجة تبقى في قائمة الأدمن فقط. لا اعتماد ولا نشر
   تلقائي أبدًا.
4. **منع التكرار:** مفاتيح ثابتة (`stable_dedupe_keys`) في الأدلة لا
   تتغير عند إضافة الموعد أو رابط التقديم، وتُطابق ضد المرشّحات
   والفرص والـtombstones مع حماية الإصدارات السنوية الأحدث.
5. **القياس:** ملخص التشغيل و`discovery_runs.metadata` يسجلان بوابات
   ما قبل Gemini، وJSON غير الصالح، وحقول Gemini المقبولة/المرفوضة،
   ومطابقات المفتاح الثابت؛ قرارات الأدمن تبقى في
   `status/reviewed_by/reviewed_at/review_notes`.
