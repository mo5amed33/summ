# Accounts checklist

Status as of 2026-12-19: **live in a closed pilot** — frontend on Vercel,
backend on Azure Container Apps, Supabase Auth/DB, Gemini connected
server-side. Do not paste secret values into chat or GitHub.

## Already done

- [x] GitHub repository exists (`mo5amed33/summ`; currently public, privacy decision pending)
- [x] Vercel frontend deployed
- [x] Supabase project, Auth URLs, migration, RLS, and grants applied
- [x] Admin profile promoted; draft/publish/year-isolation tested live
- [x] FastAPI Supabase/PostgREST repository adapter implemented
- [x] Supabase JWT HS256 + JWKS verification implemented
- [x] Gemini server integration, fallback, usage/audit, and daily limits implemented and live
- [x] Backend hosted on Azure Container Apps; `/ready` verified (Supabase persistence)
- [x] Email confirmation on (link + 8-digit code) via Gmail custom SMTP; Spam placement is a known caveat
- [x] Meta WhatsApp app/number/webhook configured and verified; secrets in Azure
- [x] Closed pilot running with real students

## Remaining steps, in order

1. [ ] Run `SUMM-remaining-fixes.sql` (migration `202612190003`) in the
   Supabase SQL editor, then `supabase/tests/rls_isolation.sql`; expect
   `SUMM RLS tests: PASS` and check the homepage app counter.
2. [ ] Confirm the profile-personal SQL ran and, once existing students
   fill `institution_name`, validate its constraint (the remaining-fixes
   migration attempts this and reports a NOTICE if rows still violate).
3. [ ] WhatsApp: wait for `summ_deadline_reminder` template approval,
   then add a payment method and finish business verification. No real
   sending before Mohamed's explicit approval; reminders stay in-app
   until then.
4. [ ] Transactional email with custom-domain SPF/DKIM to replace Gmail
   SMTP (confirmation mail can land in Spam today).
5. [ ] Custom domain deferred by decision; stay on
   `https://summ-rose.vercel.app` for now (no domain registered, no card added).

## Later

- [ ] Decide whether to make the GitHub repository private
- [ ] Privacy policy, terms, retention/deletion process
- [ ] Backups, restore test, error monitoring, cost alerts
- [ ] Public launch after the closed pilot
