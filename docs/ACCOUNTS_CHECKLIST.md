# Accounts checklist

Status after the Backend + Gemini code increment: code-ready, **not hosted and
not connected to Gemini yet**. Do not paste secret values into chat or GitHub.

## Already done

- [x] GitHub repository exists (`mo5amed33/summ`; currently public, privacy decision pending)
- [x] Vercel frontend deployed
- [x] Supabase project, Auth URLs, migration, RLS, and grants applied
- [x] Admin profile promoted; draft/publish/year-isolation tested live
- [x] FastAPI Supabase/PostgREST repository adapter implemented
- [x] Supabase JWT HS256 + JWKS verification implemented
- [x] Gemini server integration, fallback, usage/audit, and daily limits implemented

## Mohamed's next account/hosting steps, in order

1. [ ] Choose backend hosting: Railway, Render, or VPS/Docker. Confirm any cost before paying.
2. [ ] Create the backend service from the GitHub repository, using `backend/Dockerfile` / the `backend` folder as the service root according to the host UI.
3. [ ] In Supabase dashboard, locate the project URL and server-only service-role/secret key. Do not send them in chat.
4. [ ] In backend hosting secrets/environment variables, set the exact names from `backend/.env.example`:
   `ENVIRONMENT=production`, `REPOSITORY_BACKEND=supabase`, `ALLOW_DEV_AUTH=false`,
   `CORS_ORIGINS=https://summ-rose.vercel.app`, `SUPABASE_URL`,
   `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (or `SUPABASE_SECRET_KEY`),
   and either `SUPABASE_JWT_SECRET` for legacy HS256 or leave JWKS derivation
   from `SUPABASE_URL` / set `SUPABASE_JWKS_URL` explicitly.
5. [ ] Deploy backend and verify `GET /health` and `GET /ready` on its HTTPS URL. `/ready` must report persistence `supabase`; do not proceed if it reports memory or not-ready.
6. [ ] Create a Gemini API key in Google AI Studio/Google Cloud, set budget/alerts, and store it only as backend `GEMINI_API_KEY`. Optionally set `GEMINI_MODEL`, timeout/token/temperature, and daily AI limits.
7. [ ] Redeploy backend, then set Vercel frontend `NEXT_PUBLIC_API_URL` to the backend HTTPS URL and `NEXT_PUBLIC_ENABLE_DEV_AUTH=false`; redeploy frontend.
8. [ ] Log in as a student and test Bousala, exact-segment isolation, a confirmed AI tool, audit/usage rows, and Gemini fallback behavior.
9. [ ] Test RLS/isolation with at least two student segments and, later, two provider organizations before public launch.

## Later

- [ ] Decide whether to make the GitHub repository private; add/sync CI and revised migration
- [ ] Meta Developer App and WhatsApp Business Account
- [ ] WhatsApp business number, webhook HTTPS callback, approved Arabic templates
- [ ] Domain and DNS (`www`/`app` and `api`)
- [ ] Privacy policy, terms, retention/deletion process
- [ ] Backups, restore test, error monitoring, cost alerts
- [ ] Closed pilot before public launch
