-- SUMM Phase-2 backend gap closure (2026-12-19): P-2 tombstone
-- historical deadline. Idempotent; safe to re-run. Nothing published,
-- no source enabled/disabled, no candidate created/approved/rejected
-- by this file.
--
-- Problem: discovery_tombstones (202612190002) recorded fingerprint /
-- URLs / title / provider but not the rejected candidate's deadline.
-- Annual-edition detection therefore had to guess from the title year
-- or the tombstone's created_at (>300 days old + future deadline in a
-- later year), which can both block a genuine new edition rejected
-- late in its cycle and, in principle, let a same-cycle rediscovery
-- through once it is old enough. Storing the historical deadline lets
-- the backend compare deadlines directly: a strictly later future
-- deadline is a new edition, the same/earlier deadline stays blocked.
--
-- Prerequisites: 202612190002 (discovery_tombstones + trigger). If the
-- tombstone table does not exist yet this file is a no-op for the
-- column/backfill and only (re)defines the trigger function; re-run
-- it after 002 to add the column. The backend also degrades to the
-- legacy select until this column exists, so deploy order is safe
-- either way.

-- ---------------------------------------------------------------------------
-- 1. Historical deadline column + index (guarded, idempotent)
-- ---------------------------------------------------------------------------
do $$
begin
  if to_regclass('public.discovery_tombstones') is not null then
    alter table public.discovery_tombstones
      add column if not exists deadline date;

    create index if not exists discovery_tombstones_deadline_idx
      on public.discovery_tombstones (deadline)
      where deadline is not null;

    comment on column public.discovery_tombstones.deadline is
      'Historical deadline of the rejected/deleted candidate (P-2). Discovery compares it with a rediscovery deadline: strictly later + future = new annual edition (allowed); same/earlier = still blocked. Null for legacy rows whose candidate is gone.';

    -- Backfill from candidates that still exist (rejected rows not yet
    -- deleted). Only fills nulls, so re-running never overwrites a
    -- deadline recorded by the trigger. Deleted candidates are gone;
    -- their tombstones keep deadline null and the backend falls back
    -- to title-year / created_at edition evidence for those rows.
    if to_regclass('public.opportunity_candidates') is not null then
      update public.discovery_tombstones t
      set deadline = c.deadline
      from public.opportunity_candidates c
      where t.deadline is null
        and c.deadline is not null
        and (c.fingerprint = t.fingerprint
             or (t.candidate_id is not null and c.id = t.candidate_id));
    end if;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 2. Trigger function: record the deadline on reject/delete
--    (same behaviour as 202612190002, plus deadline; an unknown new
--    deadline never erases a known historical one)
-- ---------------------------------------------------------------------------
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
    reason, candidate_id, reviewed_by, deadline, last_seen_at
  ) values (
    row_data.fingerprint,
    row_data.source_url, lower(btrim(row_data.source_url)),
    row_data.application_url,
    nullif(lower(btrim(coalesce(row_data.application_url, ''))), ''),
    row_data.title, lower(btrim(row_data.title)),
    row_data.provider,
    nullif(lower(btrim(coalesce(row_data.provider, ''))), ''),
    tomb_reason, row_data.id, row_data.reviewed_by,
    row_data.deadline, now()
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
    -- Historical deadline: keep the known one if the new row has
    -- none; a stated deadline replaces it (admin correction).
    deadline = coalesce(excluded.deadline,
                        public.discovery_tombstones.deadline),
    last_seen_at = now();

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

comment on function public.record_discovery_tombstone() is
  'Writes discovery_tombstones (incl. historical deadline, P-2) on candidate reject/delete; un-rejecting clears the tombstone.';

-- Re-assert the trigger (idempotent) when both tables exist.
do $$
begin
  if to_regclass('public.opportunity_candidates') is not null
     and to_regclass('public.discovery_tombstones') is not null then
    drop trigger if exists opportunity_candidates_tombstone
      on public.opportunity_candidates;
    create trigger opportunity_candidates_tombstone
    after insert or update of status or delete
    on public.opportunity_candidates
    for each row execute function public.record_discovery_tombstone();
  end if;
end $$;
