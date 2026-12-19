# SUMM Database Reconciliation — Phase 2
Read-only diagnostics ready: your_files/SUMM-phase2-diagnostics.sql (single SELECT, slug-level verdicts). NOT run live yet — DB-1/2/3 BLOCKED.
Expected: ministry 74 pre-190006 / 70 post vs live 62; helpful eng-Y1 30 (slug list embedded) vs live 38 (+8=youth hypothesis tested slug-by-slug); 85 rows=44 gov+30 research+11 upload2; 16 discovery slugs.
Migration identity (critical): parent browser ran 202612180005_engagement, 180006_helpful_apps, 180007_profile_personal — NOT remediation 190005/190007. So 190005 only enabled-6 live, 190007+190008 not live, 190006 unproven (diagnostics check its unique effects).
Order after diagnostics+backup: 190005 full → verify/run 190006 → 190007 → 190008 → summ_admin_diagnostics(). All idempotent, no destructive statements; rollback drop trigger/RPC/constraints.
