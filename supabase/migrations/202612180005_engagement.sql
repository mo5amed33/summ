-- SUMM engagement bundle (2026-12-18):
-- 1) yearly_goals: per-user yearly goals with progress (owner-only RLS).
-- 2) Weekly newsletter opt-in preference columns on
--    study_reminder_preferences (preference only; no sending here).
-- 3) success_stories site_settings seed (empty; admin fills real stories).
-- Idempotent: safe to re-run in the Supabase SQL Editor.

create table if not exists public.yearly_goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 160),
  description text check (description is null or char_length(description) <= 1000),
  target_date date,
  progress integer not null default 0 check (progress between 0 and 100),
  status text not null default 'active'
    check (status in ('active', 'completed', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint yearly_goals_completed_progress check (
    status <> 'completed' or progress = 100
  )
);

create index if not exists yearly_goals_user_status_idx
  on public.yearly_goals(user_id, status, target_date);

drop trigger if exists yearly_goals_set_updated_at on public.yearly_goals;
create trigger yearly_goals_set_updated_at
before update on public.yearly_goals
for each row execute function public.set_updated_at();

alter table public.yearly_goals enable row level security;

drop policy if exists yearly_goals_own on public.yearly_goals;
create policy yearly_goals_own on public.yearly_goals
for all using (user_id = auth.uid()) with check (user_id = auth.uid());

revoke all on public.yearly_goals from anon, authenticated;
grant select, insert, update, delete on public.yearly_goals to authenticated;
grant all on public.yearly_goals to service_role;

-- Weekly newsletter preference (opt-in only; sending starts after
-- custom SMTP is configured and explicitly enabled).
alter table public.study_reminder_preferences
  add column if not exists newsletter_enabled boolean not null default false;
alter table public.study_reminder_preferences
  add column if not exists newsletter_opted_in_at timestamptz;

-- Success stories start empty: the public section shows an honest
-- invitation state until the admin publishes real reviewed stories.
insert into public.site_settings (key, value)
values ('success_stories', '{"stories": []}'::jsonb)
on conflict (key) do nothing;
