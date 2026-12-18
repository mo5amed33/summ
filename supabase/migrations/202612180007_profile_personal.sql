-- Personal profile additions: mandatory institution name, skills, avatar.
-- Safe to run once; existing users keep working and are prompted in
-- Settings to fill the institution name (constraint added NOT VALID so
-- existing completed profiles are not rejected before backfill).
alter table public.profiles
  add column if not exists institution_name text,
  add column if not exists skills text[] not null default '{}',
  add column if not exists avatar_style text;

alter table public.profiles
  drop constraint if exists profiles_institution_name_length;
alter table public.profiles
  add constraint profiles_institution_name_length
  check (institution_name is null or char_length(trim(institution_name)) between 3 and 160);

alter table public.profiles
  drop constraint if exists profiles_institution_required_when_onboarded;
alter table public.profiles
  add constraint profiles_institution_required_when_onboarded
  check (
    role <> 'student'
    or not onboarding_completed
    or (institution_name is not null and char_length(trim(institution_name)) >= 3)
  ) not valid;
-- After existing students fill institution_name from Settings, run:
-- alter table public.profiles validate constraint profiles_institution_required_when_onboarded;
