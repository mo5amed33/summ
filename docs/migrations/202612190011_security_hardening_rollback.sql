-- Rollback for 202612190011_security_hardening.sql
-- (prepared 2026-12-19, NOT executed live).
--
-- Restores the exact pre-009 grant/policy state defined by the earlier
-- migrations. Only run this if 009 was applied and a regression is
-- confirmed. Idempotent; atomic. Note: this deliberately re-opens the
-- avatars bucket listing and the default PUBLIC execute grants, so treat
-- it as a temporary step while fixing forward, not a resting state.

begin;

-- A. Avatars: remove own-folder SELECT, restore public-read listing
--    policy exactly as created in 202612190002_review_fixes.sql.
do $$
begin
  if to_regclass('storage.objects') is null then
    raise notice 'SUMM 009 rollback: storage.objects not found, skipping';
    return;
  end if;
  execute 'drop policy if exists avatars_select_own on storage.objects';
  execute 'drop policy if exists avatars_public_read on storage.objects';
  execute $policy$
    create policy avatars_public_read on storage.objects
      for select using (bucket_id = 'avatars')
  $policy$;
end $$;

-- B. Trigger functions: back to default PUBLIC execute (pre-009 state:
--    no grant statements existed for these three).
-- C. Admin helpers: back to authenticated + service_role
--    (202612190007 grant statements).
-- D. Taxonomy helpers: back to default PUBLIC execute.
do $$
declare
  sig text;
begin
  foreach sig in array array[
    'public.prevent_locked_profile_change()',
    'public.record_discovery_tombstone()',
    'public.recompute_candidate_computed()',
    'public.summ_stage_grades(text)',
    'public.summ_stage_systems(text)',
    'public.summ_stage_tracks(text)',
    'public.summ_taxonomy_valid(text, text[], text[], text[])',
    'public.summ_candidate_missing_fields(public.opportunity_candidates)'
  ] loop
    if to_regprocedure(sig) is null then
      raise notice 'SUMM 009 rollback: % not found, skipping', sig;
      continue;
    end if;
    execute format('grant execute on function %s to public', sig);
  end loop;

  foreach sig in array array[
    'public.summ_admin_diagnostics(integer, integer)',
    'public.summ_reconcile_university_apps(boolean)'
  ] loop
    if to_regprocedure(sig) is null then
      raise notice 'SUMM 009 rollback: % not found, skipping', sig;
      continue;
    end if;
    execute format('revoke all on function %s from public', sig);
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('revoke all on function %s from anon', sig);
    end if;
    if exists (select 1 from pg_roles where rolname = 'authenticated') then
      execute format('grant execute on function %s to authenticated', sig);
    end if;
    if exists (select 1 from pg_roles where rolname = 'service_role') then
      execute format('grant execute on function %s to service_role', sig);
    end if;
  end loop;

  raise notice 'SUMM 009 rollback: pre-009 grants/policies restored';
end $$;

commit;
