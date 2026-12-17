# SUMM Architecture

## Product boundary

SUMM serves Egyptian students with free opportunities. A student sees only the
exact stage, grade, education system, and track stored in their locked profile.
Interests and notification preferences remain editable. Stage/grade/system/track
changes require an approved stage-change request. Parent/guardian data is not collected.

## Runtime flow

```text
Student / provider / admin
          |
          v
Next.js RTL frontend
          |
          | HTTPS + Supabase JWT
          v
FastAPI backend ---- Gemini API (server-side key only)
          |
          +--------- Meta WhatsApp Cloud API
          |
          v
Supabase PostgreSQL + Auth + RLS
```

WhatsApp inbound events enter FastAPI webhooks, are signature-verified, stored
idempotently, and only then processed. AI tools are allow-listed functions;
mutating tools require explicit confirmation and write audit/usage records.
The AI never receives SQL access or provider secrets.

## Current local adapter

FastAPI currently uses an in-memory repository so the foundation can run and be
tested before external accounts exist. The Supabase migration is the production
schema. Replacing the repository with Supabase/Postgres queries is the next
implementation step after a Supabase project is created.

## Security invariants

- RLS enabled on every application table.
- Opportunity visibility enforced in SQL and FastAPI.
- Organization membership controls provider data.
- Locked profile fields protected by API checks and a database trigger.
- WhatsApp signatures and idempotency checked before processing.
- Service-role, Gemini, and WhatsApp secrets stay server-side.
- Audit metadata must not contain secrets or full private message bodies.
