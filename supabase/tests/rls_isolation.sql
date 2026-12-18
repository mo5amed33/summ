-- SUMM RLS isolation + constraint tests (plain SQL, no pgTAP needed).
--
-- How to run: paste the WHOLE file into the Supabase SQL editor and
-- run it once, after all migrations up to and including
-- 202612190003_remaining_fixes.sql are applied. Everything runs in a
-- single transaction that ends with ROLLBACK, so no test user, row,
-- or counter change survives. Success prints one row:
--   SUMM RLS tests: PASS (...)
-- Any failure raises an exception naming the broken case and the
-- transaction rolls back.
--
-- Covered: exact stage/grade/system/track/faculty/governorate
-- isolation for opportunities, the tracks-only university-app leak
-- (pharmacy row must not reach an engineering student), ministry vs
-- helpful-apps stage isolation, not-onboarded students see nothing,
-- profile read isolation, public_stats() free-app deduplication
-- across stage rows and both directories, and the 202612190003
-- constraints (older-graduate birth year, segment completeness,
-- valid governorate, published completeness/free/taxonomy, approved
-- candidate completeness).
--
-- Note: assertions run as the `authenticated` role with forged
-- request.jwt.claims, i.e. exactly what PostgREST presents for a
-- signed-in student. Fixture inserts run as the SQL-editor role
-- (postgres), which bypasses RLS, like the service role does.

begin;

-- Clean slate in case a previous run was interrupted before rollback
-- (fixed test UUIDs only; cascades remove their profiles).
delete from auth.users where id in (
  '00000000-0000-4000-8000-000000000001',
  '00000000-0000-4000-8000-000000000002',
  '00000000-0000-4000-8000-000000000003',
  '00000000-0000-4000-8000-000000000004',
  '00000000-0000-4000-8000-000000000005',
  '00000000-0000-4000-8000-000000000006',
  '00000000-0000-4000-8000-000000000007',
  '00000000-0000-4000-8000-000000000008',
  '00000000-0000-4000-8000-000000000009',
  '00000000-0000-4000-8000-000000000010',
  '00000000-0000-4000-8000-000000000011'
);
delete from public.opportunities
  where id::text like '00000000-0000-4000-8000-0000000001%';
delete from public.university_apps where slug like 'summ-test-%';
delete from public.ministry_apps where slug like 'summ-test-%';
delete from public.opportunity_candidates
  where fingerprint like 'summ-test-%';

-- Baseline for the public_stats dedupe delta.
create temp table summ_test_baseline as
  select free_apps from public.public_stats();

-- ---------------------------------------------------------------------------
-- Fixture users + profiles
-- 001 youth prep-1 | 002 secondary-1 science Cairo
-- 003 secondary-1 science Dakahlia | 004 secondary-1 literary Cairo
-- 005 secondary-2 science Cairo | 006 university year-1 engineering
-- 007 university year-1 pharmacy | 008 university year-2 engineering
-- 009 secondary-1 science, onboarding NOT completed | 010 admin
-- ---------------------------------------------------------------------------
insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at
)
select
  ('00000000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid,
  '00000000-0000-0000-0000-000000000000',
  'authenticated', 'authenticated',
  'summ-test-' || n || '@example.invalid', '',
  now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb,
  now(), now()
from generate_series(1, 10) as n;

insert into public.profiles (
  id, email, first_name, last_name, role, stage, grade,
  education_system, track, governorate, birth_year,
  institution_name, onboarding_completed
) values
  ('00000000-0000-4000-8000-000000000001', 'summ-test-1@example.invalid',
   'Test', 'Youth', 'student', 'youth', 'preparatory_1',
   'government_arabic', null, 'الدقهلية', 2013, 'مدرسة اختبار', true),
  ('00000000-0000-4000-8000-000000000002', 'summ-test-2@example.invalid',
   'Test', 'SecSciCairo', 'student', 'secondary', 'secondary_1',
   'general', 'general_science', 'القاهرة', 2010, 'مدرسة اختبار', true),
  ('00000000-0000-4000-8000-000000000003', 'summ-test-3@example.invalid',
   'Test', 'SecSciDak', 'student', 'secondary', 'secondary_1',
   'general', 'general_science', 'الدقهلية', 2010, 'مدرسة اختبار', true),
  ('00000000-0000-4000-8000-000000000004', 'summ-test-4@example.invalid',
   'Test', 'SecLit', 'student', 'secondary', 'secondary_1',
   'general', 'general_literary', 'القاهرة', 2010, 'مدرسة اختبار', true),
  ('00000000-0000-4000-8000-000000000005', 'summ-test-5@example.invalid',
   'Test', 'Sec2', 'student', 'secondary', 'secondary_2',
   'general', 'general_science', 'القاهرة', 2009, 'مدرسة اختبار', true),
  ('00000000-0000-4000-8000-000000000006', 'summ-test-6@example.invalid',
   'Test', 'UniEng1', 'student', 'university', 'year_1',
   'public_university', 'engineering', 'الدقهلية', 2007,
   'جامعة اختبار', true),
  ('00000000-0000-4000-8000-000000000007', 'summ-test-7@example.invalid',
   'Test', 'UniPharm1', 'student', 'university', 'year_1',
   'public_university', 'pharmacy', 'القاهرة', 2007,
   'جامعة اختبار', true),
  ('00000000-0000-4000-8000-000000000008', 'summ-test-8@example.invalid',
   'Test', 'UniEng2', 'student', 'university', 'year_2',
   'public_university', 'engineering', 'الدقهلية', 2006,
   'جامعة اختبار', true),
  ('00000000-0000-4000-8000-000000000009', 'summ-test-9@example.invalid',
   'Test', 'NotOnboarded', 'student', 'secondary', 'secondary_1',
   'general', 'general_science', 'القاهرة', 2010, 'مدرسة اختبار', false),
  ('00000000-0000-4000-8000-000000000010', 'summ-test-10@example.invalid',
   'Test', 'Admin', 'admin', null, null, null, null, null, null,
   null, false);

-- ---------------------------------------------------------------------------
-- Fixture opportunities
-- 101 youth | 102 sec-1 science Cairo-only | 103 sec-1 science
-- Dakahlia-only | 104 sec-1 science nationwide | 105 sec-2 science
-- 106 uni year-1 engineering | 107 uni year-1 pharmacy
-- 108 uni year-1 all faculties | 109 sec-1 science DRAFT
-- 110 sec-1 azhari system
-- ---------------------------------------------------------------------------
insert into public.opportunities (
  id, title, provider, description, category, stage, grades,
  education_systems, tracks, governorates, deadline,
  application_url, source_url, verified, status
) values
  ('00000000-0000-4000-8000-000000000101', 'SUMM test youth',
   'Test', 'Test', 'competition', 'youth', array['preparatory_1'],
   array['government_arabic'], '{}', '{}', current_date + 30,
   'https://example.invalid/apply', 'https://example.invalid/source',
   true, 'published'),
  ('00000000-0000-4000-8000-000000000102', 'SUMM test sec Cairo',
   'Test', 'Test', 'training', 'secondary', array['secondary_1'],
   array['general'], array['general_science'], array['القاهرة'],
   current_date + 30,
   'https://example.invalid/apply', 'https://example.invalid/source',
   true, 'published'),
  ('00000000-0000-4000-8000-000000000103', 'SUMM test sec Dakahlia',
   'Test', 'Test', 'training', 'secondary', array['secondary_1'],
   array['general'], array['general_science'], array['الدقهلية'],
   current_date + 30,
   'https://example.invalid/apply', 'https://example.invalid/source',
   true, 'published'),
  ('00000000-0000-4000-8000-000000000104', 'SUMM test sec nationwide',
   'Test', 'Test', 'training', 'secondary', array['secondary_1'],
   array['general'], array['general_science'], '{}',
   current_date + 30,
   'https://example.invalid/apply', 'https://example.invalid/source',
   true, 'published'),
  ('00000000-0000-4000-8000-000000000105', 'SUMM test sec-2',
   'Test', 'Test', 'training', 'secondary', array['secondary_2'],
   array['general'], array['general_science'], '{}',
   current_date + 30,
   'https://example.invalid/apply', 'https://example.invalid/source',
   true, 'published'),
  ('00000000-0000-4000-8000-000000000106', 'SUMM test uni eng',
   'Test', 'Test', 'training', 'university', array['year_1'],
   array['public_university'], array['engineering'], '{}',
   current_date + 30,
   'https://example.invalid/apply', 'https://example.invalid/source',
   true, 'published'),
  ('00000000-0000-4000-8000-000000000107', 'SUMM test uni pharm',
   'Test', 'Test', 'training', 'university', array['year_1'],
   array['public_university'], array['pharmacy'], '{}',
   current_date + 30,
   'https://example.invalid/apply', 'https://example.invalid/source',
   true, 'published'),
  ('00000000-0000-4000-8000-000000000108', 'SUMM test uni all',
   'Test', 'Test', 'training', 'university', array['year_1'],
   '{}', '{}', '{}', current_date + 30,
   'https://example.invalid/apply', 'https://example.invalid/source',
   true, 'published'),
  ('00000000-0000-4000-8000-000000000109', 'SUMM test draft',
   'Test', 'Test', 'training', 'secondary', array['secondary_1'],
   array['general'], array['general_science'], '{}',
   current_date + 30,
   'https://example.invalid/apply', 'https://example.invalid/source',
   true, 'draft'),
  ('00000000-0000-4000-8000-000000000110', 'SUMM test sec azhari',
   'Test', 'Test', 'training', 'secondary', array['secondary_1'],
   array['azhari'], array['azhari_science'], '{}',
   current_date + 30,
   'https://example.invalid/apply', 'https://example.invalid/source',
   true, 'published');

-- ---------------------------------------------------------------------------
-- Fixture directory apps (all published + free, for the stats delta)
-- helpful apps: tracks-only pharmacy (the EPSF leak shape),
-- faculties pharmacy, one app seeded for youth+secondary under one
-- slug base, and a dedupe app also present in ministry_apps.
-- ministry apps: secondary row, youth row, dedupe rows x2 stages.
-- Expected free_apps delta: pharm-tracks, pharm-faculties,
-- summ-test-help (youth+secondary = 1), summ-test-dedupe (helpful
-- university + ministry secondary + ministry youth = 1),
-- summ-test-ministry-secondary base, summ-test-ministry-youth base
-- = 6, not 9 rows.
-- ---------------------------------------------------------------------------
insert into public.university_apps (
  slug, name, summary, website_url, pricing_model, stage, grades,
  tracks, university_years, faculties, education_systems, status
) values
  ('summ-test-pharm-tracks-university', 'SUMM test pharm tracks',
   'Test', 'https://example.invalid/', 'free', 'university', '{}',
   array['pharmacy'], array['year_1'], '{}', '{}', 'published'),
  ('summ-test-pharm-faculties-university', 'SUMM test pharm faculties',
   'Test', 'https://example.invalid/', 'free', 'university', '{}',
   '{}', array['year_1'], array['pharmacy'], '{}', 'published'),
  ('summ-test-help-youth', 'SUMM test help', 'Test',
   'https://example.invalid/', 'free', 'youth',
   array['preparatory_1'], '{}', '{}', '{}', '{}', 'published'),
  ('summ-test-help-secondary', 'SUMM test help', 'Test',
   'https://example.invalid/', 'free', 'secondary',
   array['secondary_1'], array['general_science'], '{}', '{}', '{}',
   'published'),
  ('summ-test-dedupe-university', 'SUMM test dedupe', 'Test',
   'https://example.invalid/', 'free', 'university', '{}', '{}',
   '{}', '{}', '{}', 'published');

insert into public.ministry_apps (
  slug, ministry_code, name_ar, summary_ar, category, website_url,
  pricing_model, stage, grades, education_systems, tracks,
  source_url, verified, last_verified_at, status
) values
  ('summ-test-ministry-secondary', 'education', 'اختبار ثانوي',
   'اختبار', 'student_service', 'https://example.invalid/', 'free',
   'secondary', array['secondary_1'], '{}', '{}',
   'https://example.invalid/source', true, now(), 'published'),
  ('summ-test-ministry-youth', 'education', 'اختبار نشء',
   'اختبار', 'student_service', 'https://example.invalid/', 'free',
   'youth', array['preparatory_1'], '{}', '{}',
   'https://example.invalid/source', true, now(), 'published'),
  ('summ-test-dedupe-secondary', 'education', 'اختبار تكرار',
   'اختبار', 'student_service', 'https://example.invalid/', 'free',
   'secondary', '{}', '{}', '{}',
   'https://example.invalid/source', true, now(), 'published'),
  ('summ-test-dedupe-youth', 'education', 'اختبار تكرار',
   'اختبار', 'student_service', 'https://example.invalid/', 'free',
   'youth', '{}', '{}', '{}',
   'https://example.invalid/source', true, now(), 'published');

-- ---------------------------------------------------------------------------
-- Assertion helpers (run as authenticated; claims select the user)
-- ---------------------------------------------------------------------------
create or replace function pg_temp.summ_assert_opp(
  test_user uuid, opp uuid, expected boolean, label text
) returns void language plpgsql as $$
declare seen boolean;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', test_user, 'role', 'authenticated')::text,
    true);
  perform set_config('request.jwt.claim.sub', test_user::text, true);
  select exists (select 1 from public.opportunities where id = opp)
    into seen;
  if seen is distinct from expected then
    raise exception 'FAIL %: user % opportunity % visible=% expected=%',
      label, test_user, opp, seen, expected;
  end if;
end $$;

create or replace function pg_temp.summ_assert_uapp(
  test_user uuid, app_slug text, expected boolean, label text
) returns void language plpgsql as $$
declare seen boolean;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', test_user, 'role', 'authenticated')::text,
    true);
  perform set_config('request.jwt.claim.sub', test_user::text, true);
  select exists (select 1 from public.university_apps where slug = app_slug)
    into seen;
  if seen is distinct from expected then
    raise exception 'FAIL %: user % helpful-app % visible=% expected=%',
      label, test_user, app_slug, seen, expected;
  end if;
end $$;

create or replace function pg_temp.summ_assert_mapp(
  test_user uuid, app_slug text, expected boolean, label text
) returns void language plpgsql as $$
declare seen boolean;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', test_user, 'role', 'authenticated')::text,
    true);
  perform set_config('request.jwt.claim.sub', test_user::text, true);
  select exists (select 1 from public.ministry_apps where slug = app_slug)
    into seen;
  if seen is distinct from expected then
    raise exception 'FAIL %: user % ministry-app % visible=% expected=%',
      label, test_user, app_slug, seen, expected;
  end if;
end $$;

set local role authenticated;

-- Opportunity isolation: stage / grade / system / track / faculty /
-- governorate / draft / onboarding.
select pg_temp.summ_assert_opp('00000000-0000-4000-8000-000000000001',
  '00000000-0000-4000-8000-000000000101', true,  'youth sees youth opp');
select pg_temp.summ_assert_opp('00000000-0000-4000-8000-000000000001',
  '00000000-0000-4000-8000-000000000104', false, 'youth blocked from secondary opp');
select pg_temp.summ_assert_opp('00000000-0000-4000-8000-000000000002',
  '00000000-0000-4000-8000-000000000102', true,  'Cairo student sees Cairo opp');
select pg_temp.summ_assert_opp('00000000-0000-4000-8000-000000000002',
  '00000000-0000-4000-8000-000000000103', false, 'Cairo student blocked from Dakahlia opp');
select pg_temp.summ_assert_opp('00000000-0000-4000-8000-000000000003',
  '00000000-0000-4000-8000-000000000103', true,  'Dakahlia student sees Dakahlia opp');
select pg_temp.summ_assert_opp('00000000-0000-4000-8000-000000000003',
  '00000000-0000-4000-8000-000000000102', false, 'Dakahlia student blocked from Cairo opp');
select pg_temp.summ_assert_opp('00000000-0000-4000-8000-000000000003',
  '00000000-0000-4000-8000-000000000104', true,  'nationwide opp visible');
select pg_temp.summ_assert_opp('00000000-0000-4000-8000-000000000004',
  '00000000-0000-4000-8000-000000000104', false, 'literary blocked from science opp (track)');
select pg_temp.summ_assert_opp('00000000-0000-4000-8000-000000000005',
  '00000000-0000-4000-8000-000000000104', false, 'secondary-2 blocked from secondary-1 opp (grade)');
select pg_temp.summ_assert_opp('00000000-0000-4000-8000-000000000005',
  '00000000-0000-4000-8000-000000000105', true,  'secondary-2 sees own grade opp');
select pg_temp.summ_assert_opp('00000000-0000-4000-8000-000000000002',
  '00000000-0000-4000-8000-000000000110', false, 'general blocked from azhari opp (system)');
select pg_temp.summ_assert_opp('00000000-0000-4000-8000-000000000002',
  '00000000-0000-4000-8000-000000000109', false, 'draft never student-visible');
select pg_temp.summ_assert_opp('00000000-0000-4000-8000-000000000006',
  '00000000-0000-4000-8000-000000000106', true,  'engineering sees engineering opp');
select pg_temp.summ_assert_opp('00000000-0000-4000-8000-000000000006',
  '00000000-0000-4000-8000-000000000107', false, 'engineering blocked from pharmacy opp (faculty)');
select pg_temp.summ_assert_opp('00000000-0000-4000-8000-000000000007',
  '00000000-0000-4000-8000-000000000107', true,  'pharmacy sees pharmacy opp');
select pg_temp.summ_assert_opp('00000000-0000-4000-8000-000000000007',
  '00000000-0000-4000-8000-000000000108', true,  'all-faculties opp visible');
select pg_temp.summ_assert_opp('00000000-0000-4000-8000-000000000008',
  '00000000-0000-4000-8000-000000000106', false, 'year-2 blocked from year-1 opp');
select pg_temp.summ_assert_opp('00000000-0000-4000-8000-000000000009',
  '00000000-0000-4000-8000-000000000104', false, 'not-onboarded sees no opp');
select pg_temp.summ_assert_opp('00000000-0000-4000-8000-000000000002',
  '00000000-0000-4000-8000-000000000106', false, 'secondary blocked from university opp (stage)');

-- Helpful-apps isolation, incl. the tracks-only pharmacy leak.
select pg_temp.summ_assert_uapp('00000000-0000-4000-8000-000000000006',
  'summ-test-pharm-tracks-university', false,
  'tracks-only pharmacy app must not leak to engineering');
select pg_temp.summ_assert_uapp('00000000-0000-4000-8000-000000000007',
  'summ-test-pharm-tracks-university', true,
  'tracks-only pharmacy app visible to pharmacy');
select pg_temp.summ_assert_uapp('00000000-0000-4000-8000-000000000006',
  'summ-test-pharm-faculties-university', false,
  'faculties pharmacy app blocked for engineering');
select pg_temp.summ_assert_uapp('00000000-0000-4000-8000-000000000001',
  'summ-test-help-youth', true, 'youth sees youth helpful app');
select pg_temp.summ_assert_uapp('00000000-0000-4000-8000-000000000001',
  'summ-test-help-secondary', false, 'youth blocked from secondary helpful app');
select pg_temp.summ_assert_uapp('00000000-0000-4000-8000-000000000002',
  'summ-test-help-secondary', true, 'secondary science sees secondary helpful app');
select pg_temp.summ_assert_uapp('00000000-0000-4000-8000-000000000004',
  'summ-test-help-secondary', false, 'literary blocked from science helpful app');
select pg_temp.summ_assert_uapp('00000000-0000-4000-8000-000000000009',
  'summ-test-help-secondary', false, 'not-onboarded sees no helpful app');

-- Ministry-apps stage isolation.
select pg_temp.summ_assert_mapp('00000000-0000-4000-8000-000000000002',
  'summ-test-ministry-secondary', true, 'secondary sees secondary ministry app');
select pg_temp.summ_assert_mapp('00000000-0000-4000-8000-000000000002',
  'summ-test-ministry-youth', false, 'secondary blocked from youth ministry app');
select pg_temp.summ_assert_mapp('00000000-0000-4000-8000-000000000001',
  'summ-test-ministry-youth', true, 'youth sees youth ministry app');
select pg_temp.summ_assert_mapp('00000000-0000-4000-8000-000000000006',
  'summ-test-ministry-secondary', false, 'university blocked from secondary ministry app');

-- Profile read isolation: own row only.
do $$
declare own_count integer; other_count integer;
begin
  perform set_config('request.jwt.claims',
    '{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated"}',
    true);
  perform set_config('request.jwt.claim.sub',
    '00000000-0000-4000-8000-000000000002', true);
  select count(*) into own_count from public.profiles
    where id = '00000000-0000-4000-8000-000000000002';
  select count(*) into other_count from public.profiles
    where id = '00000000-0000-4000-8000-000000000003';
  if own_count <> 1 or other_count <> 0 then
    raise exception 'FAIL profile isolation: own=% other=%',
      own_count, other_count;
  end if;
end $$;

reset role;

-- Clear the forged student claims so the locked-profile trigger
-- treats the constraint probes below as service-role writes and the
-- CHECK constraints (not the trigger) are what accept/reject them.
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select set_config('request.jwt.claim.sub', '', true);

-- public_stats free-app dedupe delta (see fixture comment: 9 rows,
-- 6 unique slug bases across stage rows and both directories).
do $$
declare before_count bigint; after_count bigint;
begin
  select free_apps into before_count from summ_test_baseline;
  select free_apps into after_count from public.public_stats();
  if after_count - before_count <> 6 then
    raise exception
      'FAIL public_stats dedupe: free_apps delta=% expected=6',
      after_count - before_count;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Constraint tests (202612190003), as the SQL-editor role.
-- ---------------------------------------------------------------------------
-- Older graduate birth year is accepted.
insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at
) values (
  '00000000-0000-4000-8000-000000000011',
  '00000000-0000-0000-0000-000000000000',
  'authenticated', 'authenticated', 'summ-test-11@example.invalid',
  '', now(), '{"provider":"email","providers":["email"]}'::jsonb,
  '{}'::jsonb, now(), now()
);
insert into public.profiles (
  id, email, role, stage, grade, education_system, track,
  governorate, birth_year, institution_name, onboarding_completed
) values (
  '00000000-0000-4000-8000-000000000011',
  'summ-test-11@example.invalid', 'student', 'university', 'graduate',
  'public_university', 'engineering', 'الدقهلية', 1960,
  'جامعة اختبار', true
);

do $$
begin
  -- Onboarded secondary without a track must be rejected.
  begin
    update public.profiles set track = null
      where id = '00000000-0000-4000-8000-000000000002';
    raise exception 'FAIL segment completeness: track-less onboarded secondary accepted';
  exception when check_violation then null;
  end;

  -- Unknown governorate must be rejected.
  begin
    update public.profiles set governorate = 'محافظة وهمية'
      where id = '00000000-0000-4000-8000-000000000002';
    raise exception 'FAIL governorate validity: unknown governorate accepted';
  exception when check_violation then null;
  end;

  -- Published opportunity with empty grades must be rejected.
  begin
    insert into public.opportunities (
      title, provider, description, category, stage, grades,
      deadline, application_url, source_url, status
    ) values (
      'SUMM test bad', 'Test', 'Test', 'training', 'secondary', '{}',
      current_date + 30, 'https://example.invalid/apply',
      'https://example.invalid/source', 'published');
    raise exception 'FAIL published completeness: empty grades accepted';
  exception when check_violation then null;
  end;

  -- Published paid opportunity must be rejected (free only).
  begin
    insert into public.opportunities (
      title, provider, description, category, stage, grades,
      deadline, application_url, source_url, status, is_free
    ) values (
      'SUMM test bad', 'Test', 'Test', 'training', 'secondary',
      array['secondary_1'], current_date + 30,
      'https://example.invalid/apply',
      'https://example.invalid/source', 'published', false);
    raise exception 'FAIL free-only: published paid opportunity accepted';
  exception when check_violation then null;
  end;

  -- Grade from another stage must be rejected.
  begin
    insert into public.opportunities (
      title, provider, description, category, stage, grades,
      deadline, application_url, source_url, status
    ) values (
      'SUMM test bad', 'Test', 'Test', 'training', 'secondary',
      array['year_1'], current_date + 30,
      'https://example.invalid/apply',
      'https://example.invalid/source', 'published');
    raise exception 'FAIL taxonomy: university grade on secondary opportunity accepted';
  exception when check_violation then null;
  end;

  -- Youth opportunity with tracks must be rejected.
  begin
    insert into public.opportunities (
      title, provider, description, category, stage, grades, tracks,
      deadline, application_url, source_url, status
    ) values (
      'SUMM test bad', 'Test', 'Test', 'competition', 'youth',
      array['preparatory_1'], array['general_science'],
      current_date + 30, 'https://example.invalid/apply',
      'https://example.invalid/source', 'published');
    raise exception 'FAIL taxonomy: youth opportunity with tracks accepted';
  exception when check_violation then null;
  end;

  -- Approved candidate without deadline must be rejected.
  begin
    insert into public.opportunity_candidates (
      status, title, stage, grades, deadline, source_url, fingerprint
    ) values (
      'approved', 'SUMM test bad candidate', 'secondary',
      array['secondary_1'], null, 'https://example.invalid/source',
      'summ-test-bad-approved');
    raise exception 'FAIL candidate completeness: approved without deadline accepted';
  exception when check_violation then null;
  end;
end $$;

-- Candidate price/age/nationality fields accept explicit values and
-- null is_free (unknown) without breaking ingestion.
insert into public.opportunity_candidates (
  status, title, stage, grades, deadline, source_url, fingerprint,
  is_free, price_note, min_age, max_age, nationality_requirement
) values (
  'needs_review', 'SUMM test candidate fields', 'secondary',
  array['secondary_1'], current_date + 30,
  'https://example.invalid/source', 'summ-test-candidate-fields',
  null, null, 12, 17, 'egyptian'
);

select 'SUMM RLS tests: PASS (isolation + public_stats dedupe + constraints; rolling back)' as result;

rollback;
