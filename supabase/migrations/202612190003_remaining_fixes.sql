-- SUMM remaining DB fixes (2026-12-19). Idempotent; safe to re-run.
-- Run in the Supabase SQL editor (or `supabase db push`) AFTER
-- 202612190002_review_fixes.sql. A copy for manual runs lives at
-- ~/workspace/your_files/SUMM-remaining-fixes.sql (same content).
--
-- Contents:
--   1. profiles.birth_year: allow older graduates (was 1990..2100).
--   2. profiles segment completeness when onboarding_completed
--      (stage+grade+system always; track required for secondary and
--      university, forbidden for youth) + governorate must be one of
--      the 27 Egyptian governorates (Arabic names, as stored today).
--   3. opportunities: is_free flag (SUMM publishes free opportunities
--      only) + price_note / min_age / max_age /
--      nationality_requirement; published rows must be complete
--      (non-blank title/provider/description/category, https
--      application+source URLs, non-empty grades, deadline present);
--      grades/education_systems/tracks must belong to the row's stage
--      taxonomy; governorates must be valid governorate names.
--   4. opportunity_candidates: same price/age/nationality fields
--      (is_free nullable = unknown until admin review) and an
--      approved candidate must carry stage + grades + deadline.
--      Candidate governorates are deliberately NOT constrained to the
--      27 names: extraction is raw, and rejecting an insert would
--      break discovery ingestion instead of flagging it for review.
--   5. public_stats(): free_apps deduplicates by slug base (stage
--      suffix stripped) across BOTH directories, so the same app
--      seeded per stage and/or in both directories counts once.
--
-- Safety on live data: every constraint that existing rows could
-- violate is added NOT VALID (enforced immediately for new/updated
-- rows) and then a validation is attempted; if legacy rows violate
-- it, the migration still succeeds, prints a NOTICE naming the
-- constraint, and the constraint stays NOT VALID until the rows are
-- fixed and `alter table ... validate constraint ...` is re-run.
-- Taxonomy-validity is enforced on opportunities (admin-editable) but
-- intentionally not on profiles: stage fields are locked for students,
-- so a legacy value would brick every profile update with no
-- self-service fix. The frontend isSegmentComplete() remains the
-- profile taxonomy check; the DB enforces completeness + governorate.

-- ---------------------------------------------------------------------------
-- 1. Birth year: older graduates (university stage includes graduates)
-- ---------------------------------------------------------------------------
do $$
declare
  c record;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = 'public.profiles'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%birth_year%'
      and conname <> 'profiles_birth_year_range'
  loop
    execute format('alter table public.profiles drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.profiles
  drop constraint if exists profiles_birth_year_range;
alter table public.profiles
  add constraint profiles_birth_year_range
  check (birth_year is null or birth_year between 1940 and 2100);

comment on column public.profiles.birth_year is
  'Optional. 1940..2100 so older graduates are not rejected (was 1990..2100).';

-- ---------------------------------------------------------------------------
-- 2. Profile segment completeness + valid governorate
-- ---------------------------------------------------------------------------
alter table public.profiles
  drop constraint if exists student_segment_required;
alter table public.profiles
  add constraint student_segment_required check (
    role <> 'student'
    or not onboarding_completed
    or (
      stage is not null
      and grade is not null and btrim(grade) <> ''
      and education_system is not null and btrim(education_system) <> ''
      and (
        (stage = 'youth' and (track is null or btrim(track) = ''))
        or (stage in ('secondary', 'university')
            and track is not null and btrim(track) <> '')
      )
    )
  ) not valid;

alter table public.profiles
  drop constraint if exists profiles_governorate_valid;
alter table public.profiles
  add constraint profiles_governorate_valid check (
    governorate is null
    or governorate in (
      'القاهرة', 'الجيزة', 'الإسكندرية', 'القليوبية', 'الدقهلية',
      'الشرقية', 'الغربية', 'المنوفية', 'البحيرة', 'كفر الشيخ',
      'دمياط', 'بورسعيد', 'الإسماعيلية', 'السويس', 'الفيوم',
      'بني سويف', 'المنيا', 'أسيوط', 'سوهاج', 'قنا', 'الأقصر',
      'أسوان', 'البحر الأحمر', 'الوادي الجديد', 'مطروح',
      'شمال سيناء', 'جنوب سيناء'
    )
  ) not valid;

-- ---------------------------------------------------------------------------
-- 3. Opportunities: free flag, price/age/nationality, published
--    completeness, stage taxonomy, valid governorates
-- ---------------------------------------------------------------------------
alter table public.opportunities
  add column if not exists is_free boolean not null default true,
  add column if not exists price_note text,
  add column if not exists min_age integer,
  add column if not exists max_age integer,
  add column if not exists nationality_requirement text;

alter table public.opportunities
  drop constraint if exists opportunities_price_note_length;
alter table public.opportunities
  add constraint opportunities_price_note_length
  check (price_note is null or char_length(price_note) <= 500);

alter table public.opportunities
  drop constraint if exists opportunities_age_range;
alter table public.opportunities
  add constraint opportunities_age_range check (
    (min_age is null or min_age between 3 and 100)
    and (max_age is null or max_age between 3 and 100)
    and (min_age is null or max_age is null or min_age <= max_age)
  );

alter table public.opportunities
  drop constraint if exists opportunities_nationality_length;
alter table public.opportunities
  add constraint opportunities_nationality_length
  check (nationality_requirement is null
         or char_length(btrim(nationality_requirement)) between 1 and 120);

alter table public.opportunities
  drop constraint if exists opportunities_deadline_sane;
alter table public.opportunities
  add constraint opportunities_deadline_sane
  check (deadline between date '2020-01-01' and date '2100-01-01') not valid;

-- Published = student-visible, so it must be complete and free.
-- (deadline/grades are already NOT NULL / non-empty from the
-- foundation migration; this restates them with the rest so the
-- rule survives any future column relaxation.)
alter table public.opportunities
  drop constraint if exists opportunities_published_complete;
alter table public.opportunities
  add constraint opportunities_published_complete check (
    status <> 'published'
    or (
      is_free
      and deadline is not null
      and cardinality(grades) > 0
      and btrim(title) <> ''
      and btrim(provider) <> ''
      and btrim(description) <> ''
      and btrim(category) <> ''
      and application_url ~* '^https://'
      and source_url ~* '^https://'
    )
  ) not valid;

alter table public.opportunities
  drop constraint if exists opportunities_grades_valid_for_stage;
alter table public.opportunities
  add constraint opportunities_grades_valid_for_stage check (
    case stage
      when 'youth' then grades <@ array[
        'nursery', 'pre_kg', 'kg1', 'kg2',
        'primary_1', 'primary_2', 'primary_3',
        'primary_4', 'primary_5', 'primary_6',
        'preparatory_1', 'preparatory_2', 'preparatory_3']::text[]
      when 'secondary' then grades <@ array[
        'secondary_1', 'secondary_2', 'secondary_3']::text[]
      when 'university' then grades <@ array[
        'year_1', 'year_2', 'year_3', 'year_4', 'year_5', 'year_6',
        'graduate']::text[]
    end
  ) not valid;

-- Empty education_systems = every system within the stage (unchanged).
alter table public.opportunities
  drop constraint if exists opportunities_systems_valid_for_stage;
alter table public.opportunities
  add constraint opportunities_systems_valid_for_stage check (
    case stage
      when 'youth' then education_systems <@ array[
        'government_arabic', 'official_languages',
        'distinguished_official_languages', 'private_arabic',
        'private_languages', 'national_arabic', 'national_languages',
        'egyptian_japanese', 'nile_schools',
        'government_international_ips', 'government_international_eis',
        'azhari_ordinary', 'azhari_model', 'azhari_private',
        'azhari_languages', 'quran_readings_institutes', 'ig',
        'american', 'ib', 'french', 'german', 'italian',
        'canadian_other_international',
        'special_education_inclusion']::text[]
      when 'secondary' then education_systems <@ array[
        'general', 'egyptian_baccalaureate', 'stem', 'azhari',
        'technical', 'applied_technology', 'dual_education',
        'international', 'nile_schools', 'military', 'sports']::text[]
      when 'university' then education_systems <@ array[
        'public_university', 'private_university',
        'national_university', 'technological_university',
        'azhar_university', 'foreign_branch', 'higher_institute',
        'academy']::text[]
    end
  ) not valid;

-- Empty tracks = every track/faculty within the stage (unchanged);
-- youth has no tracks at all.
alter table public.opportunities
  drop constraint if exists opportunities_tracks_valid_for_stage;
alter table public.opportunities
  add constraint opportunities_tracks_valid_for_stage check (
    case stage
      when 'youth' then cardinality(tracks) = 0
      when 'secondary' then tracks <@ array[
        'general_science', 'general_math', 'general_literary',
        'general_not_yet_chosen',
        'baccalaureate_medicine_life_sciences',
        'baccalaureate_engineering_computer_science',
        'baccalaureate_business', 'baccalaureate_arts_literature',
        'stem', 'azhari_science', 'azhari_literary',
        'technical_industrial', 'technical_commercial',
        'technical_agricultural', 'technical_hotel',
        'technical_nursing', 'applied_technology',
        'dual_education_training', 'ig', 'american_diploma', 'ib',
        'french', 'german', 'italian',
        'canadian_other_international', 'nile_schools',
        'military_aviation', 'military_nursing',
        'sports_outstanding_athletes']::text[]
      when 'university' then tracks <@ array[
        'medicine', 'dentistry', 'pharmacy', 'nursing',
        'veterinary_medicine', 'engineering', 'computer_science',
        'science', 'agriculture', 'commerce_business',
        'economics_political_science', 'law', 'arts', 'education',
        'languages_translation', 'media', 'fine_applied_arts',
        'tourism_hotels', 'physical_education',
        'other_college']::text[]
    end
  ) not valid;

-- Empty governorates = nationwide (unchanged).
alter table public.opportunities
  drop constraint if exists opportunities_governorates_valid;
alter table public.opportunities
  add constraint opportunities_governorates_valid check (
    governorates <@ array[
      'القاهرة', 'الجيزة', 'الإسكندرية', 'القليوبية', 'الدقهلية',
      'الشرقية', 'الغربية', 'المنوفية', 'البحيرة', 'كفر الشيخ',
      'دمياط', 'بورسعيد', 'الإسماعيلية', 'السويس', 'الفيوم',
      'بني سويف', 'المنيا', 'أسيوط', 'سوهاج', 'قنا', 'الأقصر',
      'أسوان', 'البحر الأحمر', 'الوادي الجديد', 'مطروح',
      'شمال سيناء', 'جنوب سيناء']::text[]
  ) not valid;

comment on column public.opportunities.is_free is
  'SUMM publishes free opportunities only; published rows must have is_free=true (opportunities_published_complete).';
comment on column public.opportunities.nationality_requirement is
  'Free text, e.g. egyptian / any / explicit wording from the source. Null = not stated.';
comment on column public.opportunities.min_age is
  'Optional explicit age eligibility from the source; null = not stated. Never guessed.';

-- ---------------------------------------------------------------------------
-- 4. Candidates: price/age/nationality fields + approved completeness
--    Apply this SQL before any backend build that writes the new
--    columns; older backends simply leave them null.
-- ---------------------------------------------------------------------------
alter table public.opportunity_candidates
  add column if not exists is_free boolean,
  add column if not exists price_note text,
  add column if not exists min_age integer,
  add column if not exists max_age integer,
  add column if not exists nationality_requirement text;

alter table public.opportunity_candidates
  drop constraint if exists opportunity_candidates_price_note_length;
alter table public.opportunity_candidates
  add constraint opportunity_candidates_price_note_length
  check (price_note is null or char_length(price_note) <= 500);

alter table public.opportunity_candidates
  drop constraint if exists opportunity_candidates_age_range;
alter table public.opportunity_candidates
  add constraint opportunity_candidates_age_range check (
    (min_age is null or min_age between 3 and 100)
    and (max_age is null or max_age between 3 and 100)
    and (min_age is null or max_age is null or min_age <= max_age)
  );

alter table public.opportunity_candidates
  drop constraint if exists opportunity_candidates_nationality_length;
alter table public.opportunity_candidates
  add constraint opportunity_candidates_nationality_length
  check (nationality_requirement is null
         or char_length(btrim(nationality_requirement)) between 1 and 120);

alter table public.opportunity_candidates
  drop constraint if exists opportunity_candidates_approved_complete;
alter table public.opportunity_candidates
  add constraint opportunity_candidates_approved_complete check (
    status <> 'approved'
    or (
      stage is not null
      and cardinality(grades) > 0
      and deadline is not null
    )
  ) not valid;

comment on column public.opportunity_candidates.is_free is
  'Null = price not established yet; false = paid (must not be approved as a SUMM opportunity); true = explicitly free.';

-- ---------------------------------------------------------------------------
-- 5. public_stats(): dedupe free apps across stage rows AND both
--    directories. Slug base = slug with one trailing stage suffix
--    (-youth/-secondary/-university) stripped, e.g.
--    ekb-students-youth + ekb-students-secondary = 1, and the same
--    base in ministry_apps and university_apps = 1. (Same app under
--    two unrelated slug bases still counts twice; keep slug bases
--    aligned when seeding the same app in both directories.)
-- ---------------------------------------------------------------------------
create or replace function public.public_stats()
returns table (
  opportunities bigint,
  free_apps bigint,
  users bigint
)
language sql
stable
security definer
set search_path = public
as $$
  select
    (
      select count(*)
      from public.opportunities
      where status = 'published'
        and is_free
        and deadline >= (now() at time zone 'Africa/Cairo')::date
    ),
    (
      select count(distinct base_slug)
      from (
        select regexp_replace(slug, '-(youth|secondary|university)$', '')
                 as base_slug
        from public.ministry_apps
        where status = 'published'
          and pricing_model in ('free', 'freemium')
        union
        select regexp_replace(slug, '-(youth|secondary|university)$', '')
        from public.university_apps
        where status = 'published'
          and pricing_model in ('free', 'freemium')
      ) deduped
    ),
    (
      select count(*)
      from public.profiles
      where role = 'student'
    );
$$;

revoke all on function public.public_stats() from public;
grant execute on function public.public_stats() to anon, authenticated;

comment on function public.public_stats() is
  'Homepage counters only (no row/user data): published free still-open opportunities; published free/freemium apps deduplicated by slug base across stage rows and both directories; registered students.';

-- ---------------------------------------------------------------------------
-- 6. Try to validate the NOT VALID constraints. Legacy violations do
--    not fail the migration: they are reported as NOTICEs and the
--    constraint keeps enforcing new/updated rows until fixed.
-- ---------------------------------------------------------------------------
do $$
declare
  item record;
begin
  for item in
    select * from (values
      ('public.profiles', 'student_segment_required'),
      ('public.profiles', 'profiles_governorate_valid'),
      ('public.profiles', 'profiles_institution_required_when_onboarded'),
      ('public.opportunities', 'opportunities_deadline_sane'),
      ('public.opportunities', 'opportunities_published_complete'),
      ('public.opportunities', 'opportunities_grades_valid_for_stage'),
      ('public.opportunities', 'opportunities_systems_valid_for_stage'),
      ('public.opportunities', 'opportunities_tracks_valid_for_stage'),
      ('public.opportunities', 'opportunities_governorates_valid'),
      ('public.opportunity_candidates',
       'opportunity_candidates_approved_complete')
    ) as t(table_name, constraint_name)
  loop
    if exists (
      select 1 from pg_constraint
      where conrelid = item.table_name::regclass
        and conname = item.constraint_name
        and not convalidated
    ) then
      begin
        execute format('alter table %s validate constraint %I',
                       item.table_name, item.constraint_name);
        raise notice 'SUMM: constraint % on % validated.',
          item.constraint_name, item.table_name;
      exception when check_violation then
        raise notice 'SUMM: constraint % on % NOT validated yet - existing rows violate it. Fix them, then run: alter table % validate constraint %;',
          item.constraint_name, item.table_name,
          item.table_name, item.constraint_name;
      end;
    end if;
  end loop;
end $$;

-- Stage-change review reason shown to the student; app governorate restriction.
alter table public.stage_change_requests add column if not exists review_reason text;
alter table public.stage_change_requests drop constraint if exists stage_change_review_reason_length;
alter table public.stage_change_requests add constraint stage_change_review_reason_length check (review_reason is null or char_length(review_reason) <= 1000);
alter table public.university_apps add column if not exists governorates text[] not null default '{}';
alter table public.ministry_apps add column if not exists governorates text[] not null default '{}';
