-- SUMM RLS visibility write checks (2026-12-19). Idempotent; safe to
-- re-run. PREPARED ONLY: apply in the Supabase SQL editor (or supabase
-- db push) after 202612190003_remaining_fixes.sql, then run
-- supabase/tests/rls_isolation.sql and expect PASS. No data is changed
-- by this migration; it only replaces two visibility functions and the
-- owner policies on three personal tables.
--
-- Gaps closed (found by RLS verification):
--   1. Directory governorates were enforced only in the frontend.
--      202612190003 added university_apps.governorates and
--      ministry_apps.governorates, but neither visibility function
--      checked them, so a governorate-restricted directory row was
--      readable (and saveable) by every same-segment student through
--      the Data API. Both functions now apply the same rule as
--      opportunities: empty governorates = nationwide, otherwise the
--      student's profile governorate must match exactly (fail-closed
--      when unset). This also fixes saved_university_apps /
--      saved_ministry_apps inserts, which already delegate to these
--      functions. Admin directory management is unchanged (separate
--      is_admin() policies); the frontend filters stay as defense in
--      depth.
--   2. saved_opportunities / applications / reminders were owner-only
--      "for all" policies: any signed-in student who knew an
--      opportunity UUID could insert (or update into) a row pointing
--      at a draft or another segment's/governorate's opportunity.
--      They now follow the saved_university_apps pattern: read/delete
--      stay owner-only, while insert and update additionally require
--      public.opportunity_visible_to_me() for the referenced
--      opportunity (for a student: published + exact stage/grade/
--      system/track/governorate). The update check also closes the
--      opportunity_id-swap bypass around the insert check.
--      Existing rows pointing at an opportunity that later becomes
--      invisible (unpublished, segment change) remain readable and
--      deletable by their owner, but cannot be inserted or updated
--      until it is visible again. The backend writes these tables
--      with the service role (bypasses RLS) after its own visibility
--      recheck, so assistant save/reminder/application flows are
--      unaffected.

-- ---------------------------------------------------------------------------
-- 1. Directory governorate columns (already added by 202612190003;
--    repeated so this file is self-contained) + visibility functions
-- ---------------------------------------------------------------------------
alter table public.university_apps
  add column if not exists governorates text[] not null default '{}';
alter table public.ministry_apps
  add column if not exists governorates text[] not null default '{}';

-- Latest definition (202612190002, incl. university-stage tracks)
-- plus the governorate clause.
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
        and p.stage::text = target.stage
        and p.grade is not null
        and p.education_system is not null
        and (
          target.stage = 'youth'
          or p.track is not null
        )
        and (
          case
            when target.stage = 'university' then
              (cardinality(target.university_years) = 0 or p.grade = any(target.university_years))
              and (cardinality(target.faculties) = 0 or p.track = any(target.faculties))
              and (cardinality(target.tracks) = 0 or p.track = any(target.tracks))
            else
              (cardinality(target.grades) = 0 or p.grade = any(target.grades))
              and (
                target.stage = 'youth'
                or cardinality(target.tracks) = 0
                or p.track = any(target.tracks)
              )
          end
        )
        and (cardinality(target.education_systems) = 0 or p.education_system = any(target.education_systems))
        and (cardinality(target.governorates) = 0 or p.governorate = any(target.governorates))
    );
$$;

-- Latest definition (202612180001) plus the governorate clause.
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
        and (cardinality(target.governorates) = 0 or p.governorate = any(target.governorates))
    );
$$;

revoke execute on function public.university_app_visible_to_me(public.university_apps) from public, anon;
grant execute on function public.university_app_visible_to_me(public.university_apps)
  to authenticated, service_role;
revoke execute on function public.ministry_app_visible_to_me(public.ministry_apps) from public, anon;
grant execute on function public.ministry_app_visible_to_me(public.ministry_apps)
  to authenticated, service_role;

comment on table public.university_apps is
  'Helpful-apps directory, one stage per row; RLS enforces exact grade/year, system, track/faculty, and governorate visibility (empty arrays unrestricted within the stage).';
comment on table public.ministry_apps is
  'Stage-isolated ministry applications directory; each row belongs to one stage and empty eligibility arrays (incl. governorates) are unrestricted only within that stage.';

-- ---------------------------------------------------------------------------
-- 2. saved_opportunities / applications / reminders: insert and update
--    require the referenced opportunity to be visible to the writer.
--    Read/delete remain owner-only so a student can always inspect and
--    remove their own rows. Table grants already exist
--    (202612170001); RLS decides row access.
-- ---------------------------------------------------------------------------
drop policy if exists saved_own on public.saved_opportunities;
drop policy if exists saved_opportunities_read_own on public.saved_opportunities;
create policy saved_opportunities_read_own on public.saved_opportunities
for select using (user_id = auth.uid());
drop policy if exists saved_opportunities_insert_visible on public.saved_opportunities;
create policy saved_opportunities_insert_visible on public.saved_opportunities
for insert with check (
  user_id = auth.uid()
  and exists (
    select 1 from public.opportunities o
    where o.id = opportunity_id
      and public.opportunity_visible_to_me(o)
  )
);
drop policy if exists saved_opportunities_update_visible on public.saved_opportunities;
create policy saved_opportunities_update_visible on public.saved_opportunities
for update using (user_id = auth.uid())
with check (
  user_id = auth.uid()
  and exists (
    select 1 from public.opportunities o
    where o.id = opportunity_id
      and public.opportunity_visible_to_me(o)
  )
);
drop policy if exists saved_opportunities_delete_own on public.saved_opportunities;
create policy saved_opportunities_delete_own on public.saved_opportunities
for delete using (user_id = auth.uid());

drop policy if exists applications_own on public.applications;
drop policy if exists applications_read_own on public.applications;
create policy applications_read_own on public.applications
for select using (user_id = auth.uid());
drop policy if exists applications_insert_visible on public.applications;
create policy applications_insert_visible on public.applications
for insert with check (
  user_id = auth.uid()
  and exists (
    select 1 from public.opportunities o
    where o.id = opportunity_id
      and public.opportunity_visible_to_me(o)
  )
);
drop policy if exists applications_update_visible on public.applications;
create policy applications_update_visible on public.applications
for update using (user_id = auth.uid())
with check (
  user_id = auth.uid()
  and exists (
    select 1 from public.opportunities o
    where o.id = opportunity_id
      and public.opportunity_visible_to_me(o)
  )
);
drop policy if exists applications_delete_own on public.applications;
create policy applications_delete_own on public.applications
for delete using (user_id = auth.uid());

drop policy if exists reminders_own on public.reminders;
drop policy if exists reminders_read_own on public.reminders;
create policy reminders_read_own on public.reminders
for select using (user_id = auth.uid());
drop policy if exists reminders_insert_visible on public.reminders;
create policy reminders_insert_visible on public.reminders
for insert with check (
  user_id = auth.uid()
  and exists (
    select 1 from public.opportunities o
    where o.id = opportunity_id
      and public.opportunity_visible_to_me(o)
  )
);
drop policy if exists reminders_update_visible on public.reminders;
create policy reminders_update_visible on public.reminders
for update using (user_id = auth.uid())
with check (
  user_id = auth.uid()
  and exists (
    select 1 from public.opportunities o
    where o.id = opportunity_id
      and public.opportunity_visible_to_me(o)
  )
);
drop policy if exists reminders_delete_own on public.reminders;
create policy reminders_delete_own on public.reminders
for delete using (user_id = auth.uid());

comment on table public.saved_opportunities is
  'Saved opportunities; insert/update require current exact-segment visibility of the opportunity, read/delete are owner-only.';
comment on table public.applications is
  'Student application tracking; insert/update require current exact-segment visibility of the opportunity, read/delete are owner-only.';
comment on table public.reminders is
  'Deadline reminders; direct insert/update require current exact-segment visibility of the opportunity, read/delete are owner-only. Backend writes use the service role.';
