# SUMM student workspace

This update adds the mobile-first student workspace: hamburger drawer,
bottom navigation, notes, courses, deadline tracking, reminder settings,
the «تطبيقات هتساعدك» helpful-apps directory for every stage, and the stage-isolated ministry applications directory.

## Database

Apply this migration once, after the foundation migration:

```text
supabase/migrations/202612180001_student_workspace.sql
```

It creates:

- `courses`
- `course_tasks`
- `notes`
- `study_reminder_preferences`
- `notification_jobs`
- `notification_deliveries`
- `university_apps`
- `saved_university_apps`
- `ministry_apps`
- `saved_ministry_apps`
- `site_settings`

Personal rows are owner-only through RLS. Notification jobs and deliveries
are owner-readable but backend-written. Helpful apps
(`university_apps`, despite the table name) carry one row per stage and
are visible only to an onboarded profile in that exact stage whose
grade/year, track/faculty, and education system match the row's
eligibility arrays. For university rows both `faculties` and `tracks`
restrictions are honored, so a pharmacy-only row never reaches an
engineering student. An empty eligibility array means unrestricted
within that dimension and that stage only; it never exposes another
stage. The homepage `public_stats()` counter deduplicates these rows
by slug base across stages and across both directories.

The ministry directory (`ministry_apps`) is separate from the helpful-apps
directory so official government services keep their own eligibility model.
Ministry trainings/grants are opportunities, not directory rows: they reach
فرصي only through discovery candidates and admin review.
Each ministry row belongs to exactly one stage; initiatives spanning youth and
secondary (Digital Egypt Cubs) are seeded as separate youth and secondary rows.
RLS requires an onboarded profile in the row's stage with exact grade,
education-system, and track matches (youth has no track). Empty eligibility
arrays mean unrestricted only within that row's stage. Saving requires current
exact-segment visibility. Admins manage all rows through `/admin`, but the
student page re-applies the admin's own exact segment before rendering, so
management access does not leak other stages into the student view.

The migration seeds 12 published, verified ministry entries checked against
official ministry pages on 2026-12-18: Ministry of Education learning materials
(youth + secondary rows) and secondary curricula/books; Digital Egypt Marvels
(primary 4–6); Digital Egypt Cubs (preparatory + secondary 1–2 rows);
electronic university admissions (secondary grade 3, general/STEM/technical/
international); Youth and Sports Subscribe portal (secondary + university
rows); Microsoft 365 for Egyptian universities (years 1–6, excluding
graduates); Mahara-Tech and Digital Egypt (university/graduate). Periodic
registration (Marvels/Cubs/admissions) is described without claiming a cohort
or phase is currently open. Egyptian Knowledge Bank was not seeded because a
current official registration flow and unambiguous ministry ownership were not
verified from an authoritative source during implementation.

Helpful apps are seeded for youth and secondary as well as university
(`202612180006_helpful_apps_all_stages.sql`). The admin page provides full
create/edit/delete/publish/archive CRUD for the directory, including exact
eligibility arrays, registration steps/requirements, links, pricing, sort
order, and verification fields. The UI only allows publishing when the entry
is marked verified and has a source URL plus `last_verified_at`.

`site_settings` stores the editable footer under `key='footer'` as structured
JSON. It is publicly readable (including signed-out visitors) and writable
only by admins through RLS. The migration seeds safe SUMM defaults with empty
contact/social fields; Mohamed can add his real email, phone, addresses,
social links, ordered bilingual link columns, privacy/terms links, and
copyright text from `/admin`. If the table/row is unavailable before the
migration is applied, the frontend renders bundled defaults.

The top header is configured the same way under `key='header'` as
`{"items": [...]}`: an ordered list of navigation ids (`dashboard`,
`assistant`, `notes`, `deadlines`, `courses`, `ministry-apps`,
`university-apps`, `settings`, `stage-change`, `admin`), capped at 5.
The migration seeds `["dashboard", "assistant", "deadlines", "courses"]`;
Mohamed edits the selection and order from the header editor in `/admin`
(toggle cards, up/down ordering, live top-bar preview). Unknown or
duplicate ids are dropped by the frontend, which falls back to the seeded
defaults when the row/table is unavailable. Logout lives only in the
drawer, not on the admin page.

## Frontend routes

- `/courses` — personal course CRUD.
- `/deadlines` — task/deadline CRUD, today/week/overdue filters, and a
  deterministic weekly plan from stored due dates and priorities.
- `/notes` — private notes, optional course link, pinning, and search.
- `/ministry-apps` — official Egyptian government/ministry apps and services only (e.g. Digital Egypt, Egypt Pass, My NTRA), for every onboarded stage, with search, ministry/category filters derived only from visible entries, and saved apps. Ministry trainings/grants are never listed here; they reach فرصي only through discovery candidates and admin review.
- `/university-apps` — «تطبيقات هتساعدك», the helpful-apps directory for
  every onboarded stage (exact stage/grade/track isolation) and saved apps.
- `/profile` — photo/avatar, bio, links, governorate/city, interests and
  skills, mandatory institution (school/university) name, and a
  profile-completeness percentage from real filled fields. Stage data
  stays locked except via an approved stage-change request.
- `/settings` — WhatsApp number/opt-in, reminder mode, study time, quiet
  hours, timezone, and daily-digest preference.

The drawer contains فرصي، مساعد SUMM، ملاحظاتي، متابعة المواعيد، كورساتي،
تطبيقات هتساعدك, تطبيقات الوزارات, الإعدادات,
طلب تغيير المرحلة, and logout.
The mobile bottom navigation contains فرصي، مساعد SUMM، مواعيدي، كورساتي and
respects the device safe area.

## WhatsApp reminder scheduler

**Honest status (2026-12-19): no real WhatsApp reminders are sent yet.**
The Meta app, business number, and webhook are configured, but the
deadline-reminder template is still under Meta review and no payment
method is attached. Until template approval + payment + Mohamed's
explicit approval, reminders are in-app only and the UI must not claim
otherwise. The scheduler below is ready to enable at that point.

The scheduler is intentionally separate from `app.main` and
`app.services.repository`:

- `app/services/notifications.py` — deterministic trigger calculation,
  timezone/quiet-hours handling, opt-in checks, idempotency keys, Arabic
  fallback copy, Meta text/template payloads, and the processor.
- `app/services/notification_store.py` — Supabase PostgREST candidate
  loading and atomic job claiming/delivery ledger writes.
- `app/jobs/send_course_reminders.py` — scheduler entrypoint.

Dry run (default; no job claims and no Meta calls):

```bash
cd backend
python -m app.jobs.send_course_reminders
```

Actual sending, after Meta credentials and the approved template exist:

```bash
cd backend
python -m app.jobs.send_course_reminders --send
```

Run the `--send` command every five minutes from an Azure Container Apps
Job or another scheduler, using the same backend image and server-only
environment variables as `summ-api`:

- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY` (or `SUPABASE_SECRET_KEY`)
- `WHATSAPP_ACCESS_TOKEN`
- `WHATSAPP_PHONE_NUMBER_ID`
- `WHATSAPP_DEADLINE_TEMPLATE_NAME`
- `WHATSAPP_DEADLINE_TEMPLATE_LANGUAGE`

Outside Meta's 24-hour customer-service window, the approved utility
template body parameters are:

1. Course name
2. Required task
3. Time remaining
4. Direct lesson/task link

Inside the 24-hour window, the processor sends concise free-form Arabic
text with the same fields. `study_reminder_preferences.whatsapp_last_inbound_at`
must be updated by the future WhatsApp webhook handler when a student
messages SUMM; until then, reminders safely use the approved template path.

Gemini is optional. The processor accepts an injected summarizer, but the
scheduler currently passes `None`, so the deterministic Arabic fallback is
used and no deadline can be invented by a model. A later integration can
summarize/prioritize the already-authorized task list while keeping the
deterministic eligibility and scheduling logic unchanged.

## Mobile acceptance checks

The workspace is designed for 360px, 390px, and 430px widths:

- No intentional horizontal page scroll; long Arabic/URLs wrap.
- Header is compact (56px content height plus safe-area inset).
- Drawer rows and primary actions use approximately 44px touch targets.
- Bottom navigation includes `env(safe-area-inset-bottom)`.
- Form controls use 16px text to avoid iOS focus zoom.
- Cards use 16–20px radius and compact padding; layouts collapse to one
  column before expanding on larger screens.
- Filter chips may scroll horizontally within their own row without making
  the page scroll sideways.
