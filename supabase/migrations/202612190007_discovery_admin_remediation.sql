-- SUMM discovery/admin remediation (2026-12-19). Idempotent; safe to
-- re-run. Nothing published, no source enabled/disabled, no candidate
-- created or approved by this file.
--
-- Audit findings addressed (SUMM-discovery-audit-2026-12-19.md):
--   1. Taxonomy validity was enforced in the DB only for opportunities
--      (202612190003). opportunity_candidates, university_apps
--      (helpful apps, all stages) and ministry_apps had no
--      stage/grades/systems/tracks check, so a cross-stage value could
--      be stored by any writer bypassing the admin UI. Added as
--      NOT VALID constraints (enforce new/updated rows immediately,
--      never fail on legacy rows), then validation is attempted and
--      reported as a NOTICE like 202612190003.
--   2. Admin-edit staleness: evidence.missing_fields/_ar,
--      quality_label_ar, priority_score and missing_* warnings were
--      only computed at extraction. A BEFORE UPDATE trigger now
--      recomputes them from the edited row (mirroring backend
--      compute_missing_fields/candidate_quality and the frontend
--      lib/discovery-computed.ts), for every writer.
--   3. Diagnostics/reconciliation helpers (admin-only) to resolve the
--      audit's live-vs-SQL count discrepancies with one read, and to
--      safely reconcile university_apps faculties<->tracks /
--      university_years<->grades divergence (dry-run by default).
--
-- Prerequisites: migrations through 202612180006 (university_apps
-- stage/grades/tracks). Optional columns from 202612190003
-- (candidates.is_free, *.governorates) are detected dynamically.

-- ---------------------------------------------------------------------------
-- 1. Taxonomy helpers (single SQL mirror of frontend/lib/taxonomy.ts)
-- ---------------------------------------------------------------------------
create or replace function public.summ_stage_grades(p_stage text)
returns text[] language sql immutable as $$
  select case p_stage
    when 'youth' then array[
      'nursery','pre_kg','kg1','kg2','primary_1','primary_2','primary_3',
      'primary_4','primary_5','primary_6','preparatory_1','preparatory_2',
      'preparatory_3']
    when 'secondary' then array['secondary_1','secondary_2','secondary_3']
    when 'university' then array[
      'year_1','year_2','year_3','year_4','year_5','year_6','graduate']
  end;
$$;

create or replace function public.summ_stage_systems(p_stage text)
returns text[] language sql immutable as $$
  select case p_stage
    when 'youth' then array[
      'government_arabic','official_languages',
      'distinguished_official_languages','private_arabic',
      'private_languages','national_arabic','national_languages',
      'egyptian_japanese','nile_schools','government_international_ips',
      'government_international_eis','azhari_ordinary','azhari_model',
      'azhari_private','azhari_languages','quran_readings_institutes',
      'ig','american','ib','french','german','italian',
      'canadian_other_international','special_education_inclusion']
    when 'secondary' then array[
      'general','egyptian_baccalaureate','stem','azhari','technical',
      'applied_technology','dual_education','international','nile_schools',
      'military','sports']
    when 'university' then array[
      'public_university','private_university','national_university',
      'technological_university','azhar_university','foreign_branch',
      'higher_institute','academy']
  end;
$$;

-- Secondary tracks are the union across systems at DB level; the
-- per-system narrowing (tracks must belong to the selected systems)
-- stays enforced by the admin UI validation, because empty systems
-- means "all systems in the stage".
create or replace function public.summ_stage_tracks(p_stage text)
returns text[] language sql immutable as $$
  select case p_stage
    when 'youth' then array[]::text[]
    when 'secondary' then array[
      'general_science','general_math','general_literary',
      'general_not_yet_chosen','baccalaureate_medicine_life_sciences',
      'baccalaureate_engineering_computer_science','baccalaureate_business',
      'baccalaureate_arts_literature','stem','azhari_science',
      'azhari_literary','technical_industrial','technical_commercial',
      'technical_agricultural','technical_hotel','technical_nursing',
      'applied_technology','dual_education_training','ig',
      'american_diploma','ib','french','german','italian',
      'canadian_other_international','nile_schools','military_aviation',
      'military_nursing','sports_outstanding_athletes']
    when 'university' then array[
      'medicine','dentistry','pharmacy','nursing','veterinary_medicine',
      'engineering','computer_science','science','agriculture',
      'commerce_business','economics_political_science','law','arts',
      'education','languages_translation','media','fine_applied_arts',
      'tourism_hotels','physical_education','other_college']
  end;
$$;

create or replace function public.summ_taxonomy_valid(
  p_stage text, p_grades text[], p_systems text[], p_tracks text[]
) returns boolean language sql immutable as $$
  select p_stage in ('youth','secondary','university')
    and coalesce(p_grades, '{}') <@ public.summ_stage_grades(p_stage)
    and coalesce(p_systems, '{}') <@ public.summ_stage_systems(p_stage)
    and coalesce(p_tracks, '{}') <@ public.summ_stage_tracks(p_stage);
$$;

comment on function public.summ_taxonomy_valid(text, text[], text[], text[]) is
  'Stage isolation backstop: grades/systems/tracks must belong to the row stage (youth tracks must be empty). Mirror of frontend/lib/taxonomy.ts; update both together.';

-- ---------------------------------------------------------------------------
-- 2. NOT VALID taxonomy / completeness constraints where missing
-- ---------------------------------------------------------------------------
do $$
begin
  -- Candidates: stage may be null (unclassified), but when set every
  -- targeting value must belong to it. Category is deliberately not
  -- constrained (extractor categories are wider than the UI list).
  if to_regclass('public.opportunity_candidates') is not null
     and not exists (select 1 from pg_constraint
                     where conrelid = 'public.opportunity_candidates'::regclass
                       and conname = 'opportunity_candidates_taxonomy_valid') then
    alter table public.opportunity_candidates
      add constraint opportunity_candidates_taxonomy_valid check (
        stage is null
        or public.summ_taxonomy_valid(
             stage::text, grades, education_systems, tracks)
      ) not valid;
  end if;

  -- Helpful apps (all stages in university_apps).
  if to_regclass('public.university_apps') is not null
     and exists (select 1 from information_schema.columns
                 where table_schema = 'public'
                   and table_name = 'university_apps'
                   and column_name = 'stage') then
    if not exists (select 1 from pg_constraint
                   where conrelid = 'public.university_apps'::regclass
                     and conname = 'university_apps_taxonomy_valid') then
      alter table public.university_apps
        add constraint university_apps_taxonomy_valid check (
          public.summ_taxonomy_valid(stage, grades, education_systems, tracks)
          and university_years <@ public.summ_stage_grades('university')
          and faculties <@ public.summ_stage_tracks('university')
          -- University restrictions live in both column pairs; a
          -- non-university row must not carry stale university values.
          and (stage = 'university'
               or (cardinality(university_years) = 0
                   and cardinality(faculties) = 0))
        ) not valid;
    end if;
    -- ministry_apps has had this since creation; university_apps did not.
    if not exists (select 1 from pg_constraint
                   where conrelid = 'public.university_apps'::regclass
                     and conname = 'university_apps_published_verified') then
      alter table public.university_apps
        add constraint university_apps_published_verified check (
          status <> 'published'
          or (verified and source_url is not null
              and last_verified_at is not null)
        ) not valid;
    end if;
  end if;

  -- Ministry apps.
  if to_regclass('public.ministry_apps') is not null
     and not exists (select 1 from pg_constraint
                     where conrelid = 'public.ministry_apps'::regclass
                       and conname = 'ministry_apps_taxonomy_valid') then
    alter table public.ministry_apps
      add constraint ministry_apps_taxonomy_valid check (
        public.summ_taxonomy_valid(stage, grades, education_systems, tracks)
      ) not valid;
  end if;

  -- Opportunities: normally added by 202612190003; add equivalents
  -- only if that migration has not run yet (same names, so a later
  -- 003 run converges instead of duplicating).
  if to_regclass('public.opportunities') is not null then
    if not exists (select 1 from pg_constraint
                   where conrelid = 'public.opportunities'::regclass
                     and conname = 'opportunities_grades_valid_for_stage') then
      alter table public.opportunities
        add constraint opportunities_grades_valid_for_stage check (
          grades <@ public.summ_stage_grades(stage::text)
        ) not valid;
    end if;
    if not exists (select 1 from pg_constraint
                   where conrelid = 'public.opportunities'::regclass
                     and conname = 'opportunities_systems_valid_for_stage') then
      alter table public.opportunities
        add constraint opportunities_systems_valid_for_stage check (
          education_systems <@ public.summ_stage_systems(stage::text)
        ) not valid;
    end if;
    if not exists (select 1 from pg_constraint
                   where conrelid = 'public.opportunities'::regclass
                     and conname = 'opportunities_tracks_valid_for_stage') then
      alter table public.opportunities
        add constraint opportunities_tracks_valid_for_stage check (
          tracks <@ public.summ_stage_tracks(stage::text)
        ) not valid;
    end if;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 3. Candidate computed-field recomputation (admin-edit staleness)
-- ---------------------------------------------------------------------------
create or replace function public.summ_candidate_missing_fields(
  c public.opportunity_candidates
) returns text[] language plpgsql stable as $$
declare
  missing text[] := '{}';
  is_free_value boolean;
begin
  -- is_free column exists only after 202612190003; before that the
  -- extractor mirrors it into evidence.constraints.is_free.
  is_free_value := coalesce(
    (to_jsonb(c) ->> 'is_free')::boolean,
    (c.evidence #>> '{constraints,is_free}')::boolean
  );
  if btrim(coalesce(c.title, '')) = ''
     or 'generic_title_unresolved' = any (coalesce(c.warnings, '{}')) then
    missing := missing || 'title';
  end if;
  if btrim(coalesce(c.provider, '')) = '' then
    missing := missing || 'provider';
  end if;
  if btrim(coalesce(c.description, '')) = '' then
    missing := missing || 'description';
  end if;
  if coalesce(c.category, '') = '' then missing := missing || 'category'; end if;
  if c.stage is null then missing := missing || 'stage'; end if;
  if coalesce(cardinality(c.grades), 0) = 0 then
    missing := missing || 'grades';
  end if;
  if c.deadline is null then missing := missing || 'deadline'; end if;
  if btrim(coalesce(c.application_url, '')) = '' then
    missing := missing || 'application_url';
  end if;
  if btrim(coalesce(c.source_url, '')) = '' then
    missing := missing || 'source_url';
  end if;
  if btrim(coalesce(c.requirements, '')) = '' then
    missing := missing || 'requirements';
  end if;
  if is_free_value is distinct from true then
    missing := missing || 'free_confirmation';
  end if;
  return missing;
end $$;

create or replace function public.recompute_candidate_computed()
returns trigger language plpgsql as $$
declare
  missing text[];
  missing_ar text[];
  core_missing boolean;
  today date := (now() at time zone 'Africa/Cairo')::date;
  score integer;
  label_ar text;
  kept_warnings text[];
begin
  -- Only when an input to the computed fields actually changed, so
  -- last_seen_at-only discovery touches stay cheap and untouched.
  if new.title is not distinct from old.title
     and new.provider is not distinct from old.provider
     and new.description is not distinct from old.description
     and new.category is not distinct from old.category
     and new.stage is not distinct from old.stage
     and new.grades is not distinct from old.grades
     and new.deadline is not distinct from old.deadline
     and new.application_url is not distinct from old.application_url
     and new.source_url is not distinct from old.source_url
     and new.requirements is not distinct from old.requirements
     and new.confidence is not distinct from old.confidence
     and new.warnings is not distinct from old.warnings
     and new.evidence is not distinct from old.evidence then
    return new;
  end if;

  missing := public.summ_candidate_missing_fields(new);
  select coalesce(array_agg(
           case field
             when 'title' then 'العنوان'
             when 'provider' then 'الجهة المقدمة'
             when 'description' then 'الوصف'
             when 'category' then 'التصنيف'
             when 'stage' then 'المرحلة'
             when 'grades' then 'الصف/السنة'
             when 'deadline' then 'الموعد النهائي'
             when 'application_url' then 'رابط التقديم'
             when 'source_url' then 'رابط المصدر'
             when 'requirements' then 'شروط التقديم'
             when 'free_confirmation' then 'تأكيد إنها مجانية'
             else field
           end order by ord), '{}')
    into missing_ar
    from unnest(missing) with ordinality as t(field, ord);

  -- Warnings: rebuild missing_*, drop presence warnings the edit
  -- resolved, re-sync deadline_passed; keep extraction-judgement
  -- warnings (low_relevance, closed/old, possible_duplicate, ...).
  select coalesce(array_agg(distinct w), '{}') into kept_warnings
  from unnest(coalesce(new.warnings, '{}')) as w
  where w not like 'missing\_%'
    and w <> 'deadline_passed'
    and not (w = 'deadline_not_explicit' and new.deadline is not null)
    and not (w = 'stage_not_explicit' and new.stage is not null)
    and not (w = 'grades_not_explicit'
             and coalesce(cardinality(new.grades), 0) > 0)
    and not (w = 'category_not_explicit'
             and coalesce(new.category, '') <> '')
    and not (w = 'description_missing'
             and btrim(coalesce(new.description, '')) <> '')
    and not (w = 'generic_title_unresolved'
             and new.title is distinct from old.title);
  new.warnings := kept_warnings
    || coalesce((select array_agg('missing_' || field)
                 from unnest(missing) as field), '{}');
  if new.deadline is not null and new.deadline < today then
    new.warnings := new.warnings || 'deadline_passed';
  end if;
  select coalesce(array_agg(distinct w order by w), '{}')
    into new.warnings from unnest(new.warnings) as w;

  -- Quality label + priority (backend candidate_quality mirror).
  core_missing := missing && array[
    'title','provider','description','category','stage','grades',
    'deadline','source_url','free_confirmation'];
  score := least(100, greatest(0, coalesce(new.confidence, 0)));
  if new.deadline is not null and new.deadline >= today then
    score := score + greatest(0, 30 - least(new.deadline - today, 30));
  end if;
  if 'old_or_report_content' = any (new.warnings) then
    label_ar := 'قديمة محتملة';
    score := -100;
  elsif not core_missing and coalesce(new.confidence, 0) >= 60 then
    label_ar := 'جاهزة';
    score := score + 50;
  elsif 'deadline' = any (missing) then label_ar := 'ناقصها موعد';
  elsif 'stage' = any (missing) then label_ar := 'ناقصها مرحلة';
  elsif 'application_url' = any (missing) then
    label_ar := 'ناقصها رابط تقديم';
  elsif 'description' = any (missing) then label_ar := 'ناقصها وصف';
  else label_ar := 'محتاجة مراجعة';
  end if;

  new.evidence := coalesce(new.evidence, '{}'::jsonb)
    || jsonb_build_object(
         'missing_fields', to_jsonb(missing),
         'missing_fields_ar', to_jsonb(missing_ar),
         'quality_label_ar', label_ar,
         'priority_score', score);

  -- An edit that removes a core field demotes pending -> needs_review
  -- (backend refresh_missing_fields rule). Approved/rejected/expired
  -- rows are never moved by recomputation.
  if new.status = 'pending' and core_missing then
    new.status := 'needs_review';
  end if;
  return new;
end $$;

drop trigger if exists opportunity_candidates_recompute_computed
  on public.opportunity_candidates;
create trigger opportunity_candidates_recompute_computed
before update on public.opportunity_candidates
for each row execute function public.recompute_candidate_computed();

comment on function public.recompute_candidate_computed() is
  'Recomputes evidence.missing_fields/_ar, quality_label_ar, priority_score and missing_* warnings on candidate update so admin edits never leave stale review state.';

-- ---------------------------------------------------------------------------
-- 4. Diagnostics + reconciliation helpers (admin / service role only)
-- ---------------------------------------------------------------------------
create or replace function public.summ_admin_diagnostics(
  p_max_sources integer default 40,
  p_max_pages integer default 120
) returns jsonb language plpgsql stable security definer
set search_path = public as $$
declare
  result jsonb;
begin
  if auth.uid() is not null and not public.is_admin() then
    raise exception 'summ_admin_diagnostics is admin-only';
  end if;

  select jsonb_build_object(
    'generated_at', now(),
    'caps', jsonb_build_object(
      'max_sources', p_max_sources,
      'max_pages', p_max_pages,
      'enabled_sources', (select count(*) from public.discovery_sources
                          where enabled),
      'enabled_by_frequency', coalesce((
        select jsonb_object_agg(frequency_hours::text, n) from (
          select frequency_hours, count(*) as n
          from public.discovery_sources where enabled
          group by frequency_hours) f), '{}'::jsonb),
      'due_now', (select count(*) from public.discovery_sources
                  where enabled
                    and (last_checked_at is null
                         or last_checked_at + make_interval(hours =>
                              case when last_error is not null then 1
                                   else least(720, greatest(1,
                                     coalesce(frequency_hours, 24))) end)
                             <= now())),
      'caps_cover_enabled',
        p_max_sources >= (select count(*) from public.discovery_sources
                          where enabled)
        and p_max_pages >= p_max_sources),
    'candidates_by_status', coalesce((
      select jsonb_object_agg(status, n) from (
        select status, count(*) as n from public.opportunity_candidates
        group by status) s), '{}'::jsonb),
    'candidates_stale_computed', (
      select count(*) from public.opportunity_candidates c
      where coalesce(
              (select array_agg(v order by v)
               from jsonb_array_elements_text(
                      coalesce(c.evidence -> 'missing_fields', '[]'::jsonb))
                    as v), '{}')
            is distinct from
            (select coalesce(array_agg(v order by v), '{}')
             from unnest(public.summ_candidate_missing_fields(c)) as v)),
    'taxonomy_violations', jsonb_build_object(
      'candidates', (select count(*) from public.opportunity_candidates
                     where stage is not null
                       and not public.summ_taxonomy_valid(
                             stage::text, grades, education_systems, tracks)),
      'university_apps', (select count(*) from public.university_apps
                          where not public.summ_taxonomy_valid(
                                stage, grades, education_systems, tracks)),
      'ministry_apps', (select count(*) from public.ministry_apps
                        where not public.summ_taxonomy_valid(
                              stage, grades, education_systems, tracks)),
      'opportunities', (select count(*) from public.opportunities
                        where not public.summ_taxonomy_valid(
                              stage::text, grades, education_systems, tracks))),
    'directories', jsonb_build_object(
      'university_apps_by_stage_status', coalesce((
        select jsonb_object_agg(stage || '/' || status, n) from (
          select stage, status, count(*) as n from public.university_apps
          group by stage, status) d), '{}'::jsonb),
      'ministry_apps_by_stage_status', coalesce((
        select jsonb_object_agg(stage || '/' || status, n) from (
          select stage, status, count(*) as n from public.ministry_apps
          group by stage, status) d), '{}'::jsonb),
      'published_unverified', jsonb_build_object(
        'university_apps', (select count(*) from public.university_apps
                            where status = 'published'
                              and not (verified and source_url is not null
                                       and last_verified_at is not null)),
        'ministry_apps', (select count(*) from public.ministry_apps
                          where status = 'published'
                            and not (verified and source_url is not null
                                     and last_verified_at is not null))),
      'university_eligibility_divergence', (
        select count(*) from public.university_apps
        where stage = 'university'
          and (faculties is distinct from tracks
               or university_years is distinct from grades)),
      'cross_directory_published_slug_bases', coalesce((
        select jsonb_agg(base_slug order by base_slug) from (
          select regexp_replace(slug, '-(youth|secondary|university)$', '')
                   as base_slug
          from public.ministry_apps where status = 'published'
          intersect
          select regexp_replace(slug, '-(youth|secondary|university)$', '')
          from public.university_apps where status = 'published') x),
        '[]'::jsonb)),
    'constraints_not_validated', coalesce((
      select jsonb_agg(conrelid::regclass::text || '.' || conname
                       order by conname)
      from pg_constraint
      where connamespace = 'public'::regnamespace and not convalidated),
      '[]'::jsonb),
    'missing_expected_columns', coalesce((
      select jsonb_agg(t.table_name || '.' || t.column_name
                       order by t.table_name, t.column_name)
      from (values
        ('university_apps','stage'), ('university_apps','grades'),
        ('university_apps','tracks'), ('university_apps','governorates'),
        ('ministry_apps','governorates'),
        ('opportunity_candidates','is_free'),
        ('opportunity_candidates','price_note'),
        ('opportunities','is_free'), ('profiles','institution_name')
      ) as t(table_name, column_name)
      where not exists (
        select 1 from information_schema.columns c
        where c.table_schema = 'public'
          and c.table_name = t.table_name
          and c.column_name = t.column_name)), '[]'::jsonb)
  ) into result;
  return result;
end $$;

revoke all on function public.summ_admin_diagnostics(integer, integer)
  from public, anon;
grant execute on function public.summ_admin_diagnostics(integer, integer)
  to authenticated, service_role;

comment on function public.summ_admin_diagnostics(integer, integer) is
  'Admin-only read: discovery caps vs enabled/due sources, candidate staleness, taxonomy violations, directory counts/divergence, unvalidated constraints, missing expected columns. Resolves audit live-vs-SQL discrepancies without ad-hoc queries.';

-- Reconcile university_apps dual eligibility columns. Visibility
-- requires BOTH pairs to match, so the only safe automatic fix is
-- narrowing: copy the non-empty side, or intersect when both are set.
-- Dry-run (default) only reports. Never widens a restriction.
create or replace function public.summ_reconcile_university_apps(
  p_dry_run boolean default true
) returns table (slug text, issue text, action text)
language plpgsql security definer set search_path = public as $$
declare
  row_data record;
  new_faculties text[];
  new_years text[];
begin
  if auth.uid() is not null and not public.is_admin() then
    raise exception 'summ_reconcile_university_apps is admin-only';
  end if;
  for row_data in
    select * from public.university_apps
    where stage = 'university'
      and (faculties is distinct from tracks
           or university_years is distinct from grades)
    order by slug
  loop
    new_faculties := case
      when cardinality(row_data.faculties) = 0 then row_data.tracks
      when cardinality(row_data.tracks) = 0 then row_data.faculties
      else (select coalesce(array_agg(v order by v), '{}')
            from unnest(row_data.faculties) as v
            where v = any (row_data.tracks))
    end;
    new_years := case
      when cardinality(row_data.university_years) = 0 then row_data.grades
      when cardinality(row_data.grades) = 0 then row_data.university_years
      else (select coalesce(array_agg(v order by v), '{}')
            from unnest(row_data.university_years) as v
            where v = any (row_data.grades))
    end;
    slug := row_data.slug;
    issue := format('faculties=%s tracks=%s university_years=%s grades=%s',
                    row_data.faculties, row_data.tracks,
                    row_data.university_years, row_data.grades);
    action := format('%s faculties/tracks := %s; university_years/grades := %s',
                     case when p_dry_run then 'would set' else 'set' end,
                     new_faculties, new_years);
    if not p_dry_run then
      update public.university_apps
      set faculties = new_faculties, tracks = new_faculties,
          university_years = new_years, grades = new_years,
          updated_at = now()
      where id = row_data.id;
    end if;
    return next;
  end loop;
end $$;

revoke all on function public.summ_reconcile_university_apps(boolean)
  from public, anon;
grant execute on function public.summ_reconcile_university_apps(boolean)
  to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 5. Indexes for the admin queue / due-source selection / stage lists
-- ---------------------------------------------------------------------------
create index if not exists opportunity_candidates_review_queue_idx
  on public.opportunity_candidates (status, deadline, confidence desc)
  where status in ('pending', 'needs_review');
create index if not exists discovery_sources_enabled_due_idx
  on public.discovery_sources (last_checked_at)
  where enabled;
create index if not exists university_apps_stage_status_idx
  on public.university_apps (stage, status, sort_order);

-- ---------------------------------------------------------------------------
-- 6. Try to validate the new NOT VALID constraints; legacy violations
--    are reported, never fatal (same pattern as 202612190003).
-- ---------------------------------------------------------------------------
do $$
declare
  item record;
begin
  for item in
    select * from (values
      ('public.opportunity_candidates',
       'opportunity_candidates_taxonomy_valid'),
      ('public.university_apps', 'university_apps_taxonomy_valid'),
      ('public.university_apps', 'university_apps_published_verified'),
      ('public.ministry_apps', 'ministry_apps_taxonomy_valid'),
      ('public.opportunities', 'opportunities_grades_valid_for_stage'),
      ('public.opportunities', 'opportunities_systems_valid_for_stage'),
      ('public.opportunities', 'opportunities_tracks_valid_for_stage')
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
        raise notice 'SUMM: constraint % on % NOT validated yet - existing rows violate it. Inspect via select public.summ_admin_diagnostics(); fix rows, then run: alter table % validate constraint %;',
          item.constraint_name, item.table_name,
          item.table_name, item.constraint_name;
      end;
    end if;
  end loop;
end $$;
