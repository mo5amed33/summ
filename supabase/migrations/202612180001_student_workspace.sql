-- SUMM student workspace: courses, deadlines, notes, reminders, and the
-- university-only applications directory.
--
-- Apply once in Supabase SQL Editor (or with `supabase db push`) AFTER
-- 202612170001_summ_foundation.sql. This migration is intentionally
-- defensive/idempotent where PostgreSQL allows it, but it does not seed any
-- unverified university applications.
--
-- Security model:
-- * Personal workspace rows are owner-only through RLS.
-- * Notification jobs/deliveries are readable by their owner; only the
--   backend service role creates/claims/updates them.
-- * University applications are visible only to an onboarded university
--   profile whose exact year, education system, and faculty/track match the
--   app eligibility arrays (an empty array means unrestricted within that
--   dimension). Admins can manage the directory through separate admin UI.
-- * Site settings (currently the editable footer) are publicly readable so
--   signed-out visitors see the same footer; only admins may write them.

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

-- Public, admin-editable site configuration. The footer is stored as one
-- structured JSON document so Mohamed can edit bilingual copy, contact
-- details, social links, and ordered link columns from the admin UI without
-- a schema change for every footer field. The frontend validates/normalizes
-- this shape and falls back locally if the row/table is unavailable.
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
    "descriptionAr": "فرص ومنح وتدريبات مناسبة لمرحلتك وصفك، مع بوصلة ومتابعة مواعيد تساعدك ما تضيعش فرصتك الجاية.",
    "descriptionEn": "Opportunities, scholarships, and training matched to your stage and grade, with Bousala and deadline tracking so you do not miss what is next.",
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
          {"labelAr": "بوصلة", "labelEn": "Bousala", "href": "/assistant"},
          {"labelAr": "متابعة المواعيد", "labelEn": "Deadlines", "href": "/deadlines"},
          {"labelAr": "كورساتي", "labelEn": "My courses", "href": "/courses"}
        ]
      },
      {
        "titleAr": "مساحتك",
        "titleEn": "Your space",
        "links": [
          {"labelAr": "ملاحظاتي", "labelEn": "My notes", "href": "/notes"},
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

alter table public.courses enable row level security;
alter table public.course_tasks enable row level security;
alter table public.notes enable row level security;
alter table public.study_reminder_preferences enable row level security;
alter table public.notification_jobs enable row level security;
alter table public.notification_deliveries enable row level security;
alter table public.university_apps enable row level security;
alter table public.saved_university_apps enable row level security;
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
  public.saved_university_apps
from anon;

grant select, insert, update, delete on
  public.courses,
  public.course_tasks,
  public.notes,
  public.study_reminder_preferences,
  public.saved_university_apps
to authenticated;

-- Insert/update/delete are granted so an admin can manage the directory;
-- RLS restricts those operations to admins. Students only pass SELECT when
-- the exact university segment matches.
grant select, insert, update, delete on public.university_apps to authenticated;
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
  public.site_settings
to service_role;

revoke execute on function public.set_updated_at() from public, anon, authenticated;
revoke execute on function public.university_app_visible_to_me(public.university_apps) from public, anon;
grant execute on function public.university_app_visible_to_me(public.university_apps)
  to authenticated, service_role;

comment on table public.courses is 'Owner-only personal courses for SUMM deadline tracking.';
comment on table public.course_tasks is 'Owner-only course tasks/deadlines; course ownership is enforced by composite FK.';
comment on table public.notes is 'Owner-only notes, optionally linked to an owned course/task.';
comment on table public.study_reminder_preferences is 'Timezone, study-time, quiet-hours, and WhatsApp opt-in preferences.';
comment on table public.notification_jobs is 'Idempotent reminder jobs written only by the backend service role.';
comment on table public.notification_deliveries is 'Meta WhatsApp delivery ledger; owner-readable, backend-written.';
comment on table public.university_apps is 'University-only applications directory with exact year/faculty/system eligibility.';
comment on table public.saved_university_apps is 'Saved university applications; insert requires current exact-segment visibility.';
comment on table public.site_settings is 'Publicly readable, admin-editable site configuration; key=footer stores the bilingual editable footer.';

commit;
