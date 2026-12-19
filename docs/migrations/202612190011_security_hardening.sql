-- SUMM security hardening (prepared 2026-12-19, NOT executed live).
--
-- Scope (only these four items; nothing else is touched):
--   A. Avatars bucket listing: drop the public SELECT policy on
--      storage.objects so anon/authenticated can no longer list/enumerate
--      every user's avatar folder. The bucket stays public=true, so
--      existing getPublicUrl <img> URLs keep working (public download
--      bypasses RLS). A narrow own-folder SELECT policy replaces it so
--      the owner's upload-with-upsert / remove flows keep working
--      (Supabase Storage upsert needs to see the existing own object).
--   B. Trigger functions: revoke EXECUTE from public/anon/authenticated
--      (they only ever run via their triggers; trigger firing does not
--      require the invoking user to hold EXECUTE -- same precedent as
--      set_updated_at() in 202612180001). service_role keeps EXECUTE.
--   C. Admin helpers (summ_admin_diagnostics,
--      summ_reconcile_university_apps): revoke EXECUTE from
--      public/anon/authenticated, keep service_role. No frontend/backend
--      RPC caller exists (verified by grep 2026-12-19); Mohamed runs
--      them from the SQL editor (postgres role), which is unaffected.
--      Their internal is_admin() guard stays as defence in depth.
--   D. Taxonomy helpers: revoke EXECUTE from public/anon only.
--      authenticated + service_role KEEP execute on purpose: these
--      functions are referenced by CHECK constraints
--      (opportunities/candidates/university_apps/ministry_apps) and by
--      the invoker-rights recompute_candidate_computed() trigger, which
--      run with the invoking user's privileges. Revoking authenticated
--      would break admin publish/edit flows. Anon RPC access is removed.
--
-- Explicitly NOT touched: is_admin()/is_org_member()/has_org_role()/
-- *_visible_to_me() (RLS policies call them as the invoking role --
-- revoking authenticated would break RLS), public_stats() (intentional
-- anon aggregate), the unknown live-only functions
-- (assign_opportunity_to_profile / get_or_create_profile /
-- recalculate_opportunity_match -- not in this repo; see
-- docs/SUMM-SECURITY-FIX-20261219.md), org_settings, any table data,
-- any bucket setting, avatars_insert/update/delete_own policies.
--
-- Idempotent: safe to re-run; missing objects are skipped with a NOTICE
-- instead of aborting (live/repo drift is documented, so a missing
-- function must not block the rest). Atomic: wrapped in one transaction,
-- so a failure applies nothing.
--
-- Prerequisites before running live (Mohamed's approval required):
--   1. Fresh verified backup (docs/SUMM-BACKUP-RESTORE.md).
--   2. Read-only live dump compared with the repo (drift check).
-- Rollback: docs/migrations/202612190011_security_hardening_rollback.sql

begin;

-- ---------------------------------------------------------------------------
-- A. Avatars: stop bucket listing, keep public image URLs + owner flows
-- ---------------------------------------------------------------------------
do $$
begin
  if to_regclass('storage.objects') is null then
    raise notice 'SUMM 009: storage.objects not found, skipping avatars policy change';
    return;
  end if;

  -- Removes anon/authenticated listing of the whole bucket.
  execute 'drop policy if exists avatars_public_read on storage.objects';

  -- Own-folder-only SELECT: a signed-in student can see/list only
  -- avatars/<their uid>/... (needed for upload upsert + remove of their
  -- own photo); admins keep full visibility. Nobody else can enumerate.
  execute 'drop policy if exists avatars_select_own on storage.objects';
  execute $policy$
    create policy avatars_select_own on storage.objects
      for select to authenticated
      using (
        bucket_id = 'avatars'
        and (
          (storage.foldername(name))[1] = auth.uid()::text
          or public.is_admin()
        )
      )
  $policy$;
end $$;

-- ---------------------------------------------------------------------------
-- B + C. Trigger functions and admin helpers:
-- revoke from public/anon/authenticated, grant service_role only.
-- ---------------------------------------------------------------------------
do $$
declare
  sig text;
  revoke_roles text;
begin
  -- Only revoke from roles that exist (Supabase has all three; a plain
  -- local Postgres used for testing may not).
  select string_agg(quote_ident(rolname), ', ')
    into revoke_roles
    from pg_roles
   where rolname in ('anon', 'authenticated');

  foreach sig in array array[
    -- B. Trigger functions (SECURITY DEFINER ones were Advisor-flagged
    --    as anon/authenticated-executable via the default PUBLIC grant).
    'public.prevent_locked_profile_change()',
    'public.record_discovery_tombstone()',
    'public.recompute_candidate_computed()',
    -- C. Admin helpers (internal is_admin() guard remains).
    'public.summ_admin_diagnostics(integer, integer)',
    'public.summ_reconcile_university_apps(boolean)'
  ] loop
    if to_regprocedure(sig) is null then
      raise notice 'SUMM 009: % not found, skipping', sig;
      continue;
    end if;
    execute format('revoke all on function %s from public', sig);
    if revoke_roles is not null then
      execute format('revoke all on function %s from %s', sig, revoke_roles);
    end if;
    if exists (select 1 from pg_roles where rolname = 'service_role') then
      execute format('grant execute on function %s to service_role', sig);
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- D. Taxonomy / candidate helpers: revoke public/anon, keep
-- authenticated + service_role (CHECK constraints + invoker trigger
-- execute these as the invoking user; see header).
-- ---------------------------------------------------------------------------
do $$
declare
  sig text;
  keep_roles text;
begin
  select string_agg(quote_ident(rolname), ', ')
    into keep_roles
    from pg_roles
   where rolname in ('authenticated', 'service_role');

  foreach sig in array array[
    'public.summ_stage_grades(text)',
    'public.summ_stage_systems(text)',
    'public.summ_stage_tracks(text)',
    'public.summ_taxonomy_valid(text, text[], text[], text[])',
    'public.summ_candidate_missing_fields(public.opportunity_candidates)'
  ] loop
    if to_regprocedure(sig) is null then
      raise notice 'SUMM 009: % not found, skipping', sig;
      continue;
    end if;
    execute format('revoke all on function %s from public', sig);
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('revoke all on function %s from anon', sig);
    end if;
    if keep_roles is not null then
      execute format('grant execute on function %s to %s', sig, keep_roles);
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Self-verification: fail (and roll back everything) if the end state is
-- not exactly the intended one for objects that exist.
-- ---------------------------------------------------------------------------
do $$
declare
  sig text;
  proc_oid oid;
begin
  -- B + C: neither anon nor authenticated may execute.
  foreach sig in array array[
    'public.prevent_locked_profile_change()',
    'public.record_discovery_tombstone()',
    'public.recompute_candidate_computed()',
    'public.summ_admin_diagnostics(integer, integer)',
    'public.summ_reconcile_university_apps(boolean)'
  ] loop
    proc_oid := to_regprocedure(sig);
    if proc_oid is null then continue; end if;
    if exists (select 1 from pg_roles where rolname = 'anon')
       and has_function_privilege('anon', proc_oid, 'execute') then
      raise exception 'SUMM 009 verify failed: anon can still execute %', sig;
    end if;
    if exists (select 1 from pg_roles where rolname = 'authenticated')
       and has_function_privilege('authenticated', proc_oid, 'execute') then
      raise exception 'SUMM 009 verify failed: authenticated can still execute %', sig;
    end if;
  end loop;

  -- D: anon may not execute; authenticated must still be able to
  -- (otherwise CHECK constraints / candidate edits would break).
  foreach sig in array array[
    'public.summ_stage_grades(text)',
    'public.summ_stage_systems(text)',
    'public.summ_stage_tracks(text)',
    'public.summ_taxonomy_valid(text, text[], text[], text[])',
    'public.summ_candidate_missing_fields(public.opportunity_candidates)'
  ] loop
    proc_oid := to_regprocedure(sig);
    if proc_oid is null then continue; end if;
    if exists (select 1 from pg_roles where rolname = 'anon')
       and has_function_privilege('anon', proc_oid, 'execute') then
      raise exception 'SUMM 009 verify failed: anon can still execute %', sig;
    end if;
    if exists (select 1 from pg_roles where rolname = 'authenticated')
       and not has_function_privilege('authenticated', proc_oid, 'execute') then
      raise exception 'SUMM 009 verify failed: authenticated lost execute on % (would break CHECK constraints)', sig;
    end if;
  end loop;

  -- A: the public listing policy must be gone.
  if to_regclass('storage.objects') is not null
     and exists (select 1 from pg_policies
                  where schemaname = 'storage'
                    and tablename = 'objects'
                    and policyname = 'avatars_public_read') then
    raise exception 'SUMM 009 verify failed: avatars_public_read still exists';
  end if;

  raise notice 'SUMM 009: security hardening applied and verified';
end $$;

commit;

-- Post-run manual checks (read-only, run separately after commit):
--   select proname, has_function_privilege('anon', oid, 'execute') as anon_exec,
--          has_function_privilege('authenticated', oid, 'execute') as auth_exec
--   from pg_proc where pronamespace = 'public'::regnamespace
--     and (proname like 'summ\_%' or proname in
--         ('prevent_locked_profile_change','record_discovery_tombstone',
--          'recompute_candidate_computed'))
--   order by proname;
--   select policyname, roles, cmd, qual from pg_policies
--   where schemaname = 'storage' and tablename = 'objects'
--   order by policyname;
--   select public.summ_admin_diagnostics();  -- SQL editor: still works
