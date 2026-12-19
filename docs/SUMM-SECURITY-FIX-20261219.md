# SUMM — إصلاح أمان + نسخ احتياطي (تحضير فقط، لم يُنفَّذ على الحي)

- التاريخ: 2026-12-19. الحالة: **ملفات جاهزة للمراجعة، صفر تغيير على الإنتاج.**
  التنفيذ محتاج موافقة محمد الصريحة (استثناء من تجميد التغييرات) + نسخة
  احتياطية متحققة الأول.
- الملفات:
  - الهجرة (الأصل): `supabase/migrations/202612190011_security_hardening.sql`
    ونسخة مراجعة مطابقة في `docs/migrations/` (نفس الـ checksum).
  - التراجع: `docs/migrations/202612190011_security_hardening_rollback.sql`
  - النسخ الاحتياطي: `scripts/backup-supabase.sh` + القسم 4 تحت.
  - الخلفية الكاملة والتحليل: `SUMM-SECURITY-REMEDIATION.md` /
    `SUMM-SECURITY-REGISTER.csv` (في `your_files`).

## 1. الهجرة بتعمل إيه بالظبط (4 حاجات بس)

| # | التغيير | ليه | أثره على المستخدمين |
|---|---|---|---|
| A | حذف policy `avatars_public_read` من `storage.objects` + إضافة `avatars_select_own` (الطالب يشوف فولدره هو بس، أو الأدمن) | أي حد معاه anon key كان يقدر **يعدّد (list)** صور كل المستخدمين ويعرف UUIDs بتاعتهم | صفر: الـ bucket لسه `public=true` فصور البروفايل بروابطها الحالية شغالة (التنزيل العام مش بيعدي على RLS). الرفع/الاستبدال/الحذف لصورة الطالب نفسه شغالين لأن policy الملكية موجودة — دي سبب إضافة `avatars_select_own` بدل الحذف الصافي (الـ upsert محتاج يشوف الملف الحالي بتاعه) |
| B | سحب EXECUTE من `public/anon/authenticated` عن دوال الـ triggers: `prevent_locked_profile_change()`، `record_discovery_tombstone()`، `recompute_candidate_computed()` (تفضل لـ `service_role`) | كانت واخدة صلاحية تنفيذ افتراضية للكل، واتنين منهم SECURITY DEFINER وAdvisor معلّم عليهم | صفر: الـ triggers بتشتغل من غير ما المستخدم يكون عنده EXECUTE (نفس سابقة `set_updated_at()`) |
| C | تضييق دوال الأدمن `summ_admin_diagnostics(int,int)` و`summ_reconcile_university_apps(boolean)`: سحب من `authenticated`، تفضل `service_role` + SQL editor | أي مستخدم مسجل كان يقدر يناديها RPC (الحماية كانت بس فحص `is_admin()` جواها) | صفر: مفيش أي كود في frontend/backend بيناديها (اتأكد بـ grep). محمد بيشغّلها من SQL editor وده مش بيتأثر |
| D | سحب EXECUTE من `public/anon` عن دوال taxonomy: `summ_stage_grades/systems/tracks(text)`، `summ_taxonomy_valid(...)`، `summ_candidate_missing_fields(...)` | anon كان يقدر يناديها RPC من غير داعي | صفر — **وبقصد ما سحبناش من `authenticated`**: الدوال دي مربوطة بـ CHECK constraints على الفرص/المرشحين/التطبيقات وبـ trigger بيشتغل بصلاحيات المستخدم، فسحبها من authenticated كان هيكسر نشر/تعديل الفرص من حساب الأدمن |

**مش بيتلمس خالص:** `is_admin()` وأخواتها من دوال RLS (سحبها من
authenticated يكسر كل الـ policies)، `public_stats()` (anon مقصود)،
الدوال الحية غير الموجودة في الريبو (`assign_opportunity_to_profile` /
`get_or_create_profile` / `recalculate_opportunity_match`)، جدول
`org_settings`، أي بيانات، إعدادات الـ bucket، policies الكتابة على
الأفاتار. دول محتاجين قرار منفصل بعد مقارنة الحي بالريبو.

الهجرة **idempotent** (تتشغل مرتين بأمان)، و**atomic** (transaction
واحدة: لو حاجة فشلت مفيش حاجة بتتطبق)، وبتتخطى أي object مش موجود
بـ NOTICE بدل ما توقف الكل، وفي آخرها فحص ذاتي بيتأكد إن الحالة
النهائية هي المطلوبة بالظبط وإلا يلغي كل حاجة.

## 2. ترتيب التنفيذ (لما محمد يوافق)

1. **نسخة احتياطية + تحقق + تجربة استرجاع** (قسم 4). من غير الخطوة دي
   ما نكملش.
2. **مقارنة الحي بالريبو** (قراءة فقط): استعلامات الـ dump اللي في
   `SUMM-SECURITY-REMEDIATION.md` §2 + تصدير قائمة Advisor كاملة،
   والتأكد إن أسماء الدوال/policies الحية مطابقة للي الهجرة متوقعاه.
3. **التطبيق:** لصق محتوى `202612190011_security_hardening.sql` كله في
   Supabase SQL editor وتشغيله مرة واحدة. **بلاش `supabase db push`**
   في الخطوة دي عشان ما يطبقش أي migrations تانية معلقة بالمرة.
   النجاح = رسالة `SUMM 009: security hardening applied and verified`.
4. **فحوصات ما بعد التطبيق** (قسم 3).
5. إعادة فتح Advisor وتسجيل اللي اختفى واللي فضل (المتوقع يفضل:
   تحذيرات دوال RLS لـ authenticated، و`public_stats` لـ anon، والدوال
   الحية المجهولة لحد ما تتقرر — دي مش فشل).

## 3. فحوصات القبول (smoke tests)

- [ ] صورة بروفايل حالية بتظهر في التطبيق (رابط عام قديم).
- [ ] طالب يرفع صورة جديدة، يستبدلها (upsert)، ويمسحها — التلاتة ينجحوا.
- [ ] تعديل بروفايل عادي ينجح؛ محاولة تغيير مرحلة مقفولة تترفض
      (trigger `prevent_locked_profile_change` لسه شغال).
- [ ] الأدمن يعدّل مرشح اكتشاف → الحقول المحسوبة تتحدث
      (`recompute_candidate_computed`).
- [ ] الأدمن يرفض/يمسح مرشح → tombstone يتسجل
      (`record_discovery_tombstone`).
- [ ] الأدمن ينشر/يعدّل فرصة → CHECK constraints بتاعة taxonomy تعدي،
      وفرصة بمرحلة/صف غلط تترفض.
- [ ] `select public.summ_admin_diagnostics();` من SQL editor يشتغل.
- [ ] استعلامات التحقق اللي في آخر ملف الهجرة: anon مالوش EXECUTE على
      أي دالة من اللي اتسحبت، و`avatars_public_read` مش موجودة.
- [ ] (اختياري) نداء RPC بـ anon key على `summ_stage_grades` يرجع
      permission denied، و`public_stats` لسه شغال.

**التراجع:** لو أي فحص فشل بسبب الهجرة، شغّل
`docs/migrations/202612190011_security_hardening_rollback.sql` في SQL
editor — بيرجع الصلاحيات والـ policy لحالة ما قبل 009 بالظبط. خليك
عارف إنه بيعيد فتح تعداد الأفاتار مؤقتًا، فهو خطوة مؤقتة لحد إصلاح
السبب، مش حالة دائمة.

## 4. النسخ الاحتياطي والاسترجاع

الأداة: `scripts/backup-supabase.sh` (bash + `pg_dump`/`pg_restore`/`psql`).
ما بتطبعش أي connection string، وبترفض الاسترجاع على أي حاجة شبه
قاعدة الإنتاج.

### 4.1 أخذ نسخة

1. Supabase Dashboard → **Connect** → **Direct connection** (أو Session
   pooler). بلاش Transaction pooler (بورت 6543) مع `pg_dump` —
   السكربت بيرفضه أصلًا.
2. في terminal محلي (مش في شات، ومش commit):
   ```bash
   export SUPABASE_DB_URL='postgresql://postgres.<ref>:<password>@<host>:5432/postgres'
   scripts/backup-supabase.sh backup            # بيكتب في ./backups/
   scripts/backup-supabase.sh verify backups/summ-backup-<stamp>.dump
   ```
3. النسخة فيها schemas `public + auth + storage` — يعني **فيها
   password hashes بتاعة المستخدمين**: تتعامل كسر، تتخزن مشفرة/أوفلاين،
   وما تتبعتش في أي شات. `backups/` و`*.dump` بقوا في `.gitignore`.
4. **ملفات الصور نفسها مش في النسخة** (بس بياناتها الوصفية). نسخة
   ملفات bucket `avatars` لوحدها: من Dashboard → Storage تنزيل يدوي
   (عددها صغير في الـ pilot)، أو Supabase CLI
   (`supabase storage --help` للتأكد من الصيغة في نسختك) — وتتخزن
   جنب النسخة بنفس التاريخ.
5. شيّك كمان Dashboard → Database → Backups: لو الخطة فيها نسخ يومية/
   PITR فدي طبقة إضافية، والنسخة اليدوية دي هي اللي قبل أي migration
   خطرة تحديدًا.

### 4.2 التحقق من النسخة (قبل الاعتماد عليها)

```bash
scripts/backup-supabase.sh verify backups/summ-backup-<stamp>.dump
```
بيتأكد من الـ checksum، وإن الـ dump مقروء، وإن الجداول الأساسية
(`profiles`, `opportunities`, `opportunity_candidates`,
`university_apps`, `ministry_apps`) موجودة فيه. أي فشل = النسخة دي
مش صالحة، خد غيرها.

### 4.3 تجربة استرجاع (restore verify) — على scratch بس

```bash
export SUPABASE_DB_URL='...'          # للإنتاج، للمقارنة والحماية بس
export RESTORE_TEST_DB_URL='postgresql://.../<db-فيها-test-او-restore>'
CONFIRM_RESTORE_TEST=yes scripts/backup-supabase.sh restore-test backups/summ-backup-<stamp>.dump
```

- الهدف لازم يكون مشروع Supabase تجريبي منفصل أو Postgres محلي، واسم
  قاعدته فيه `test`/`restore`/`scratch` (أو localhost). السكربت بيرفض
  لو الـ host هو نفسه host الإنتاج.
- بيسترجع schema `public` وبيطبع عدد الصفوف في الجداول الأساسية +
  عدد الـ policies والدوال. قارن الأعداد بالإنتاج (Table editor أو
  `select count(*)`): تطابق = النسخة قابلة للاسترجاع فعلًا.
- على Postgres عادي ممكن تظهر أخطاء foreign keys رايحة لـ `auth.users`
  (مش مسترجعة في التجربة) — البيانات نفسها بتتحمل، والسكربت بيعدّ
  الأخطاء وبيعرضها بدل ما يخبيها.
- بعد التجربة **امسح الـ scratch** — فيه بيانات مستخدمين حقيقية.

### 4.4 استرجاع حقيقي عند كارثة (مخطط، مش مؤتمت)

1. مشروع Supabase جديد فاضي بنفس المنطقة.
2. استرجاع الـ dump (`pg_restore --no-owner` على الـ direct connection
   بتاع المشروع الجديد)، ثم مراجعة الـ roles/policies والـ Advisor.
3. رفع ملفات bucket `avatars` من نسختها المنفصلة.
4. تحديث env في Vercel/Azure (URL + keys الجداد) وإعادة النشر.
5. فحوصات قسم 3 + تسجيل دخول تجريبي قبل إعلان الرجوع.
الاسترجاع فوق الإنتاج نفسه مش خطوة في السكربت بقصد — ده قرار يدوي
بموافقة محمد وقتها.

### 4.5 إيقاع مقترح

- قبل أي migration على الحي: نسخة + verify (وrestore-test لو الهجرة
  كبيرة).
- أسبوعيًا أثناء الـ pilot: نسخة + verify، والاحتفاظ بآخر 4 نسخ
  مشفرة بره الجهاز.
