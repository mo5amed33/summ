-- Real platform-wide counters for the homepage.
--
-- RLS intentionally hides opportunities/apps/profiles from guests and
-- isolates them per student segment, so the frontend cannot count the
-- whole platform directly. This SECURITY DEFINER function returns only
-- three aggregate numbers and never exposes any row or user data:
--   opportunities: published and deadline today or later (Africa/Cairo),
--     so approving/publishing a discovery candidate increments it at once.
--   free_apps: published ministry + university apps whose pricing is
--     free/freemium (free account). Ministry rows are deduplicated by
--     slug without the stage suffix, because the same app has one row
--     per stage and must be counted once.
--   users: registered student profiles.
-- Safe to re-run.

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
        and deadline >= (now() at time zone 'Africa/Cairo')::date
    ),
    (
      select count(distinct regexp_replace(slug, '-(youth|secondary|university)$', ''))
      from public.ministry_apps
      where status = 'published'
        and pricing_model in ('free', 'freemium')
    ) + (
      select count(distinct slug)
      from public.university_apps
      where status = 'published'
        and pricing_model in ('free', 'freemium')
    ),
    (
      select count(*)
      from public.profiles
      where role = 'student'
    );
$$;

revoke all on function public.public_stats() from public;
grant execute on function public.public_stats() to anon, authenticated;
