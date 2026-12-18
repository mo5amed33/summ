-- SUMM production foundation
-- Apply with Supabase CLI: supabase db push
-- Security model: RLS is mandatory; backend service-role operations bypass RLS
-- only after FastAPI has authenticated and authorized the caller.

create extension if not exists pgcrypto;

create type public.app_role as enum ('student', 'provider', 'support', 'admin');
create type public.stage_kind as enum ('youth', 'secondary', 'university');
create type public.org_role as enum ('owner', 'editor', 'reviewer', 'support', 'member');
create type public.opportunity_status as enum ('draft', 'pending_review', 'published', 'closed', 'rejected');
create type public.conversation_status as enum ('open', 'waiting_for_human', 'assigned', 'closed');
create type public.message_direction as enum ('inbound', 'outbound', 'system');
create type public.application_status as enum ('not_started', 'applied', 'accepted', 'rejected');
create type public.request_status as enum ('pending', 'approved', 'rejected', 'cancelled');

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  status text not null default 'active' check (status in ('active', 'suspended')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  first_name text not null default '',
  last_name text not null default '',
  role public.app_role not null default 'student',
  stage public.stage_kind,
  grade text,
  education_system text,
  track text,
  governorate text,
  city text,
  birth_year integer check (birth_year between 1990 and 2100),
  goal text,
  interests text[] not null default '{}',
  whatsapp_number text,
  whatsapp_opt_in boolean not null default false,
  notification_channel text not null default 'web' check (notification_channel in ('web', 'whatsapp', 'email')),
  reminder_days_before integer not null default 1 check (reminder_days_before between 0 and 30),
  onboarding_completed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint student_segment_required check (
    role <> 'student' or not onboarding_completed or (stage is not null and grade is not null and education_system is not null)
  )
);

create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role public.org_role not null default 'member',
  created_at timestamptz not null default now(),
  unique (organization_id, user_id)
);

create table public.opportunities (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations(id) on delete set null,
  title text not null,
  provider text not null,
  description text not null,
  category text not null,
  stage public.stage_kind not null,
  grades text[] not null check (cardinality(grades) > 0),
  education_systems text[] not null default '{}',
  tracks text[] not null default '{}',
  governorates text[] not null default '{}',
  deadline date not null,
  application_url text not null,
  source_url text not null,
  verified boolean not null default false,
  verification_confidence integer check (verification_confidence between 0 and 100),
  last_verified_at timestamptz,
  status public.opportunity_status not null default 'draft',
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.saved_opportunities (
  user_id uuid not null references public.profiles(id) on delete cascade,
  opportunity_id uuid not null references public.opportunities(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, opportunity_id)
);

create table public.applications (
  user_id uuid not null references public.profiles(id) on delete cascade,
  opportunity_id uuid not null references public.opportunities(id) on delete cascade,
  status public.application_status not null default 'not_started',
  updated_at timestamptz not null default now(),
  primary key (user_id, opportunity_id)
);

create table public.reminders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  opportunity_id uuid not null references public.opportunities(id) on delete cascade,
  remind_at timestamptz not null,
  channel text not null default 'web' check (channel in ('web', 'whatsapp', 'email')),
  status text not null default 'scheduled' check (status in ('scheduled', 'sent', 'failed', 'cancelled')),
  idempotency_key text not null unique,
  created_at timestamptz not null default now()
);

create table public.stage_change_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  current_stage public.stage_kind,
  current_grade text,
  current_education_system text,
  current_track text,
  requested_stage public.stage_kind not null,
  requested_grade text not null,
  requested_education_system text not null,
  requested_track text,
  reason text,
  status public.request_status not null default 'pending',
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create unique index one_pending_stage_change_per_user
  on public.stage_change_requests(user_id)
  where status = 'pending';

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete set null,
  organization_id uuid references public.organizations(id) on delete set null,
  channel text not null check (channel in ('web', 'whatsapp')),
  external_contact_id text,
  subject text,
  status public.conversation_status not null default 'open',
  assigned_to uuid references public.profiles(id) on delete set null,
  last_message_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid references public.profiles(id) on delete set null,
  direction public.message_direction not null,
  channel text not null check (channel in ('web', 'whatsapp')),
  body text,
  provider_message_id text unique,
  status text not null default 'stored' check (status in ('pending', 'sent', 'delivered', 'read', 'failed', 'stored')),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.ai_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  conversation_id uuid references public.conversations(id) on delete set null,
  model text,
  summary text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.whatsapp_accounts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations(id) on delete cascade,
  waba_id text not null,
  phone_number_id text not null unique,
  display_phone_number text,
  status text not null default 'pending' check (status in ('pending', 'connected', 'disconnected', 'error')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.message_templates (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations(id) on delete cascade,
  whatsapp_account_id uuid references public.whatsapp_accounts(id) on delete cascade,
  name text not null,
  language text not null default 'ar',
  category text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'paused')),
  body text not null,
  created_at timestamptz not null default now(),
  unique (whatsapp_account_id, name, language)
);

create table public.webhook_events (
  provider text not null,
  event_id text not null,
  payload_hash text not null,
  processed_at timestamptz not null default now(),
  primary key (provider, event_id)
);

create table public.scheduled_jobs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations(id) on delete cascade,
  kind text not null,
  payload jsonb not null default '{}'::jsonb,
  run_at timestamptz not null,
  status text not null default 'scheduled' check (status in ('scheduled', 'running', 'completed', 'failed', 'cancelled')),
  idempotency_key text not null unique,
  attempts integer not null default 0,
  last_error text,
  created_at timestamptz not null default now()
);

create table public.usage_records (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations(id) on delete set null,
  user_id uuid references public.profiles(id) on delete set null,
  kind text not null,
  quantity numeric not null default 1 check (quantity >= 0),
  unit text not null default 'count',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations(id) on delete set null,
  actor_id uuid references public.profiles(id) on delete set null,
  action text not null,
  resource text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  plan text not null default 'free',
  status text not null default 'trialing' check (status in ('trialing', 'active', 'past_due', 'cancelled')),
  ai_message_limit integer not null default 1000,
  whatsapp_message_limit integer not null default 1000,
  current_period_start timestamptz,
  current_period_end timestamptz,
  provider_customer_id text,
  provider_subscription_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id)
);

create index opportunities_segment_idx on public.opportunities(stage, status, deadline);
create index opportunities_org_idx on public.opportunities(organization_id);
create index conversations_user_idx on public.conversations(user_id, updated_at desc);
create index conversations_org_idx on public.conversations(organization_id, updated_at desc);
create index messages_conversation_idx on public.messages(conversation_id, created_at);
create index usage_org_time_idx on public.usage_records(organization_id, created_at desc);
create index audit_org_time_idx on public.audit_logs(organization_id, created_at desc);
create index reminders_due_idx on public.reminders(status, remind_at);

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  );
$$;

create or replace function public.is_org_member(target_org uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select target_org is not null and exists (
    select 1 from public.memberships
    where organization_id = target_org and user_id = auth.uid()
  );
$$;

create or replace function public.has_org_role(target_org uuid, allowed public.org_role[])
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select target_org is not null and exists (
    select 1 from public.memberships
    where organization_id = target_org
      and user_id = auth.uid()
      and role = any(allowed)
  );
$$;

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
      )
    );
$$;

create or replace function public.prevent_locked_profile_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.role() <> 'service_role'
     and not public.is_admin()
     and new.role is distinct from old.role then
    raise exception 'Profile role can only be changed by an administrator';
  end if;

  if old.onboarding_completed
     and not public.is_admin()
     and auth.role() <> 'service_role'
     and (
       new.onboarding_completed is distinct from old.onboarding_completed
       or new.stage is distinct from old.stage
       or new.grade is distinct from old.grade
       or new.education_system is distinct from old.education_system
       or new.track is distinct from old.track
     ) then
    raise exception 'Locked profile fields require an approved stage-change request';
  end if;
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_locked_fields
before update on public.profiles
for each row execute function public.prevent_locked_profile_change();

alter table public.organizations enable row level security;
alter table public.profiles enable row level security;
alter table public.memberships enable row level security;
alter table public.opportunities enable row level security;
alter table public.saved_opportunities enable row level security;
alter table public.applications enable row level security;
alter table public.reminders enable row level security;
alter table public.stage_change_requests enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.ai_sessions enable row level security;
alter table public.whatsapp_accounts enable row level security;
alter table public.message_templates enable row level security;
alter table public.webhook_events enable row level security;
alter table public.scheduled_jobs enable row level security;
alter table public.usage_records enable row level security;
alter table public.audit_logs enable row level security;
alter table public.subscriptions enable row level security;

create policy organizations_read_member_or_admin on public.organizations
for select using (public.is_admin() or public.is_org_member(id));
create policy organizations_admin_write on public.organizations
for all using (public.is_admin()) with check (public.is_admin());

create policy profiles_read_own_or_admin on public.profiles
for select using (id = auth.uid() or public.is_admin());
create policy profiles_insert_own on public.profiles
for insert with check (id = auth.uid() and role = 'student');
create policy profiles_update_own_or_admin on public.profiles
for update using (id = auth.uid() or public.is_admin())
with check (id = auth.uid() or public.is_admin());

create policy memberships_read_own_org_or_admin on public.memberships
for select using (user_id = auth.uid() or public.is_org_member(organization_id) or public.is_admin());
create policy memberships_owner_or_admin_write on public.memberships
for all using (public.is_admin() or public.has_org_role(organization_id, array['owner']::public.org_role[]))
with check (public.is_admin() or public.has_org_role(organization_id, array['owner']::public.org_role[]));

create policy opportunities_read_visible on public.opportunities
for select using (public.opportunity_visible_to_me(opportunities));
create policy opportunities_provider_insert on public.opportunities
for insert with check (
  public.is_admin()
  or (
    public.has_org_role(organization_id, array['owner','editor']::public.org_role[])
    and status in ('draft', 'pending_review')
    and created_by = auth.uid()
  )
);
create policy opportunities_provider_update on public.opportunities
for update using (
  public.is_admin()
  or public.has_org_role(organization_id, array['owner','editor','reviewer']::public.org_role[])
)
with check (
  public.is_admin()
  or (
    public.has_org_role(organization_id, array['owner','editor','reviewer']::public.org_role[])
    and status <> 'published'
  )
);
create policy opportunities_admin_delete on public.opportunities
for delete using (public.is_admin());

create policy saved_own on public.saved_opportunities
for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy applications_own on public.applications
for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy reminders_own on public.reminders
for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy stage_requests_read_own_or_admin on public.stage_change_requests
for select using (user_id = auth.uid() or public.is_admin());
create policy stage_requests_insert_own on public.stage_change_requests
for insert with check (user_id = auth.uid() and status = 'pending');
create policy stage_requests_cancel_own_or_admin_update on public.stage_change_requests
for update using (user_id = auth.uid() or public.is_admin())
with check (
  public.is_admin()
  or (user_id = auth.uid() and status = 'cancelled')
);

create policy conversations_read_participant_org_admin on public.conversations
for select using (
  user_id = auth.uid()
  or assigned_to = auth.uid()
  or public.is_org_member(organization_id)
  or public.is_admin()
);
create policy conversations_insert_own on public.conversations
for insert with check (user_id = auth.uid() or public.is_admin());
create policy conversations_update_participant_org_admin on public.conversations
for update using (
  user_id = auth.uid()
  or assigned_to = auth.uid()
  or public.is_org_member(organization_id)
  or public.is_admin()
)
with check (
  user_id = auth.uid()
  or assigned_to = auth.uid()
  or public.is_org_member(organization_id)
  or public.is_admin()
);

create policy messages_read_conversation_access on public.messages
for select using (
  exists (
    select 1 from public.conversations c
    where c.id = conversation_id
      and (
        c.user_id = auth.uid()
        or c.assigned_to = auth.uid()
        or public.is_org_member(c.organization_id)
        or public.is_admin()
      )
  )
);
create policy messages_insert_conversation_access on public.messages
for insert with check (
  sender_id = auth.uid()
  and exists (
    select 1 from public.conversations c
    where c.id = conversation_id
      and (c.user_id = auth.uid() or c.assigned_to = auth.uid() or public.is_org_member(c.organization_id) or public.is_admin())
  )
);

create policy ai_sessions_own_or_admin on public.ai_sessions
for all using (user_id = auth.uid() or public.is_admin())
with check (user_id = auth.uid() or public.is_admin());

create policy whatsapp_accounts_read_org_admin on public.whatsapp_accounts
for select using (public.is_org_member(organization_id) or public.is_admin());
create policy whatsapp_accounts_owner_admin_write on public.whatsapp_accounts
for all using (public.is_admin() or public.has_org_role(organization_id, array['owner']::public.org_role[]))
with check (public.is_admin() or public.has_org_role(organization_id, array['owner']::public.org_role[]));

create policy templates_read_org_admin on public.message_templates
for select using (public.is_org_member(organization_id) or public.is_admin());
create policy templates_editor_owner_admin_write on public.message_templates
for all using (
  public.is_admin()
  or public.has_org_role(organization_id, array['owner','editor']::public.org_role[])
)
with check (
  public.is_admin()
  or public.has_org_role(organization_id, array['owner','editor']::public.org_role[])
);

-- webhook_events, scheduled_jobs, usage_records, and audit_logs intentionally
-- have no anon/authenticated write policies. FastAPI service-role writes them.
create policy usage_read_owner_admin on public.usage_records
for select using (
  user_id = auth.uid()
  or public.has_org_role(organization_id, array['owner']::public.org_role[])
  or public.is_admin()
);
create policy audit_read_owner_admin on public.audit_logs
for select using (
  public.has_org_role(organization_id, array['owner']::public.org_role[])
  or public.is_admin()
);
create policy subscriptions_read_owner_admin on public.subscriptions
for select using (
  public.has_org_role(organization_id, array['owner']::public.org_role[])
  or public.is_admin()
);
create policy subscriptions_admin_write on public.subscriptions
for all using (public.is_admin()) with check (public.is_admin());

-- The project is created without automatic Data API table grants, so grant
-- only the privileges each role needs. RLS policies above still decide which
-- rows an authenticated user may access.
revoke all on all tables in schema public from anon;

grant usage on schema public to authenticated, service_role;
grant usage on type
  public.app_role,
  public.stage_kind,
  public.org_role,
  public.opportunity_status,
  public.conversation_status,
  public.message_direction,
  public.application_status,
  public.request_status
to authenticated, service_role;

grant select, insert, update, delete on
  public.organizations,
  public.profiles,
  public.memberships,
  public.opportunities,
  public.saved_opportunities,
  public.applications,
  public.reminders,
  public.stage_change_requests,
  public.conversations,
  public.messages,
  public.ai_sessions,
  public.whatsapp_accounts,
  public.message_templates,
  public.subscriptions
to authenticated;

grant select on
  public.usage_records,
  public.audit_logs
to authenticated;

-- webhook_events and scheduled_jobs remain backend-only.
grant all on all tables in schema public to service_role;

revoke execute on function public.is_admin() from public, anon;
revoke execute on function public.is_org_member(uuid) from public, anon;
revoke execute on function public.has_org_role(uuid, public.org_role[]) from public, anon;
revoke execute on function public.opportunity_visible_to_me(public.opportunities) from public, anon;
grant execute on function public.is_admin() to authenticated, service_role;
grant execute on function public.is_org_member(uuid) to authenticated, service_role;
grant execute on function public.has_org_role(uuid, public.org_role[]) to authenticated, service_role;
grant execute on function public.opportunity_visible_to_me(public.opportunities) to authenticated, service_role;

comment on table public.profiles is 'Student/provider/support/admin profiles. No parent/guardian data by product decision.';
comment on table public.opportunities is 'Segment-targeted opportunities. RLS enforces exact stage/grade/system/track visibility.';
comment on table public.webhook_events is 'Idempotency ledger for provider webhooks; service-role only.';
