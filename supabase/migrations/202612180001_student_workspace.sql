-- SUMM student workspace: courses, deadlines, notes, reminders, and the
-- university-only applications directory, plus the stage-isolated ministry
-- applications directory.
--
-- Apply once in Supabase SQL Editor (or with `supabase db push`) AFTER
-- 202612170001_summ_foundation.sql. This migration is intentionally
-- defensive/idempotent where PostgreSQL allows it. It does not seed any
-- unverified university applications; ministry seed rows are published only
-- where eligibility/links were verified against official ministry pages.
--
-- Security model:
-- * Personal workspace rows are owner-only through RLS.
-- * Notification jobs/deliveries are readable by their owner; only the
--   backend service role creates/claims/updates them.
-- * University applications are visible only to an onboarded university
--   profile whose exact year, education system, and faculty/track match the
--   app eligibility arrays (an empty array means unrestricted within that
--   dimension). Admins can manage the directory through separate admin UI.
-- * Ministry applications each belong to exactly one stage and are visible
--   only to an onboarded profile in that stage whose exact grade, education
--   system, and track (where the stage has one) match. Empty arrays mean
--   unrestricted only within that row's stage.
-- * Site settings (the editable header and footer) are publicly readable so
--   signed-out visitors see the same header/footer; only admins may write them.
-- * Opportunity discovery tables (sources/runs/candidates) are admin-only;
--   candidates are a review queue and are never auto-published.

begin;

create extension if not exists pgcrypto;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create table if not exists public.courses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 160),
  provider text check (provider is null or char_length(provider) <= 160),
  course_url text check (course_url is null or course_url ~* '^https?://'),
  goal text check (goal is null or char_length(goal) <= 500),
  status text not null default 'active'
    check (status in ('active', 'paused', 'completed', 'archived')),
  starts_on date,
  ends_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint courses_date_order check (starts_on is null or ends_on is null or ends_on >= starts_on),
  unique (id, user_id)
);

create table if not exists public.course_tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  course_id uuid,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  description text check (description is null or char_length(description) <= 2000),
  task_url text check (task_url is null or task_url ~* '^https?://'),
  due_at timestamptz not null,
  status text not null default 'pending'
    check (status in ('pending', 'in_progress', 'completed', 'cancelled')),
  priority text not null default 'normal'
    check (priority in ('low', 'normal', 'high', 'urgent')),
  estimated_minutes integer check (estimated_minutes is null or estimated_minutes between 1 and 10080),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint course_tasks_course_owner_fk
    foreign key (course_id, user_id) references public.courses(id, user_id) on delete cascade,
  constraint course_tasks_completed_at check (
    (status = 'completed' and completed_at is not null)
    or (status <> 'completed' and completed_at is null)
  ),
  unique (id, user_id)
);

create table if not exists public.notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  course_id uuid,
  course_task_id uuid,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  body text not null default '' check (char_length(body) <= 20000),
  is_pinned boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint notes_course_owner_fk
    foreign key (course_id, user_id) references public.courses(id, user_id) on delete cascade,
  constraint notes_task_owner_fk
    foreign key (course_task_id, user_id) references public.course_tasks(id, user_id) on delete cascade
);

create table if not exists public.study_reminder_preferences (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  timezone text not null default 'Africa/Cairo'
    check (char_length(timezone) between 1 and 80),
  reminder_mode text not null default 'hours_before'
    check (reminder_mode in ('hours_before', 'study_time', 'both')),
  remind_hours_before integer not null default 24
    check (remind_hours_before between 0 and 720),
  study_time time,
  quiet_hours_start time,
  quiet_hours_end time,
  whatsapp_enabled boolean not null default false,
  daily_digest_enabled boolean not null default false,
  daily_digest_time time,
  -- Updated by the WhatsApp webhook integration when the user messages SUMM.
  -- The scheduler uses it to choose free-form text inside Meta's 24-hour
  -- customer-service window and an approved template outside it.
  whatsapp_last_inbound_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint study_preferences_study_time_required check (
    reminder_mode = 'hours_before' or study_time is not null
  ),
  constraint study_preferences_quiet_hours_pair check (
    (quiet_hours_start is null and quiet_hours_end is null)
    or (quiet_hours_start is not null and quiet_hours_end is not null and quiet_hours_start <> quiet_hours_end)
  ),
  constraint study_preferences_digest_time_required check (
    not daily_digest_enabled or daily_digest_time is not null
  )
);

create table if not exists public.notification_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  course_task_id uuid,
  channel text not null default 'whatsapp' check (channel in ('whatsapp', 'web', 'email')),
  trigger_kind text not null check (trigger_kind in ('hours_before', 'study_time', 'daily_digest', 'manual')),
  scheduled_for timestamptz not null,
  status text not null default 'queued'
    check (status in ('queued', 'processing', 'sent', 'failed', 'cancelled', 'skipped')),
  idempotency_key text not null unique check (char_length(idempotency_key) between 1 and 300),
  payload jsonb not null default '{}'::jsonb check (jsonb_typeof(payload) = 'object'),
  attempts integer not null default 0 check (attempts >= 0),
  locked_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint notification_jobs_task_owner_fk
    foreign key (course_task_id, user_id) references public.course_tasks(id, user_id) on delete cascade
);

create table if not exists public.notification_deliveries (
  id uuid primary key default gen_random_uuid(),
  notification_job_id uuid not null references public.notification_jobs(id) on delete cascade,
  provider text not null default 'meta_whatsapp',
  provider_message_id text unique,
  status text not null default 'queued'
    check (status in ('queued', 'sent', 'delivered', 'read', 'failed')),
  request_payload jsonb not null default '{}'::jsonb check (jsonb_typeof(request_payload) = 'object'),
  response_payload jsonb check (response_payload is null or jsonb_typeof(response_payload) = 'object'),
  error_code text,
  error_message text,
  sent_at timestamptz,
  delivered_at timestamptz,
  read_at timestamptz,
  failed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.university_apps (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  name text not null check (char_length(btrim(name)) between 1 and 160),
  provider text check (provider is null or char_length(provider) <= 160),
  summary text not null check (char_length(btrim(summary)) between 1 and 500),
  description text check (description is null or char_length(description) <= 5000),
  category text not null default 'student_service'
    check (char_length(category) between 1 and 80),
  logo_url text check (logo_url is null or logo_url ~* '^https?://'),
  website_url text check (website_url is null or website_url ~* '^https?://'),
  registration_url text check (registration_url is null or registration_url ~* '^https?://'),
  android_url text check (android_url is null or android_url ~* '^https?://'),
  ios_url text check (ios_url is null or ios_url ~* '^https?://'),
  pricing_model text not null default 'free'
    check (pricing_model in ('free', 'freemium', 'paid', 'student_discount', 'unknown')),
  price_note text check (price_note is null or char_length(price_note) <= 500),
  -- Eligibility is deliberately array-based so the product can later widen
  -- the directory without a schema change. Empty = unrestricted within the
  -- university stage for that dimension; the default UI/RLS still require an
  -- exact match whenever values are present.
  university_years text[] not null default '{}',
  faculties text[] not null default '{}',
  education_systems text[] not null default '{}',
  registration_steps jsonb not null default '[]'::jsonb
    check (jsonb_typeof(registration_steps) = 'array'),
  requirements text[] not null default '{}',
  source_url text check (source_url is null or source_url ~* '^https?://'),
  verified boolean not null default false,
  last_verified_at timestamptz,
  status text not null default 'draft'
    check (status in ('draft', 'published', 'archived')),
  sort_order integer not null default 0,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint university_apps_has_link check (
    website_url is not null or registration_url is not null
    or android_url is not null or ios_url is not null
  ),
  constraint university_apps_verified_source check (
    not verified or (source_url is not null and last_verified_at is not null)
  )
);

create table if not exists public.saved_university_apps (
  user_id uuid not null references public.profiles(id) on delete cascade,
  university_app_id uuid not null references public.university_apps(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, university_app_id)
);


-- Ministry applications directory. Each row belongs to exactly one SUMM
-- stage. Separate rows are used when an initiative spans youth and
-- secondary, so an empty eligibility dimension can only mean "all values
-- within this row's stage" and can never expose another stage.
create table if not exists public.ministry_apps (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  ministry_code text not null check (
    ministry_code in (
      'education', 'higher_education', 'communications', 'youth_sports',
      'health', 'manpower', 'culture', 'other_government'
    )
  ),
  name_ar text not null check (char_length(btrim(name_ar)) between 1 and 160),
  name_en text check (name_en is null or char_length(name_en) <= 160),
  provider_ar text check (provider_ar is null or char_length(provider_ar) <= 160),
  provider_en text check (provider_en is null or char_length(provider_en) <= 160),
  summary_ar text not null check (char_length(btrim(summary_ar)) between 1 and 500),
  summary_en text check (summary_en is null or char_length(summary_en) <= 500),
  description_ar text check (description_ar is null or char_length(description_ar) <= 5000),
  description_en text check (description_en is null or char_length(description_en) <= 5000),
  category text not null default 'student_service' check (
    category in (
      'learning', 'student_service', 'admissions', 'training',
      'government_service', 'youth_programs', 'research', 'career', 'other'
    )
  ),
  logo_url text check (logo_url is null or logo_url ~* '^https?://'),
  website_url text check (website_url is null or website_url ~* '^https?://'),
  registration_url text check (registration_url is null or registration_url ~* '^https?://'),
  android_url text check (android_url is null or android_url ~* '^https?://'),
  ios_url text check (ios_url is null or ios_url ~* '^https?://'),
  pricing_model text not null default 'unknown'
    check (pricing_model in ('free', 'freemium', 'paid', 'student_discount', 'unknown')),
  price_note_ar text check (price_note_ar is null or char_length(price_note_ar) <= 500),
  price_note_en text check (price_note_en is null or char_length(price_note_en) <= 500),
  stage text not null check (stage in ('youth', 'secondary', 'university')),
  grades text[] not null default '{}',
  education_systems text[] not null default '{}',
  tracks text[] not null default '{}',
  registration_steps_ar jsonb not null default '[]'::jsonb
    check (jsonb_typeof(registration_steps_ar) = 'array'),
  registration_steps_en jsonb not null default '[]'::jsonb
    check (jsonb_typeof(registration_steps_en) = 'array'),
  requirements_ar text[] not null default '{}',
  requirements_en text[] not null default '{}',
  source_url text check (source_url is null or source_url ~* '^https?://'),
  verified boolean not null default false,
  last_verified_at timestamptz,
  status text not null default 'draft'
    check (status in ('draft', 'published', 'archived')),
  sort_order integer not null default 0,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ministry_apps_has_link check (
    website_url is not null or registration_url is not null
    or android_url is not null or ios_url is not null
  ),
  constraint ministry_apps_verified_source check (
    not verified or (source_url is not null and last_verified_at is not null)
  ),
  constraint ministry_apps_published_verified check (
    status <> 'published'
    or (verified and source_url is not null and last_verified_at is not null)
  ),
  constraint ministry_apps_youth_has_no_track check (
    stage <> 'youth' or cardinality(tracks) = 0
  )
);

create table if not exists public.saved_ministry_apps (
  user_id uuid not null references public.profiles(id) on delete cascade,
  ministry_app_id uuid not null references public.ministry_apps(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, ministry_app_id)
);

-- Published seed verified against official ministry pages on 2026-12-18.
-- Registration for DEMI/DECI/Tansik is periodic; copy deliberately does not
-- claim that a cohort/phase is currently open and does not invent deadlines.
insert into public.ministry_apps (
  slug, ministry_code, name_ar, name_en, provider_ar, provider_en,
  summary_ar, summary_en, description_ar, description_en, category,
  website_url, registration_url, pricing_model, price_note_ar, price_note_en,
  stage, grades, education_systems, tracks,
  registration_steps_ar, registration_steps_en, requirements_ar, requirements_en,
  source_url, verified, last_verified_at, status, sort_order
) values
(
  'moe-elearning-youth', 'education',
  'المواد التعليمية والتدريبية للتربية والتعليم',
  'Ministry of Education learning and training materials',
  'وزارة التربية والتعليم والتعليم الفني',
  'Ministry of Education and Technical Education',
  'مواد تعليمية وتدريبية رسمية في مواد الدراسة من الصف الرابع الابتدائي حتى الثالث الإعدادي في هذا العرض.',
  'Official learning and training materials from primary grade 4 through preparatory grade 3 in this view.',
  'أعلنت الوزارة إتاحة محتوى تعليمي يشرح المفاهيم الأساسية ويتضمن أسئلة للتدريب والتقييم الذاتي.',
  'The ministry announced learning content explaining core concepts, with questions for practice and self-assessment.',
  'learning',
  'https://moe.gov.eg/ar/elearningenterypage/e-learning',
  'https://moe.gov.eg/ar/elearningenterypage/e-learning',
  'free', 'المواد التعليمية والتدريبية معلنة للإتاحة عبر موقع الوزارة.',
  'The learning and training materials are announced as available through the ministry website.',
  'youth',
  array['primary_4','primary_5','primary_6','preparatory_1','preparatory_2','preparatory_3'],
  array['government_arabic','official_languages','distinguished_official_languages','private_arabic','private_languages','national_arabic','national_languages','egyptian_japanese'],
  '{}',
  '["افتح رابط المواد التعليمية الرسمي", "اختر صفك الدراسي", "اختر المادة والوحدة المطلوبة"]'::jsonb,
  '["Open the official learning-materials link", "Choose your grade", "Choose the subject and unit you need"]'::jsonb,
  array['لا توجد متطلبات تسجيل مذكورة في إعلان الوزارة'],
  array['No registration requirements are stated in the ministry announcement'],
  'https://moe.gov.eg/en/what-s-on/news/on-its-website/',
  true, '2026-12-18T12:00:00Z', 'published', 10
),
(
  'digital-egypt-marvels-youth', 'communications',
  'مبادرة براعم مصر الرقمية', 'Digital Egypt Marvels Initiative',
  'وزارة الاتصالات وتكنولوجيا المعلومات',
  'Ministry of Communications and Information Technology',
  'برنامج ممول بالكامل لتعريف طلاب الصفوف الرابع والخامس والسادس الابتدائي بعالم تكنولوجيا المعلومات.',
  'A fully funded program introducing primary grades 4–6 to information technology.',
  'يشمل طلاب المدارس الحكومية والخاصة والتجريبية والأزهرية والدولية في جميع المحافظات. التسجيل دوري حسب إعلانات المبادرة، فتابع الصفحة الرسمية قبل التقديم.',
  'It covers public, private, experimental, Azharite, and international schools in all governorates. Registration is periodic; check official announcements before applying.',
  'training',
  'https://mcit.gov.eg/ar/Human_Capacity/MCIT/Digital_Egypt_Marvels_Initiative',
  null,
  'free', 'برنامج ممول بالكامل حسب صفحة وزارة الاتصالات.',
  'Fully funded according to the MCIT page.',
  'youth',
  array['primary_4','primary_5','primary_6'],
  '{}', '{}',
  '["تابع إعلانات التسجيل على صفحة المبادرة الرسمية", "عند فتح باب التقديم، سجّل من الرابط المعلن في الإعلان الرسمي", "جهّز المستندات المطلوبة قبل إرسال الطلب"]'::jsonb,
  '["Follow registration announcements on the official initiative page", "When applications open, register through the link in the official announcement", "Prepare the required documents before submitting"]'::jsonb,
  array['جنسية مصرية وعمر من 9 إلى 11 سنة', 'مقيد بالصف الرابع أو الخامس أو السادس الابتدائي في مدرسة داخل مصر', 'حساب على office365.emis.gov.eg، ويُعفى طلاب المدارس الأزهرية', 'شهادة ميلاد مميكنة', 'بيان نجاح رسمي مختوم ومعتمد', 'خطاب قيد مختوم ومعتمد وموجه لوزارة الاتصالات', 'صورة بطاقة الرقم القومي لولي الأمر وجهان', 'إقرار موقع من ولي الأمر مع صورة شخصية 4×6 بخلفية بيضاء'],
  array['Egyptian nationality and age 9–11', 'Enrolled in primary grade 4, 5, or 6 at a school in Egypt', 'An office365.emis.gov.eg account; Azharite school students are exempt', 'Computerized birth certificate', 'Stamped official academic success statement', 'Stamped enrollment letter addressed to MCIT', 'Front and back of the parent/guardian national ID', 'Signed parental consent with a 4×6 photo on a white background'],
  'https://mcit.gov.eg/ar/Human_Capacity/MCIT/Digital_Egypt_Marvels_Initiative',
  true, '2026-12-18T12:00:00Z', 'published', 20
),
(
  'digital-egypt-cubs-youth', 'communications',
  'مبادرة أشبال مصر الرقمية', 'Digital Egypt Cubs Initiative',
  'وزارة الاتصالات وتكنولوجيا المعلومات',
  'Ministry of Communications and Information Technology',
  'منحة دراسية مجانية لتنمية مهارات تكنولوجيا المعلومات، وتظهر هنا لطلاب الصفوف الإعدادية فقط.',
  'A free scholarship developing IT skills; shown here only for preparatory grades.',
  'تضم برامج أساسية وصيفية وتعلمًا ذاتيًا، مع مستويات تدريبية ومسارات تقنية ومهارات شخصية وقيادية. التسجيل دوري حسب إعلانات المبادرة.',
  'It includes core, summer, and self-learning programs with progressive technical tracks and personal/leadership skills. Registration is periodic.',
  'training',
  'https://deci.gov.eg/', 'https://deci.gov.eg/',
  'free', 'منحة دراسية مجانية بالكامل حسب صفحة وزارة الاتصالات.',
  'A fully free scholarship according to the MCIT page.',
  'youth',
  array['preparatory_1','preparatory_2','preparatory_3'],
  array['government_arabic','official_languages','distinguished_official_languages','private_arabic','private_languages','national_arabic','national_languages','egyptian_japanese','nile_schools','government_international_ips','government_international_eis','ig','american','ib','french','german','italian','canadian_other_international'],
  '{}',
  '["افتح موقع المبادرة الرسمي", "راجع شروط الدفعة أو البرنامج المعلن", "سجّل عند فتح باب التقديم من موقع المبادرة"]'::jsonb,
  '["Open the official initiative website", "Review the announced cohort/program conditions", "Register on the initiative website when applications open"]'::jsonb,
  array['جنسية مصرية وعمر من 12 إلى 17 سنة', 'مقيد بمدرسة حكومية أو خاصة أو تجريبية أو دولية داخل مصر', 'مجموع لا يقل عن 90% في الرياضيات والعلوم واللغة الإنجليزية', 'مهارات أساسية في استخدام الحاسب والقدرة على التعلم الإلكتروني'],
  array['Egyptian nationality and age 12–17', 'Enrolled in a public, private, experimental, or international school in Egypt', 'At least 90% across mathematics, science, and English', 'Basic computer skills and ability to learn online'],
  'https://mcit.gov.eg/ar/Human_Capacity/MCIT/Digital_Egypt_Cubs_Initiative',
  true, '2026-12-18T12:00:00Z', 'published', 30
),
(
  'moe-elearning-secondary', 'education',
  'المواد التعليمية والتدريبية للثانوي',
  'Secondary learning and training materials',
  'وزارة التربية والتعليم والتعليم الفني',
  'Ministry of Education and Technical Education',
  'مواد تعليمية وتدريبية رسمية في مواد الدراسة للمرحلة الثانوية.',
  'Official learning and training materials for secondary-school subjects.',
  'أعلنت الوزارة إتاحة محتوى يشرح المفاهيم الأساسية ويتضمن أسئلة للتدريب والتقييم الذاتي حتى الصف الثالث الثانوي.',
  'The ministry announced content explaining core concepts, with practice and self-assessment questions through secondary grade 3.',
  'learning',
  'https://moe.gov.eg/ar/elearningenterypage/e-learning',
  'https://moe.gov.eg/ar/elearningenterypage/e-learning',
  'free', 'المواد التعليمية والتدريبية معلنة للإتاحة عبر موقع الوزارة.',
  'The learning and training materials are announced as available through the ministry website.',
  'secondary', '{}',
  array['general','egyptian_baccalaureate'], '{}',
  '["افتح رابط المواد التعليمية الرسمي", "اختر صفك الدراسي", "اختر المادة والوحدة المطلوبة"]'::jsonb,
  '["Open the official learning-materials link", "Choose your grade", "Choose the subject and unit you need"]'::jsonb,
  array['لا توجد متطلبات تسجيل مذكورة في إعلان الوزارة'],
  array['No registration requirements are stated in the ministry announcement'],
  'https://moe.gov.eg/en/what-s-on/news/on-its-website/',
  true, '2026-12-18T12:00:00Z', 'published', 10
),
(
  'moe-student-books-secondary', 'education',
  'مناهج وكتب المرحلة الثانوية', 'Secondary curricula and student books',
  'وزارة التربية والتعليم والتعليم الفني',
  'Ministry of Education and Technical Education',
  'الموقع الرسمي الذي أعلنت الوزارة إتاحة كافة مناهج المواد الدراسية للمرحلة الثانوية من خلاله.',
  'The official site through which the ministry announced all secondary-school subject curricula.',
  null, null,
  'learning',
  'https://studentbooks.moe.gov.eg/', 'https://studentbooks.moe.gov.eg/',
  'unknown', null, null,
  'secondary', '{}',
  array['general','egyptian_baccalaureate'], '{}',
  '["افتح موقع المناهج الرسمي", "اختر صفك ونظامك الدراسي", "اختر المادة المطلوبة"]'::jsonb,
  '["Open the official curricula site", "Choose your grade and education system", "Choose the subject you need"]'::jsonb,
  array['لا توجد متطلبات تسجيل مذكورة في إعلان الوزارة'],
  array['No registration requirements are stated in the ministry announcement'],
  'https://moe.gov.eg/ar/what-s-on/news/9-9-25/',
  true, '2026-12-18T12:00:00Z', 'published', 20
),
(
  'digital-egypt-cubs-secondary', 'communications',
  'مبادرة أشبال مصر الرقمية', 'Digital Egypt Cubs Initiative',
  'وزارة الاتصالات وتكنولوجيا المعلومات',
  'Ministry of Communications and Information Technology',
  'منحة دراسية مجانية لتنمية مهارات تكنولوجيا المعلومات، وتظهر هنا للصفين الأول والثاني الثانوي فقط.',
  'A free scholarship developing IT skills; shown here only for secondary grades 1–2.',
  'تضم برامج أساسية وصيفية وتعلمًا ذاتيًا، مع مستويات تدريبية ومسارات تقنية ومهارات شخصية وقيادية. التسجيل دوري حسب إعلانات المبادرة.',
  'It includes core, summer, and self-learning programs with progressive technical tracks and personal/leadership skills. Registration is periodic.',
  'training',
  'https://deci.gov.eg/', 'https://deci.gov.eg/',
  'free', 'منحة دراسية مجانية بالكامل حسب صفحة وزارة الاتصالات.',
  'A fully free scholarship according to the MCIT page.',
  'secondary',
  array['secondary_1','secondary_2'],
  array['general','egyptian_baccalaureate','stem','international','nile_schools'],
  '{}',
  '["افتح موقع المبادرة الرسمي", "راجع شروط الدفعة أو البرنامج المعلن", "سجّل عند فتح باب التقديم من موقع المبادرة"]'::jsonb,
  '["Open the official initiative website", "Review the announced cohort/program conditions", "Register on the initiative website when applications open"]'::jsonb,
  array['جنسية مصرية وعمر من 12 إلى 17 سنة', 'مقيد بمدرسة حكومية أو خاصة أو تجريبية أو دولية داخل مصر', 'مجموع لا يقل عن 90% في الرياضيات والعلوم واللغة الإنجليزية', 'مهارات أساسية في استخدام الحاسب والقدرة على التعلم الإلكتروني'],
  array['Egyptian nationality and age 12–17', 'Enrolled in a public, private, experimental, or international school in Egypt', 'At least 90% across mathematics, science, and English', 'Basic computer skills and ability to learn online'],
  'https://mcit.gov.eg/ar/Human_Capacity/MCIT/Digital_Egypt_Cubs_Initiative',
  true, '2026-12-18T12:00:00Z', 'published', 30
),
(
  'university-admissions-tansik-secondary', 'higher_education',
  'التنسيق الإلكتروني للقبول بالجامعات والمعاهد',
  'Electronic university and institute admissions',
  'وزارة التعليم العالي والبحث العلمي — مكتب التنسيق',
  'Ministry of Higher Education and Scientific Research — Admissions Office',
  'الموقع الرسمي لتنسيق القبول بالجامعات الحكومية والمعاهد وتسجيل الرغبات في المراحل المعلنة.',
  'The official admissions site for public universities and institutes and for recording preferences during announced phases.',
  'يتم التنسيق إلكترونيًا لشهادة الثانوية العامة المصرية والشهادات المعادلة ومدارس المتفوقين والشهادات الفنية، عبر مراحل تعلن رسميًا. لا تسجل خارج المرحلة المعلنة لشهادتك.',
  'Admissions are electronic for the Egyptian general secondary certificate, equivalent certificates, STEM schools, and technical certificates, in officially announced phases. Do not register outside the phase announced for your certificate.',
  'admissions',
  'https://tansik.digital.gov.eg/', 'https://tansik.digital.gov.eg/',
  'unknown', null, null,
  'secondary',
  array['secondary_3'],
  array['general','stem','technical','international'],
  '{}',
  '["تابع بيان مكتب التنسيق لمعرفة مرحلة شهادتك", "افتح موقع التنسيق الرسمي عند فتح مرحلتك", "سجّل رغباتك بدقة وراجعها قبل الحفظ النهائي"]'::jsonb,
  '["Follow Admissions Office announcements for your certificate phase", "Open the official admissions site when your phase opens", "Record and carefully review your preferences before final submission"]'::jsonb,
  array['شهادة ثانوية عامة مصرية أو معادلة أو STEM أو فنية ضمن الفئات المعلنة', 'الالتزام بمرحلة التنسيق المعلنة رسميًا لشهادتك'],
  array['An Egyptian general secondary, equivalent, STEM, or technical certificate within the announced categories', 'Register only in the officially announced phase for your certificate'],
  'https://mohesr.gov.eg/ar/allnews/%D8%A7%D9%84%D8%AA%D8%B9%D9%84%D9%8A%D9%85-%D8%A7%D9%84%D8%B9%D8%A7%D9%84%D9%8A-%D8%AA%D9%86%D8%B4%D8%B1-%D8%AF%D9%84%D9%8A%D9%84%D9%8B%D8%A7-%D8%AA%D9%88%D8%B6%D9%8A%D8%AD%D9%8A%D9%8B%D8%A7-%D9%84%D9%84%D8%AA%D8%B9%D8%A7%D9%85%D9%84-%D9%85%D8%B9-%D8%A7%D9%84%D8%A3%D8%AE%D8%B7%D8%A7%D8%A1-%D8%A7%D9%84%D8%B4%D8%A7%D8%A6%D8%B9%D8%A9-%D9%81%D9%8A-%D8%A7%D9%84%D8%AA%D9%86%D8%B3%D9%8A%D9%82-%D8%A7%D9%84%D8%A5%D9%84%D9%83%D8%AA%D8%B1%D9%88%D9%86%D9%8A',
  true, '2026-12-18T12:00:00Z', 'published', 40
),
(
  'youth-sports-portal-secondary', 'youth_sports',
  'بوابة اشترك — وزارة الشباب والرياضة', 'Youth and Sports “Subscribe” portal',
  'وزارة الشباب والرياضة', 'Ministry of Youth and Sports',
  'بوابة الخدمات والبرامج المنشورة للتسجيل من وزارة الشباب والرياضة.',
  'The Ministry of Youth and Sports portal for published services and programs open for registration.',
  'لكل برنامج أو خدمة شروطها الخاصة؛ راجع صفحة البرنامج قبل التسجيل ولا تعتبر ظهور البوابة هنا قبولًا تلقائيًا في أي برنامج.',
  'Each program or service has its own conditions; review its page before registering. Listing this portal does not guarantee acceptance into any program.',
  'youth_programs',
  'https://www.emys.gov.eg/ar/services', 'https://apps.emys.gov.eg/youth/',
  'unknown', null, null,
  'secondary', '{}', '{}', '{}',
  '["افتح بوابة اشترك الرسمية", "اختر البرنامج أو الخدمة المناسبة", "راجع الشروط ثم أكمل التسجيل من صفحة البرنامج"]'::jsonb,
  '["Open the official Subscribe portal", "Choose the suitable program or service", "Review its conditions, then complete registration on the program page"]'::jsonb,
  array['تختلف المتطلبات حسب البرنامج أو الخدمة المختارة'],
  array['Requirements vary by the selected program or service'],
  'https://www.emys.gov.eg/ar/services',
  true, '2026-12-18T12:00:00Z', 'published', 50
),
(
  'microsoft-365-egyptian-universities', 'higher_education',
  'خدمات Microsoft 365 للجامعات المصرية',
  'Microsoft 365 services for Egyptian universities',
  'وزارة التعليم العالي والبحث العلمي',
  'Ministry of Higher Education and Scientific Research',
  'صفحة الوزارة لتفعيل البريد الجامعي والاستفادة من خدمات Microsoft المقدمة لطلاب الجامعات المصرية.',
  'The ministry page for activating university email and using Microsoft services provided to Egyptian university students.',
  'توضح الصفحة أن تفعيل البريد الجامعي يتم بالتواصل مع إدارة تكنولوجيا المعلومات بالكلية.',
  'The page states that university email activation is handled through the faculty IT administration.',
  'student_service',
  'https://edu365.mohesr.gov.eg/index-ar.html', null,
  'unknown', null, null,
  'university',
  array['year_1','year_2','year_3','year_4','year_5','year_6'],
  array['public_university','private_university','national_university','technological_university','azhar_university','foreign_branch'],
  '{}',
  '["افتح صفحة خدمات Microsoft 365 الرسمية", "تواصل مع إدارة تكنولوجيا المعلومات بكليتك لتفعيل بريدك الجامعي", "بعد التفعيل سجّل دخولك بخدمات Microsoft بحسابك الجامعي"]'::jsonb,
  '["Open the official Microsoft 365 services page", "Contact your faculty IT administration to activate your university email", "After activation, sign in to Microsoft services with your university account"]'::jsonb,
  array['طالب مقيد بجامعة مصرية', 'تفعيل البريد الجامعي من إدارة تكنولوجيا المعلومات بالكلية'],
  array['Enrolled at an Egyptian university', 'University email activation through the faculty IT administration'],
  'https://edu365.mohesr.gov.eg/index-ar.html',
  true, '2026-12-18T12:00:00Z', 'published', 10
),
(
  'mahara-tech-university', 'communications',
  'منصة مهارة-تك', 'Mahara-Tech platform',
  'وزارة الاتصالات وتكنولوجيا المعلومات — معهد تكنولوجيا المعلومات',
  'Ministry of Communications and Information Technology — Information Technology Institute',
  'منصة تعليمية لبرامج تدريبية في تكنولوجيا المعلومات لدعم الشباب في بدء حياتهم المهنية.',
  'A learning platform offering IT training programs that support young people starting technology careers.',
  'توفر دورات بالعربية والإنجليزية ودورات بلغة الإشارة، وبرامج للتعلم المستمر والعمل الحر.',
  'It offers courses in Arabic and English, sign-language courses, and programs for continuous learning and freelancing.',
  'training',
  'https://maharatech.gov.eg/', 'https://maharatech.gov.eg/',
  'unknown', null, null,
  'university', '{}', '{}', '{}',
  '["افتح منصة مهارة-تك الرسمية", "تصفح البرامج التدريبية المناسبة لهدفك", "سجّل في البرنامج المختار من المنصة وراجع شروطه"]'::jsonb,
  '["Open the official Mahara-Tech platform", "Browse training programs matching your goal", "Register for the selected program on the platform and review its conditions"]'::jsonb,
  array['اهتمام بمجال تكنولوجيا المعلومات', 'مراجعة شروط كل برنامج قبل التسجيل'],
  array['Interest in information technology', 'Review each program’s conditions before registering'],
  'https://mcit.gov.eg/ar/Human_Capacity/ITI/Mahara_Tech',
  true, '2026-12-18T12:00:00Z', 'published', 20
),
(
  'digital-egypt-university', 'communications',
  'منصة مصر الرقمية', 'Digital Egypt platform',
  'وزارة الاتصالات وتكنولوجيا المعلومات',
  'Ministry of Communications and Information Technology',
  'موقع وتطبيق لتسهيل وصول المواطنين إلى الخدمات الحكومية الرقمية.',
  'A website and mobile app facilitating citizen access to digital government services.',
  'إنشاء الحساب مجاني، وبعض الخدمات مجانية وأخرى لها رسوم تختلف حسب الخدمة وتظهر في الشروط والأحكام قبل بدء الطلب.',
  'Account creation is free. Some services are free and others charge fees that vary by service and are shown in the terms before starting a request.',
  'government_service',
  'https://digital.gov.eg/', 'https://digital.gov.eg/',
  'freemium',
  'إنشاء الحساب مجاني؛ رسوم الخدمات تختلف حسب الخدمة.',
  'Account creation is free; service fees vary by service.',
  'university', '{}', '{}', '{}',
  '["افتح منصة مصر الرقمية الرسمية", "أنشئ حسابك أو سجّل دخولك", "ابحث عن الخدمة أو تصفح دليل الخدمات حسب الفئة", "راجع الشروط والأحكام والرسوم قبل بدء الطلب"]'::jsonb,
  '["Open the official Digital Egypt platform", "Create an account or sign in", "Search for a service or browse the service directory by category", "Review the terms and any fee before starting the request"]'::jsonb,
  array['بيانات بطاقة الرقم القومي عند إنشاء الحساب', 'كتابة اسم الأم بالكامل ورقم المصنع كما هو مدون بالبطاقة عند طلبهما', 'مراجعة مستندات ورسوم كل خدمة على حدة'],
  array['National ID details when creating an account', 'Mother’s full name and factory number as printed on the ID when requested', 'Review documents and fees separately for each service'],
  'https://mcit.gov.eg/Ar/Media_Center/Latest_News/News/53097',
  true, '2026-12-18T12:00:00Z', 'published', 30
),
(
  'youth-sports-portal-university', 'youth_sports',
  'بوابة اشترك — وزارة الشباب والرياضة', 'Youth and Sports “Subscribe” portal',
  'وزارة الشباب والرياضة', 'Ministry of Youth and Sports',
  'بوابة الخدمات والبرامج المنشورة للتسجيل من وزارة الشباب والرياضة.',
  'The Ministry of Youth and Sports portal for published services and programs open for registration.',
  'لكل برنامج أو خدمة شروطها الخاصة؛ راجع صفحة البرنامج قبل التسجيل ولا تعتبر ظهور البوابة هنا قبولًا تلقائيًا في أي برنامج.',
  'Each program or service has its own conditions; review its page before registering. Listing this portal does not guarantee acceptance into any program.',
  'youth_programs',
  'https://www.emys.gov.eg/ar/services', 'https://apps.emys.gov.eg/youth/',
  'unknown', null, null,
  'university', '{}', '{}', '{}',
  '["افتح بوابة اشترك الرسمية", "اختر البرنامج أو الخدمة المناسبة", "راجع الشروط ثم أكمل التسجيل من صفحة البرنامج"]'::jsonb,
  '["Open the official Subscribe portal", "Choose the suitable program or service", "Review its conditions, then complete registration on the program page"]'::jsonb,
  array['تختلف المتطلبات حسب البرنامج أو الخدمة المختارة'],
  array['Requirements vary by the selected program or service'],
  'https://www.emys.gov.eg/ar/services',
  true, '2026-12-18T12:00:00Z', 'published', 40
)
on conflict (slug) do nothing;

-- Public, admin-editable site configuration. The footer is stored as one
-- structured JSON document so Mohamed can edit bilingual copy, contact
-- details, social links, and ordered link columns from the admin UI without
-- a schema change for every footer field. The header row stores the ordered
-- navigation ids shown in the top bar (key='header', {"items": [...]}, at
-- most 5 known ids; the frontend enforces that). The frontend
-- validates/normalizes both shapes and falls back locally if a row/table is
-- unavailable.
create table if not exists public.site_settings (
  key text primary key check (key ~ '^[a-z0-9]+(?:_[a-z0-9]+)*$'),
  value jsonb not null check (
    jsonb_typeof(value) = 'object'
    and pg_column_size(value) <= 65536
  ),
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.site_settings (key, value)
values (
  'footer',
  '{
    "brandNameAr": "SUMM",
    "brandNameEn": "SUMM",
    "descriptionAr": "فرص ومنح وتدريبات مناسبة لمرحلتك وصفك، مع مساعد SUMM ومتابعة مواعيد تساعدك ما تضيعش فرصتك الجاية.",
    "descriptionEn": "Opportunities, scholarships, and training matched to your stage and grade, with SUMM Assistant and deadline tracking so you do not miss what is next.",
    "email": "",
    "phone": "",
    "addresses": [],
    "socialLinks": [],
    "columns": [
      {
        "titleAr": "المنصة",
        "titleEn": "Platform",
        "links": [
          {"labelAr": "فرصي", "labelEn": "My opportunities", "href": "/dashboard"},
          {"labelAr": "مساعد SUMM", "labelEn": "SUMM Assistant", "href": "/assistant"},
          {"labelAr": "متابعة المواعيد", "labelEn": "Deadlines", "href": "/deadlines"},
          {"labelAr": "كورساتي", "labelEn": "My courses", "href": "/courses"}
        ]
      },
      {
        "titleAr": "مساحتك",
        "titleEn": "Your space",
        "links": [
          {"labelAr": "ملاحظاتي", "labelEn": "My notes", "href": "/notes"},
          {"labelAr": "تطبيقات الوزارات", "labelEn": "Ministry apps", "href": "/ministry-apps"},
          {"labelAr": "دليل تطبيقات الجامعة", "labelEn": "University apps", "href": "/university-apps"},
          {"labelAr": "الإعدادات", "labelEn": "Settings", "href": "/settings"},
          {"labelAr": "طلب تغيير المرحلة", "labelEn": "Stage-change request", "href": "/stage-change-request"}
        ]
      },
      {
        "titleAr": "SUMM",
        "titleEn": "SUMM",
        "links": [
          {"labelAr": "الرئيسية", "labelEn": "Home", "href": "/"},
          {"labelAr": "إنشاء حساب", "labelEn": "Create account", "href": "/signup"},
          {"labelAr": "تسجيل الدخول", "labelEn": "Log in", "href": "/login"}
        ]
      }
    ],
    "privacy": {
      "labelAr": "سياسة الخصوصية",
      "labelEn": "Privacy policy",
      "href": "/privacy"
    },
    "terms": {
      "labelAr": "شروط الخدمة",
      "labelEn": "Terms of service",
      "href": "/terms"
    },
    "copyrightAr": "© {year} SUMM. جميع الحقوق محفوظة.",
    "copyrightEn": "© {year} SUMM. All rights reserved."
  }'::jsonb
)
on conflict (key) do nothing;

insert into public.site_settings (key, value)
values (
  'header',
  '{"items": ["dashboard", "assistant", "deadlines", "courses"]}'::jsonb
)
on conflict (key) do nothing;

create index if not exists courses_user_status_idx
  on public.courses(user_id, status, updated_at desc);
create index if not exists course_tasks_user_due_idx
  on public.course_tasks(user_id, status, due_at);
create index if not exists course_tasks_course_due_idx
  on public.course_tasks(course_id, due_at) where course_id is not null;
create index if not exists notes_user_pinned_idx
  on public.notes(user_id, is_pinned desc, updated_at desc);
create index if not exists notification_jobs_due_idx
  on public.notification_jobs(status, scheduled_for)
  where status in ('queued', 'failed');
create index if not exists notification_jobs_user_created_idx
  on public.notification_jobs(user_id, created_at desc);
create index if not exists notification_deliveries_job_idx
  on public.notification_deliveries(notification_job_id, created_at desc);
create index if not exists university_apps_published_idx
  on public.university_apps(status, sort_order, name)
  where status = 'published';
create index if not exists university_apps_years_gin_idx
  on public.university_apps using gin(university_years);
create index if not exists university_apps_faculties_gin_idx
  on public.university_apps using gin(faculties);
create index if not exists university_apps_systems_gin_idx
  on public.university_apps using gin(education_systems);
create index if not exists saved_university_apps_user_idx
  on public.saved_university_apps(user_id, created_at desc);
create index if not exists ministry_apps_published_stage_idx
  on public.ministry_apps(stage, sort_order, name_ar)
  where status = 'published';
create index if not exists ministry_apps_ministry_category_idx
  on public.ministry_apps(ministry_code, category)
  where status = 'published';
create index if not exists ministry_apps_grades_gin_idx
  on public.ministry_apps using gin(grades);
create index if not exists ministry_apps_systems_gin_idx
  on public.ministry_apps using gin(education_systems);
create index if not exists ministry_apps_tracks_gin_idx
  on public.ministry_apps using gin(tracks);
create index if not exists saved_ministry_apps_user_idx
  on public.saved_ministry_apps(user_id, created_at desc);

drop trigger if exists courses_set_updated_at on public.courses;
create trigger courses_set_updated_at
before update on public.courses
for each row execute function public.set_updated_at();

drop trigger if exists course_tasks_set_updated_at on public.course_tasks;
create trigger course_tasks_set_updated_at
before update on public.course_tasks
for each row execute function public.set_updated_at();

drop trigger if exists notes_set_updated_at on public.notes;
create trigger notes_set_updated_at
before update on public.notes
for each row execute function public.set_updated_at();

drop trigger if exists study_reminder_preferences_set_updated_at on public.study_reminder_preferences;
create trigger study_reminder_preferences_set_updated_at
before update on public.study_reminder_preferences
for each row execute function public.set_updated_at();

drop trigger if exists notification_jobs_set_updated_at on public.notification_jobs;
create trigger notification_jobs_set_updated_at
before update on public.notification_jobs
for each row execute function public.set_updated_at();

drop trigger if exists notification_deliveries_set_updated_at on public.notification_deliveries;
create trigger notification_deliveries_set_updated_at
before update on public.notification_deliveries
for each row execute function public.set_updated_at();

drop trigger if exists university_apps_set_updated_at on public.university_apps;
create trigger university_apps_set_updated_at
before update on public.university_apps
for each row execute function public.set_updated_at();

drop trigger if exists ministry_apps_set_updated_at on public.ministry_apps;
create trigger ministry_apps_set_updated_at
before update on public.ministry_apps
for each row execute function public.set_updated_at();

drop trigger if exists site_settings_set_updated_at on public.site_settings;
create trigger site_settings_set_updated_at
before update on public.site_settings
for each row execute function public.set_updated_at();

create or replace function public.university_app_visible_to_me(target public.university_apps)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select target.status = 'published'
    and exists (
      select 1
      from public.profiles p
      where p.id = auth.uid()
        and p.role in ('student', 'admin')
        and p.onboarding_completed
        and p.stage = 'university'
        and p.grade is not null
        and p.education_system is not null
        and p.track is not null
        and (cardinality(target.university_years) = 0 or p.grade = any(target.university_years))
        and (cardinality(target.faculties) = 0 or p.track = any(target.faculties))
        and (cardinality(target.education_systems) = 0 or p.education_system = any(target.education_systems))
    );
$$;

create or replace function public.ministry_app_visible_to_me(target public.ministry_apps)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select target.status = 'published'
    and exists (
      select 1
      from public.profiles p
      where p.id = auth.uid()
        and p.role in ('student', 'admin')
        and p.onboarding_completed
        and p.stage::text = target.stage
        and p.grade is not null
        and p.education_system is not null
        and (
          target.stage = 'youth'
          or p.track is not null
        )
        and (cardinality(target.grades) = 0 or p.grade = any(target.grades))
        and (
          cardinality(target.education_systems) = 0
          or p.education_system = any(target.education_systems)
        )
        and (
          target.stage = 'youth'
          or cardinality(target.tracks) = 0
          or p.track = any(target.tracks)
        )
    );
$$;

alter table public.courses enable row level security;
alter table public.course_tasks enable row level security;
alter table public.notes enable row level security;
alter table public.study_reminder_preferences enable row level security;
alter table public.notification_jobs enable row level security;
alter table public.notification_deliveries enable row level security;
alter table public.university_apps enable row level security;
alter table public.saved_university_apps enable row level security;
alter table public.ministry_apps enable row level security;
alter table public.saved_ministry_apps enable row level security;
alter table public.site_settings enable row level security;

drop policy if exists courses_own on public.courses;
create policy courses_own on public.courses
for all using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists course_tasks_own on public.course_tasks;
create policy course_tasks_own on public.course_tasks
for all using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists notes_own on public.notes;
create policy notes_own on public.notes
for all using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists study_reminder_preferences_own on public.study_reminder_preferences;
create policy study_reminder_preferences_own on public.study_reminder_preferences
for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Students may inspect their reminder state, but cannot forge jobs or
-- delivery receipts. The scheduler uses the service role after validating
-- ownership, opt-in, timezone, and quiet hours.
drop policy if exists notification_jobs_read_own on public.notification_jobs;
create policy notification_jobs_read_own on public.notification_jobs
for select using (user_id = auth.uid() or public.is_admin());

drop policy if exists notification_deliveries_read_own on public.notification_deliveries;
create policy notification_deliveries_read_own on public.notification_deliveries
for select using (
  public.is_admin()
  or exists (
    select 1 from public.notification_jobs j
    where j.id = notification_job_id and j.user_id = auth.uid()
  )
);

drop policy if exists university_apps_read_visible_or_admin on public.university_apps;
create policy university_apps_read_visible_or_admin on public.university_apps
for select using (public.is_admin() or public.university_app_visible_to_me(university_apps));

drop policy if exists university_apps_admin_insert on public.university_apps;
create policy university_apps_admin_insert on public.university_apps
for insert with check (public.is_admin());

drop policy if exists university_apps_admin_update on public.university_apps;
create policy university_apps_admin_update on public.university_apps
for update using (public.is_admin()) with check (public.is_admin());

drop policy if exists university_apps_admin_delete on public.university_apps;
create policy university_apps_admin_delete on public.university_apps
for delete using (public.is_admin());

drop policy if exists saved_university_apps_read_own on public.saved_university_apps;
create policy saved_university_apps_read_own on public.saved_university_apps
for select using (user_id = auth.uid());

drop policy if exists saved_university_apps_insert_visible on public.saved_university_apps;
create policy saved_university_apps_insert_visible on public.saved_university_apps
for insert with check (
  user_id = auth.uid()
  and exists (
    select 1 from public.university_apps a
    where a.id = university_app_id
      and public.university_app_visible_to_me(a)
  )
);

drop policy if exists saved_university_apps_delete_own on public.saved_university_apps;
create policy saved_university_apps_delete_own on public.saved_university_apps
for delete using (user_id = auth.uid());

drop policy if exists ministry_apps_read_visible_or_admin on public.ministry_apps;
create policy ministry_apps_read_visible_or_admin on public.ministry_apps
for select using (public.is_admin() or public.ministry_app_visible_to_me(ministry_apps));

drop policy if exists ministry_apps_admin_insert on public.ministry_apps;
create policy ministry_apps_admin_insert on public.ministry_apps
for insert with check (public.is_admin());

drop policy if exists ministry_apps_admin_update on public.ministry_apps;
create policy ministry_apps_admin_update on public.ministry_apps
for update using (public.is_admin()) with check (public.is_admin());

drop policy if exists ministry_apps_admin_delete on public.ministry_apps;
create policy ministry_apps_admin_delete on public.ministry_apps
for delete using (public.is_admin());

drop policy if exists saved_ministry_apps_read_own on public.saved_ministry_apps;
create policy saved_ministry_apps_read_own on public.saved_ministry_apps
for select using (user_id = auth.uid());

drop policy if exists saved_ministry_apps_insert_visible on public.saved_ministry_apps;
create policy saved_ministry_apps_insert_visible on public.saved_ministry_apps
for insert with check (
  user_id = auth.uid()
  and exists (
    select 1 from public.ministry_apps a
    where a.id = ministry_app_id
      and public.ministry_app_visible_to_me(a)
  )
);

drop policy if exists saved_ministry_apps_delete_own on public.saved_ministry_apps;
create policy saved_ministry_apps_delete_own on public.saved_ministry_apps
for delete using (user_id = auth.uid());

-- The footer must render for signed-out visitors too. Writes remain
-- admin-only even though authenticated users receive table privileges below.
drop policy if exists site_settings_public_read on public.site_settings;
create policy site_settings_public_read on public.site_settings
for select using (true);

drop policy if exists site_settings_admin_insert on public.site_settings;
create policy site_settings_admin_insert on public.site_settings
for insert with check (public.is_admin());

drop policy if exists site_settings_admin_update on public.site_settings;
create policy site_settings_admin_update on public.site_settings
for update using (public.is_admin()) with check (public.is_admin());

drop policy if exists site_settings_admin_delete on public.site_settings;
create policy site_settings_admin_delete on public.site_settings
for delete using (public.is_admin());

revoke all on
  public.courses,
  public.course_tasks,
  public.notes,
  public.study_reminder_preferences,
  public.notification_jobs,
  public.notification_deliveries,
  public.university_apps,
  public.saved_university_apps,
  public.ministry_apps,
  public.saved_ministry_apps
from anon;

grant select, insert, update, delete on
  public.courses,
  public.course_tasks,
  public.notes,
  public.study_reminder_preferences,
  public.saved_university_apps,
  public.saved_ministry_apps
to authenticated;

-- Insert/update/delete are granted so an admin can manage the directory;
-- RLS restricts those operations to admins. Students only pass SELECT when
-- the exact university segment matches.
grant select, insert, update, delete on public.university_apps to authenticated;
-- Same pattern for ministry apps: table privileges allow admin CRUD, while
-- RLS restricts writes to admins and student reads to the exact segment.
grant select, insert, update, delete on public.ministry_apps to authenticated;
grant select on public.notification_jobs, public.notification_deliveries to authenticated;

revoke all on public.site_settings from anon, authenticated;
grant select on public.site_settings to anon;
-- RLS above restricts insert/update/delete to admins.
grant select, insert, update, delete on public.site_settings to authenticated;

grant all on
  public.courses,
  public.course_tasks,
  public.notes,
  public.study_reminder_preferences,
  public.notification_jobs,
  public.notification_deliveries,
  public.university_apps,
  public.saved_university_apps,
  public.ministry_apps,
  public.saved_ministry_apps,
  public.site_settings
to service_role;

revoke execute on function public.set_updated_at() from public, anon, authenticated;
revoke execute on function public.university_app_visible_to_me(public.university_apps) from public, anon;
grant execute on function public.university_app_visible_to_me(public.university_apps)
  to authenticated, service_role;
revoke execute on function public.ministry_app_visible_to_me(public.ministry_apps) from public, anon;
grant execute on function public.ministry_app_visible_to_me(public.ministry_apps)
  to authenticated, service_role;

comment on table public.courses is 'Owner-only personal courses for SUMM deadline tracking.';
comment on table public.course_tasks is 'Owner-only course tasks/deadlines; course ownership is enforced by composite FK.';
comment on table public.notes is 'Owner-only notes, optionally linked to an owned course/task.';
comment on table public.study_reminder_preferences is 'Timezone, study-time, quiet-hours, and WhatsApp opt-in preferences.';
comment on table public.notification_jobs is 'Idempotent reminder jobs written only by the backend service role.';
comment on table public.notification_deliveries is 'Meta WhatsApp delivery ledger; owner-readable, backend-written.';
comment on table public.university_apps is 'University-only applications directory with exact year/faculty/system eligibility.';
comment on table public.saved_university_apps is 'Saved university applications; insert requires current exact-segment visibility.';
comment on table public.ministry_apps is 'Stage-isolated ministry applications directory; each row belongs to one stage and empty eligibility arrays are unrestricted only within that stage.';
comment on table public.saved_ministry_apps is 'Saved ministry applications; insert requires current exact-segment visibility.';
comment on table public.site_settings is 'Publicly readable, admin-editable site configuration; key=footer stores the bilingual editable footer.';

-- ---------------------------------------------------------------------------
-- Opportunity discovery (admin review queue; never auto-publishes)
--
-- discovery_sources: official listing pages/feeds an admin has approved for
--   fetching. discovery_runs: one row per manual/scheduled/CLI pass.
--   opportunity_candidates: extracted announcements awaiting admin review.
--   Approving a candidate is a separate admin action that creates the real
--   opportunity; nothing here is student-visible.
-- All three tables are admin-only through RLS (public.is_admin()); the
-- backend scheduler writes with the service role. Authenticated users get
-- table privileges so admins can manage the queue through the Data API,
-- but RLS restricts every operation to admins.
-- ---------------------------------------------------------------------------

create table if not exists public.discovery_sources (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique
    check (slug ~ '^[a-z0-9][a-z0-9-]{1,63}$'),
  name_ar text not null check (char_length(btrim(name_ar)) between 1 and 200),
  name_en text not null check (char_length(btrim(name_en)) between 1 and 200),
  provider text not null check (char_length(btrim(provider)) between 1 and 200),
  url text not null check (url ~* '^https://'),
  parser_type text not null default 'html'
    check (parser_type in ('rss', 'atom', 'sitemap', 'html')),
  allowed_domains text[] not null default '{}',
  enabled boolean not null default false,
  frequency_hours integer not null default 24
    check (frequency_hours between 1 and 720),
  disabled_reason text,
  last_checked_at timestamptz,
  last_success_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.discovery_runs (
  id uuid primary key default gen_random_uuid(),
  trigger_type text not null
    check (trigger_type in ('manual', 'scheduled', 'cli')),
  dry_run boolean not null default true,
  status text not null default 'running'
    check (status in ('running', 'completed', 'partial', 'failed')),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  sources_checked integer not null default 0 check (sources_checked >= 0),
  pages_fetched integer not null default 0 check (pages_fetched >= 0),
  candidates_found integer not null default 0 check (candidates_found >= 0),
  candidates_created integer not null default 0 check (candidates_created >= 0),
  candidates_updated integer not null default 0 check (candidates_updated >= 0),
  duplicates integer not null default 0 check (duplicates >= 0),
  errors integer not null default 0 check (errors >= 0),
  error_summary text,
  initiated_by uuid references public.profiles(id) on delete set null,
  metadata jsonb not null default '{}'::jsonb
);

create table if not exists public.opportunity_candidates (
  id uuid primary key default gen_random_uuid(),
  source_id uuid references public.discovery_sources(id) on delete set null,
  run_id uuid references public.discovery_runs(id) on delete set null,
  status text not null default 'needs_review'
    check (status in (
      'pending', 'needs_review', 'approved', 'rejected', 'duplicate', 'expired'
    )),
  title text not null check (char_length(btrim(title)) between 1 and 500),
  provider text,
  description text,
  category text,
  stage public.stage_kind,
  grades text[] not null default '{}',
  education_systems text[] not null default '{}',
  tracks text[] not null default '{}',
  interests text[] not null default '{}',
  governorates text[] not null default '{}',
  deadline date,
  application_url text check (
    application_url is null or application_url ~* '^https://'
  ),
  source_url text not null check (source_url ~* '^https://'),
  requirements text,
  evidence jsonb not null default '{}'::jsonb,
  warnings text[] not null default '{}',
  confidence integer not null default 0 check (confidence between 0 and 100),
  fingerprint text not null unique,
  content_hash text,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  review_notes text,
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  approved_opportunity_id uuid
    references public.opportunities(id) on delete set null,
  extraction_method text not null default 'deterministic'
    check (extraction_method in ('deterministic', 'gemini', 'manual')),
  raw_excerpt text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists discovery_sources_enabled_checked_idx
  on public.discovery_sources(enabled, last_checked_at);
create index if not exists discovery_runs_started_idx
  on public.discovery_runs(started_at desc);
create index if not exists discovery_runs_status_idx
  on public.discovery_runs(status, started_at desc);
create index if not exists opportunity_candidates_status_deadline_idx
  on public.opportunity_candidates(status, deadline);
create index if not exists opportunity_candidates_source_idx
  on public.opportunity_candidates(source_id, last_seen_at desc);
create index if not exists opportunity_candidates_run_idx
  on public.opportunity_candidates(run_id);
create index if not exists opportunity_candidates_last_seen_idx
  on public.opportunity_candidates(last_seen_at desc);

drop trigger if exists discovery_sources_set_updated_at
  on public.discovery_sources;
create trigger discovery_sources_set_updated_at
before update on public.discovery_sources
for each row execute function public.set_updated_at();

drop trigger if exists opportunity_candidates_set_updated_at
  on public.opportunity_candidates;
create trigger opportunity_candidates_set_updated_at
before update on public.opportunity_candidates
for each row execute function public.set_updated_at();

alter table public.discovery_sources enable row level security;
alter table public.discovery_runs enable row level security;
alter table public.opportunity_candidates enable row level security;

drop policy if exists discovery_sources_admin_all on public.discovery_sources;
create policy discovery_sources_admin_all on public.discovery_sources
for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists discovery_runs_admin_all on public.discovery_runs;
create policy discovery_runs_admin_all on public.discovery_runs
for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists opportunity_candidates_admin_all
  on public.opportunity_candidates;
create policy opportunity_candidates_admin_all
  on public.opportunity_candidates
for all using (public.is_admin()) with check (public.is_admin());

revoke all on
  public.discovery_sources,
  public.discovery_runs,
  public.opportunity_candidates
from anon;

-- Table privileges let an admin manage sources/runs/candidates through the
-- Data API; the admin-only RLS policies above restrict every row operation
-- to admins, so students can neither read nor write the review queue.
grant select, insert, update, delete on
  public.discovery_sources,
  public.discovery_runs,
  public.opportunity_candidates
to authenticated;

grant all on
  public.discovery_sources,
  public.discovery_runs,
  public.opportunity_candidates
to service_role;

-- Conservative seed: official Egyptian sources only, HTML listing/home
-- pages (no invented RSS/Atom feeds). A source is enabled only where the
-- page plausibly lists announcements/courses; ISF stays disabled until an
-- admin verifies the live listing page after its domain transition.
-- ON CONFLICT DO NOTHING keeps admin edits intact on migration re-runs.
insert into public.discovery_sources (
  slug, name_ar, name_en, provider, url, parser_type,
  allowed_domains, enabled, frequency_hours, disabled_reason
) values
  (
    'mcit-news', 'وزارة الاتصالات وتكنولوجيا المعلومات',
    'Ministry of Communications and Information Technology', 'MCIT',
    'https://mcit.gov.eg/', 'html',
    array['mcit.gov.eg'], true, 12, null
  ),
  (
    'moe-news', 'وزارة التربية والتعليم والتعليم الفني',
    'Ministry of Education and Technical Education', 'MOE',
    'https://moe.gov.eg/what-s-on/news', 'html',
    array['moe.gov.eg'], true, 24, null
  ),
  (
    'mohesr-news', 'وزارة التعليم العالي والبحث العلمي',
    'Ministry of Higher Education and Scientific Research', 'MOHESR',
    'https://mohesr.gov.eg/en/all-news', 'html',
    array['mohesr.gov.eg'], true, 24, null
  ),
  (
    'emys', 'وزارة الشباب والرياضة', 'Ministry of Youth and Sports', 'EMYS',
    'https://www.emys.gov.eg/', 'html',
    array['emys.gov.eg'], true, 24, null
  ),
  (
    'iti', 'معهد تكنولوجيا المعلومات', 'Information Technology Institute',
    'ITI', 'https://iti.gov.eg/', 'html',
    array['iti.gov.eg'], true, 24, null
  ),
  (
    'mahara-tech-courses', 'مهارة-تك — كل الدورات',
    'Mahara-Tech — All courses', 'ITI Mahara-Tech',
    'https://maharatech.gov.eg/course/index.php?categoryid=1', 'html',
    array['maharatech.gov.eg'], true, 72, null
  ),
  (
    'nti', 'المعهد القومي للاتصالات',
    'National Telecommunication Institute', 'NTI',
    'https://www.nti.sci.eg/', 'html',
    array['nti.sci.eg'], true, 24, null
  ),
  (
    'isf', 'صندوق رعاية المبتكرين والنوابغ', 'Innovators Support Fund', 'ISF',
    'https://www.isf.gov.eg/', 'html',
    array['isf.gov.eg', 'isf.org.eg'], false, 24,
    'Domain transition isf.org.eg -> isf.gov.eg; verify the live listing page and robots.txt before enabling.'
  )
on conflict (slug) do nothing;

comment on table public.discovery_sources is
  'Admin-approved official listing pages/feeds for opportunity discovery; enabled sources are fetched on their frequency, robots.txt permitting.';
comment on table public.discovery_runs is
  'One row per manual/scheduled/CLI discovery pass with counters; dry runs are not persisted by the backend.';
comment on table public.opportunity_candidates is
  'Extracted opportunity announcements awaiting admin review. Never student-visible and never auto-published; approval creates a separate opportunities row.';

commit;
