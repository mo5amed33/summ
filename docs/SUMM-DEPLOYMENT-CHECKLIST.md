# SUMM Deployment Checklist — Phase 2
1. Backup Supabase. Run SUMM-phase2-diagnostics.sql (read-only), export CSV, reconcile DB-1..4.
2. Run 202612190005 full, verify 190006 effects, run 190007, run 190008. summ_admin_diagnostics().
3. Push summ-production to mo5amed33/summ main (review diff; local copy not git). CI green.
4. Azure pinned backend image from new commit, verify /ready. Vercel READY + admin university-apps edit live test.
5. GitHub discovery: manual dry_run default; named sources mcit/itida/fra/egtap/moa/unicef + JS shells debi/iti/pvtd/deci/depi; caps 40/120; enable only robots-pass. EBI stays disabled (paid).
6. No publishing/auto-approve/notifications. Candidates admin-review only.
Rollback: revert commit, previous Azure pin, drop 007/008 objects if needed (data preserved).
