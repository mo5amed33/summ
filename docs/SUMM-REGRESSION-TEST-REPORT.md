# SUMM Regression Test Report — Phase 2
Backend: 140 passed, 3 warnings (baseline 103 →116 →140; +24 phase2 adversarial: annual editions, competing deadlines, footer/cross-stage contamination, snapshot exact-cap/truncation, Gemini global order/budget/cache/provider error, JS-shell feed/sitemap/off-domain). One path bug in migration-008 test fixed (repo-root relative), re-run green.
Frontend: 59/59 (42+17 admin-university-apps), typecheck clean, next build OK.
Workflow: YAML parse + caps/arg simulation pass. Diagnostics SQL: pglast single SELECT, no DML/DDL. Migration 008: pglast 4 statements, not executed (no local PG/live).
Not executed: live DB/RLS, GitHub runner, Azure/Vercel, live source dry-runs.
Reproduce: backend/.venv/bin/python -m pytest -q ; frontend npm test / typecheck / build.
