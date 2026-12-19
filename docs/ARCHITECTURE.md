# SUMM Architecture

## Product boundary

SUMM serves Egyptian students with free opportunities. A student sees only the
exact stage, grade, education system, and track stored in their locked profile
(governorate-restricted opportunities additionally require an exact
governorate match; empty governorates means nationwide). The assistant
is always named «مساعد SUMM» (SUMM Assistant) in every surface.
Interests and notification preferences remain editable. Stage/grade/system/track
changes require an approved stage-change request. Parent/guardian data is not collected.

## Runtime flow

```text
Student / provider / admin
          |
          v
Next.js RTL frontend (Vercel)
          |                         \
          | Supabase session JWT     \ direct Data API + RLS
          v                           v
FastAPI backend ----------------> Supabase PostgreSQL + Auth + RLS
          |
          +---- Gemini API (server-side key only)
          +---- Meta WhatsApp Cloud API (webhook verified; template pending)
```

The frontend still uses Supabase directly for signup, onboarding, dashboard,
and admin. مساعد SUMM calls FastAPI with the student's Supabase session JWT in the
`Authorization: Bearer ...` header. No service-role/secret or Gemini key is
sent to or stored in the frontend.

## Repository adapters

- `REPOSITORY_BACKEND=supabase` is the production adapter. It uses Supabase
  PostgREST over the applied PostgreSQL schema with the server-only
  service-role/secret key. Because that key bypasses RLS, FastAPI first
  verifies the Supabase JWT, loads the profile, and every repository method
  applies explicit role, ownership, organization, and exact-segment filters.
  Student opportunity rows are rechecked in Python before returning them or
  putting them in a Gemini prompt. RLS remains the boundary for direct
  frontend Data API access.
- `REPOSITORY_BACKEND=memory` is explicit local/test mode only. Production and
  staging reject memory mode, reject Dev Auth, and fail closed when Supabase
  repository configuration is missing.
- PostgREST was chosen for this increment to reuse the applied schema without
  adding a PostgreSQL driver, connection pool, or database-password handling
  to the first hosted backend. A direct PostgreSQL adapter can replace it
  later behind the same repository interface if query complexity requires it.

Mapped durable tables include profiles, memberships, opportunities,
saved_opportunities, applications, reminders, stage_change_requests,
conversations, messages, ai_sessions, webhook_events, usage_records, and
audit_logs. Organizations, WhatsApp accounts/templates, scheduled jobs, and
subscriptions remain in the schema for their existing/future API workflows;
this increment does not invent new frontend features for them.

## Auth and AI safety

- Supabase JWT verification supports legacy HS256 (`SUPABASE_JWT_SECRET`) and
  asymmetric project keys through JWKS (`SUPABASE_JWKS_URL`, derived from
  `SUPABASE_URL` when omitted), with audience and issuer checks.
- Dev Auth is local/test only and must be disabled in production/staging.
- Gemini receives only opportunities already authorized for the student. It
  has no SQL, database credentials, or direct tool execution. SUMM tools are
  allow-listed in FastAPI; mutating tools require explicit confirmation and
  write usage/audit records.
- Gemini model, timeout, output-token cap, temperature, and daily AI
  message/tool limits are environment-configurable. Missing key, timeout, or
  provider failure returns an honest deterministic fallback from visible
  opportunities instead of fabricated content.
- WhatsApp inbound events enter FastAPI webhooks, are signature-verified, and
  are stored idempotently in `webhook_events` before processing. The Meta
  app, business number, and webhook are configured, but the deadline
  reminder template is still under Meta review and no payment method is
  attached, so **no real WhatsApp reminders are sent yet**; reminders are
  in-app only until template approval + payment + explicit approval.
- Auth uses Supabase email confirmation (link + 8-digit code) over Gmail
  custom SMTP; mail can land in Spam, which the UI states honestly. A
  verified transactional sender with custom-domain SPF/DKIM is the
  longer-term fix.
- Discovery candidates are admin-review only and never auto-publish.
  Rejected/deleted candidates leave `discovery_tombstones` rows so the
  same announcement never revives on the next run; optional Gemini
  enrichment is capped per run (`DISCOVERY_GEMINI_MAX_CANDIDATES`).
- Homepage counters come from the `public_stats()` SECURITY DEFINER
  function (aggregates only). Free apps are deduplicated by slug base
  across stage rows and both directories.

## Current status

Live in a closed pilot as of 2026-12-19: frontend on Vercel
(`https://summ-rose.vercel.app`), backend on Azure Container Apps,
Supabase PostgreSQL/Auth, and Gemini connected server-side with an
honest deterministic fallback. WhatsApp sending and a custom domain are
the main deferred pieces (see above and ACCOUNTS_CHECKLIST).

## Security invariants

- RLS enabled on every application table; do not weaken grants or the locked
  profile trigger.
- Opportunity visibility enforced by RLS for direct access and by FastAPI
  segment filters/rechecks for service-role access, including governorate
  isolation and honoring `tracks` restrictions on helpful-apps rows
  (a pharmacy-only row must never reach an engineering student).
- Directory governorates and saved/applications/reminders write checks:
  `202612190009_rls_visibility_write_checks.sql` is prepared (not yet
  applied live) so both directory visibility functions enforce
  `governorates`, and inserting/updating a saved opportunity,
  application, or reminder requires the opportunity to be visible to
  the writer (read/delete stay owner-only). Apply it, then run
  `supabase/tests/rls_isolation.sql` (read + write-side cases).
- DB constraints back the product rules: onboarded students carry a
  complete segment, governorates are valid Egyptian governorate names,
  published opportunities are complete and free, and approved discovery
  candidates carry stage/grades/deadline
  (`202612190003_remaining_fixes.sql`; RLS/constraint tests in
  `supabase/tests/rls_isolation.sql`).
- Organization membership controls provider data.
- Locked profile fields protected by API checks and a database trigger.
- WhatsApp signatures and idempotency checked before processing.
- Service-role/secret, Gemini, and WhatsApp secrets stay server-side.
- Audit metadata must not contain secrets or full private message bodies.
- CORS must list exact frontend origins in production/staging.
