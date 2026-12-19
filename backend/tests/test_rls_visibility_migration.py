"""Static guards for migration 202612190009 + rls_isolation.sql.

No live database is touched: the SQL is parsed with the real
PostgreSQL grammar (pglast, when available) and the clauses that
close the RLS-verification gaps are asserted verbatim, so a future
edit cannot silently drop the directory-governorate check, the
saved/applications/reminders visibility check, or reintroduce the
public_stats delta contradiction (assertion said 5, comment and
failure message said 6; 5 distinct slug bases is correct).
"""

import re
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
MIGRATION = (
    ROOT / "supabase/migrations/202612190009_rls_visibility_write_checks.sql"
)
RLS_TESTS = ROOT / "supabase/tests/rls_isolation.sql"

GOVERNORATE_CLAUSE = (
    "cardinality(target.governorates) = 0 "
    "or p.governorate = any(target.governorates)"
)


def _migration_sql() -> str:
    return MIGRATION.read_text(encoding="utf-8")


def _rls_sql() -> str:
    return RLS_TESTS.read_text(encoding="utf-8")


def test_migration_009_parses_and_is_idempotent_shaped():
    sql = _migration_sql()
    # Self-contained + re-runnable: columns and policies are guarded,
    # functions are create-or-replace, and nothing mutates data.
    assert sql.count("add column if not exists governorates") == 2
    assert sql.count("create or replace function public.") == 2
    assert "insert into" not in sql.lower()
    assert "delete from" not in sql.lower()
    assert "update public." not in sql.lower()
    pglast = pytest.importorskip("pglast")
    assert len(pglast.parse_sql(sql)) > 20


def test_directory_visibility_functions_check_governorates():
    sql = _migration_sql()
    for function in (
        "university_app_visible_to_me",
        "ministry_app_visible_to_me",
    ):
        body = sql.split(f"function public.{function}", 1)[1]
        body = body.split("$$;", 1)[0]
        assert GOVERNORATE_CLAUSE in body, function
    # The university definition must keep the 202612190002 tracks
    # clause (the EPSF pharmacy leak fix), not regress to faculties
    # only.
    assert "cardinality(target.tracks) = 0 or p.track = any(target.tracks)" in sql
    assert "cardinality(target.faculties) = 0" in sql


def test_saved_applications_reminders_insert_update_require_visibility():
    sql = _migration_sql()
    for table in ("saved_opportunities", "applications", "reminders"):
        for action in ("insert", "update"):
            policy = f"create policy {table}_{action}_visible on public.{table}"
            assert policy in sql, policy
        # Read/delete stay owner-only so existing rows remain
        # inspectable/removable if the opportunity becomes invisible.
        assert f"create policy {table}_read_own on public.{table}" in sql
        assert f"create policy {table}_delete_own on public.{table}" in sql
    # Every insert/update check delegates to the one visibility
    # function (3 tables x insert+update).
    assert sql.count("public.opportunity_visible_to_me(o)") == 6
    # The old owner-only for-all policies are dropped, not left as a
    # permissive OR alongside the new ones.
    for old in ("saved_own", "applications_own", "reminders_own"):
        assert f"drop policy if exists {old} on" in sql
    assert "\nfor all " not in sql  # no for-all policy clause (comments aside)


def test_rls_isolation_sql_parses_and_delta_is_consistent():
    sql = _rls_sql()
    pglast = pytest.importorskip("pglast")
    assert len(pglast.parse_sql(sql)) > 50
    # Delta contradiction fixed: assertion, failure message, and
    # fixture comment all agree on 5 distinct slug bases (the two
    # ministry rows share the summ-test-ministry base).
    assert "after_count - before_count <> 5" in sql
    assert "expected=5" in sql
    assert "expected=6" not in sql
    assert "5 distinct slug bases" in sql
    # The test file requires the new migration and says so.
    assert "202612190009_rls_visibility_write_checks.sql" in sql


def test_rls_isolation_sql_covers_write_side_and_directory_governorates():
    sql = _rls_sql()
    # Directory governorate fixtures + read assertions.
    assert "array['القاهرة'], 'published'" in sql
    assert "array['الدقهلية'], 'published'" in sql
    assert sql.count("(governorate)") >= 3
    # Write-side cases for every guarded table, incl. the
    # opportunity_id-swap update bypass and saved directory apps.
    for table in (
        "saved_opportunities",
        "applications",
        "reminders",
        "saved_university_apps",
        "saved_ministry_apps",
    ):
        assert f"insert into public.{table}" in sql, table
    assert sql.count("summ_assert_write_denied") >= 12
    assert sql.count("summ_assert_write_ok") >= 8
    assert sql.count("swap ") >= 3
    # Denials must be RLS denials specifically, never any-error.
    assert "exception when insufficient_privilege" in sql
    # Still a single rolled-back transaction.
    assert re.search(r"^begin;", sql, re.MULTILINE)
    assert sql.rstrip().endswith("rollback;")
