-- SUMM review fixes (2026-12-19). Idempotent; safe to re-run.
-- Run in the Supabase SQL editor (or supabase db push). Apply together
-- with the matching backend deploy: discovery reads
-- discovery_tombstones, and profile avatar_url/bio are written through
-- the Data API / backend profile patch.
--
-- Contents:
--   1. profiles.avatar_url + profiles.bio
--   2. Governorate isolation in opportunity RLS visibility
--   3. university_apps tracks honored for the university stage (RLS)
--   4. Discovery tombstones: rejected/deleted candidates never revive
--   5. Avatars storage bucket + policies (path: avatars/<user_id>/...)

-- ---------------------------------------------------------------------------
-- 1. Profile avatar + bio
-- ---------------------------------------------------------------------------
alter table public.profiles
  add column if not exists avatar_url text,
  add column if not exists bio text,
  add column if not exists links text[] not null default '{}';

alter table public.profiles
  drop constraint if exists profiles_avatar_url_length;
alter table public.profiles
  add constraint profiles_avatar_url_length
  check (avatar_url is null or char_length(avatar_url) <= 200000);

alter table public.profiles
  drop constraint if exists profiles_bio_length;
alter table public.profiles
  add constraint profiles_bio_length
  check (bio is null or char_length(bio) <= 500);

-- ---------------------------------------------------------------------------
-- 2. Governorate RLS for opportunities
-- Empty governorates = nationwide. A governorate-restricted opportunity
-- is visible only to a student whose profile governorate matches
-- exactly (fail-closed when unset). Admin/org-member management access
-- is unchanged; the backend applies the same rule in
-- opportunity_matches_student().
-- ---------------------------------------------------------------------------
create or replace function public.opportunity_visible_to_me(target public.opportunities)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_admin()
    or public.is_org_member(target.organization_id)
    or (
      target.status = 'published'
      and exists (
        select 1
        from public.profiles p
        where p.id = auth.uid()
          and p.role = 'student'
          and p.onboarding_completed
          and p.stage = target.stage
          and p.grade = any(target.grades)
          and (cardinality(target.education_systems) = 0 or p.education_system = any(target.education_systems))
          and (cardinality(target.tracks) = 0 or p.track = any(target.tracks))
          and (cardinality(target.governorates) = 0 or p.governorate = any(target.governorates))
      )
    );
$$;

-- ---------------------------------------------------------------------------
-- 3. university_apps tracks RLS
-- University-stage eligibility was enforced via `faculties` only, so a
-- row restricted through `tracks` alone (e.g. EPSF pharmacy) leaked to
-- every faculty. Honor `tracks` for the university stage too, and
-- backfill faculties from tracks for the known affected rows.
-- (Same hardening as SUMM-fix-epsf-tracks.sql, kept here so the
-- migration history and the live database converge.)
-- ---------------------------------------------------------------------------
update public.university_apps set faculties = tracks, updated_at = now()
where slug in (
  'who-academy-university',
  'epsf-university',
  'ipsf-university',
  'siemens-sce-university',
  'matlab-onramp-university',
  'schneider-university-university',
  'ieee-university'
) and stage = 'university' and cardinality(tracks) > 0;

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
    );
$$;

-- ---------------------------------------------------------------------------
-- 4. Discovery tombstones
-- Rejecting a candidate used to be undone by deleting its row (the
-- admin UI deletes on reject): the next discovery run re-inserted the
-- same announcement as new. A tombstone row is now written by trigger
-- on reject AND on delete, and discovery checks tombstones (by
-- fingerprint, normalized URL, or title+provider) before inserting.
-- To deliberately allow an announcement back, an admin deletes its
-- tombstone row (or un-rejects the candidate, which clears it).
-- ---------------------------------------------------------------------------
create table if not exists public.discovery_tombstones (
  id uuid primary key default gen_random_uuid(),
  fingerprint text not null unique,
  source_url text,
  source_url_normalized text,
  application_url text,
  application_url_normalized text,
  title text,
  title_normalized text,
  provider text,
  provider_normalized text,
  reason text not null default 'deleted'
    check (reason in ('rejected', 'deleted')),
  candidate_id uuid,
  reviewed_by uuid references public.profiles(id) on delete set null,
  seen_count integer not null default 0 check (seen_count >= 0),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

create index if not exists discovery_tombstones_source_url_idx
  on public.discovery_tombstones(source_url_normalized);
create index if not exists discovery_tombstones_application_url_idx
  on public.discovery_tombstones(application_url_normalized);
create index if not exists discovery_tombstones_title_idx
  on public.discovery_tombstones(title_normalized);

alter table public.discovery_tombstones enable row level security;

drop policy if exists discovery_tombstones_admin_all
  on public.discovery_tombstones;
create policy discovery_tombstones_admin_all
  on public.discovery_tombstones
  for all using (public.is_admin()) with check (public.is_admin());

revoke all on public.discovery_tombstones from anon;
grant select, insert, update, delete
  on public.discovery_tombstones to authenticated;
grant all on public.discovery_tombstones to service_role;

comment on table public.discovery_tombstones is
  'Rejected/deleted discovery candidates. Written by trigger on opportunity_candidates reject/delete; discovery reads it so those announcements never revive. Delete a row to allow rediscovery.';

-- Normalized columns are a best-effort index aid (lower/trim); the
-- backend re-normalizes the raw URL/title with the exact dedupe rules.
create or replace function public.record_discovery_tombstone()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  row_data public.opportunity_candidates;
  tomb_reason text;
begin
  if tg_op = 'DELETE' then
    row_data := old;
    tomb_reason := case when old.status = 'rejected'
                        then 'rejected' else 'deleted' end;
  elsif tg_op = 'UPDATE' then
    if old.status = 'rejected' and new.status <> 'rejected' then
      -- Admin explicitly revived the candidate: clear its tombstone.
      delete from public.discovery_tombstones
      where fingerprint = new.fingerprint;
      return new;
    end if;
    if new.status <> 'rejected' or old.status = 'rejected' then
      return new;
    end if;
    row_data := new;
    tomb_reason := 'rejected';
  else -- INSERT
    if new.status <> 'rejected' then
      return new;
    end if;
    row_data := new;
    tomb_reason := 'rejected';
  end if;

  insert into public.discovery_tombstones (
    fingerprint, source_url, source_url_normalized,
    application_url, application_url_normalized,
    title, title_normalized, provider, provider_normalized,
    reason, candidate_id, reviewed_by, last_seen_at
  ) values (
    row_data.fingerprint,
    row_data.source_url, lower(btrim(row_data.source_url)),
    row_data.application_url,
    nullif(lower(btrim(coalesce(row_data.application_url, ''))), ''),
    row_data.title, lower(btrim(row_data.title)),
    row_data.provider,
    nullif(lower(btrim(coalesce(row_data.provider, ''))), ''),
    tomb_reason, row_data.id, row_data.reviewed_by, now()
  )
  on conflict (fingerprint) do update set
    source_url = excluded.source_url,
    source_url_normalized = excluded.source_url_normalized,
    application_url = excluded.application_url,
    application_url_normalized = excluded.application_url_normalized,
    title = excluded.title,
    title_normalized = excluded.title_normalized,
    provider = excluded.provider,
    provider_normalized = excluded.provider_normalized,
    reason = excluded.reason,
    candidate_id = excluded.candidate_id,
    reviewed_by = excluded.reviewed_by,
    last_seen_at = now();

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists opportunity_candidates_tombstone
  on public.opportunity_candidates;
create trigger opportunity_candidates_tombstone
after insert or update of status or delete
on public.opportunity_candidates
for each row execute function public.record_discovery_tombstone();

-- Backfill: candidates already rejected before this migration.
insert into public.discovery_tombstones (
  fingerprint, source_url, source_url_normalized,
  application_url, application_url_normalized,
  title, title_normalized, provider, provider_normalized,
  reason, candidate_id, reviewed_by, last_seen_at
)
select
  fingerprint,
  source_url, lower(btrim(source_url)),
  application_url,
  nullif(lower(btrim(coalesce(application_url, ''))), ''),
  title, lower(btrim(title)),
  provider, nullif(lower(btrim(coalesce(provider, ''))), ''),
  'rejected', id, reviewed_by, now()
from public.opportunity_candidates
where status = 'rejected'
on conflict (fingerprint) do nothing;

-- ---------------------------------------------------------------------------
-- 5. Avatars storage bucket + policies
-- Public-read bucket (avatar images are shown in the UI); each student
-- may only write inside their own folder: avatars/<auth.uid()>/...
-- Store the resulting public URL in profiles.avatar_url.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'avatars', 'avatars', true, 2097152,
  array['image/png', 'image/jpeg', 'image/webp', 'image/gif']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists avatars_public_read on storage.objects;
create policy avatars_public_read on storage.objects
  for select using (bucket_id = 'avatars');

drop policy if exists avatars_insert_own on storage.objects;
create policy avatars_insert_own on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_admin()
    )
  );

drop policy if exists avatars_update_own on storage.objects;
create policy avatars_update_own on storage.objects
  for update to authenticated
  using (
    bucket_id = 'avatars'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_admin()
    )
  )
  with check (
    bucket_id = 'avatars'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_admin()
    )
  );

drop policy if exists avatars_delete_own on storage.objects;
create policy avatars_delete_own on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'avatars'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_admin()
    )
  );
