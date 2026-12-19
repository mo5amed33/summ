#!/usr/bin/env bash
# SUMM Supabase backup + restore verification (prepared 2026-12-19).
#
# This script never prints connection strings or passwords, never commits
# anything, and refuses to restore into anything that looks like the
# source database. It is a manual safety net before risky migrations --
# it does not replace Supabase Dashboard backups/PITR if the plan has them.
#
# What a backup contains: pg_dump (custom format) of schemas
# public + auth + storage. That includes auth.users (password hashes) --
# treat the file as a secret: keep it offline/encrypted, never commit it
# (backups/ and *.dump are gitignored), never send it in chat.
# What it does NOT contain: Storage object files themselves (only their
# metadata rows). Avatar image files need a separate copy; see
# docs/SUMM-BACKUP-RESTORE.md.
#
# Usage:
#   export SUPABASE_DB_URL='postgresql://postgres.<ref>:<password>@<host>:5432/postgres'
#       # Dashboard -> Connect -> Direct connection (or Session pooler).
#       # Do NOT use the transaction pooler (port 6543) for pg_dump.
#   scripts/backup-supabase.sh backup [out-dir]        # default ./backups
#   scripts/backup-supabase.sh verify <file.dump>
#   CONFIRM_RESTORE_TEST=yes \
#   RESTORE_TEST_DB_URL='postgresql://.../<scratch-db>' \
#     scripts/backup-supabase.sh restore-test <file.dump>
#
# Requires: pg_dump / pg_restore / psql (PostgreSQL client tools, version
# >= the server's major version; check with `pg_dump --version` and
# Dashboard -> Database -> Settings). python3 is used only to compare
# hosts without printing them.

set -euo pipefail
umask 077

die() { echo "ERROR: $*" >&2; exit 1; }
need() { command -v "$1" >/dev/null 2>&1 || die "$1 not found. Install PostgreSQL client tools (e.g. postgresql-client) first."; }

url_field() { # $1=url $2=field(host|port|dbname) -- prints only that field
  URL_VALUE="$1" FIELD="$2" python3 - <<'PY'
import os, urllib.parse
u = urllib.parse.urlparse(os.environ["URL_VALUE"])
f = os.environ["FIELD"]
print({"host": u.hostname or "", "port": str(u.port or 5432),
       "dbname": (u.path or "/").lstrip("/")}[f])
PY
}

cmd_backup() {
  need pg_dump; need python3
  [ -n "${SUPABASE_DB_URL:-}" ] || die "SUPABASE_DB_URL is not set (Dashboard -> Connect -> Direct connection). Do not paste it into chat or commit it."
  local port; port="$(url_field "$SUPABASE_DB_URL" port)"
  [ "$port" != "6543" ] || die "Port 6543 is the transaction pooler; pg_dump needs the direct connection or session pooler (5432)."
  local out_dir="${1:-./backups}"
  mkdir -p "$out_dir"
  local stamp file
  stamp="$(date +%Y%m%d-%H%M%S)"
  file="$out_dir/summ-backup-$stamp.dump"
  [ ! -e "$file" ] || die "$file already exists; wait a second and retry."

  echo "Backing up schemas public, auth, storage -> $file"
  pg_dump "$SUPABASE_DB_URL" \
    --format=custom --no-owner \
    --schema=public --schema=auth --schema=storage \
    --file="$file"

  ( cd "$out_dir" && sha256sum "$(basename "$file")" > "$(basename "$file").sha256" )
  {
    echo "created: $(date -Is)"
    echo "tool: $(pg_dump --version)"
    echo "schemas: public, auth, storage"
    echo "file: $(basename "$file")"
    echo "bytes: $(stat -c%s "$file" 2>/dev/null || stat -f%z "$file")"
    echo "sha256: $(cut -d' ' -f1 "$file.sha256")"
    echo "note: contains auth.users password hashes -- secret. Storage object FILES are not included."
  } > "$file.manifest.txt"
  chmod 600 "$file" "$file.sha256" "$file.manifest.txt"
  echo "Backup written. Now verify it:  $0 verify $file"
}

cmd_verify() {
  need pg_restore
  local file="${1:-}"
  [ -n "$file" ] && [ -f "$file" ] || die "usage: $0 verify <file.dump>"
  if [ -f "$file.sha256" ]; then
    ( cd "$(dirname "$file")" && sha256sum -c "$(basename "$file").sha256" ) \
      || die "checksum mismatch -- backup file is corrupted or was modified."
  else
    echo "WARN: no .sha256 sidecar found; skipping checksum check."
  fi
  local listing entries
  listing="$(pg_restore --list "$file")" || die "pg_restore cannot read $file -- not a valid custom-format dump."
  entries="$(printf '%s\n' "$listing" | grep -c '^[0-9]' || true)"
  echo "Dump readable: $entries TOC entries."
  local t missing=0
  for t in profiles opportunities opportunity_candidates university_apps ministry_apps; do
    if printf '%s\n' "$listing" | grep -Eq "TABLE public $t( |$)"; then
      echo "  ok: public.$t present"
    else
      echo "  MISSING: public.$t not in dump"; missing=1
    fi
  done
  [ "$missing" -eq 0 ] || die "key tables missing from dump -- do not rely on this backup."
  echo "VERIFY PASS: $file"
}

cmd_restore_test() {
  need pg_restore; need psql; need python3
  local file="${1:-}"
  [ -n "$file" ] && [ -f "$file" ] || die "usage: $0 restore-test <file.dump>"
  [ "${CONFIRM_RESTORE_TEST:-}" = "yes" ] || die "Set CONFIRM_RESTORE_TEST=yes to confirm the target is a disposable scratch database."
  [ -n "${RESTORE_TEST_DB_URL:-}" ] || die "RESTORE_TEST_DB_URL is not set (scratch project / local Postgres, NEVER production)."
  [ -n "${SUPABASE_DB_URL:-}" ] || die "SUPABASE_DB_URL must also be set so the script can prove the target is not the source."

  local src_host dst_host dst_db
  src_host="$(url_field "$SUPABASE_DB_URL" host)"
  dst_host="$(url_field "$RESTORE_TEST_DB_URL" host)"
  dst_db="$(url_field "$RESTORE_TEST_DB_URL" dbname)"
  [ -n "$dst_host" ] || die "Could not parse RESTORE_TEST_DB_URL host."
  [ "$dst_host" != "$src_host" ] || die "Restore target host equals source host -- refusing. Use a scratch project or local Postgres."
  case "$dst_host:$dst_db" in
    localhost:*|127.0.0.1:*|*:*test*|*:*restore*|*:*scratch*) ;;
    *) die "Target database name '$dst_db' does not look disposable (expected test/restore/scratch in the name, or localhost). Refusing." ;;
  esac

  cmd_verify "$file"
  echo "Restoring public schema into scratch target (auth/storage metadata is in the dump but not restored here;"
  echo "foreign keys pointing at auth.users may error on a vanilla Postgres -- data rows still load)."
  local log; log="$(mktemp)"
  set +e
  pg_restore --dbname="$RESTORE_TEST_DB_URL" \
    --schema=public --no-owner --no-privileges \
    --clean --if-exists "$file" >"$log" 2>&1
  local rc=$?
  set -e
  local errors; errors="$(grep -c 'pg_restore: error' "$log" || true)"
  echo "pg_restore exit=$rc, error lines=$errors (full log: $log)"
  grep 'pg_restore: error' "$log" | head -5 || true

  echo "Row counts in restored scratch database:"
  psql "$RESTORE_TEST_DB_URL" -v ON_ERROR_STOP=1 -At <<'SQL'
select 'profiles='          || count(*) from public.profiles;
select 'opportunities='     || count(*) from public.opportunities;
select 'candidates='        || count(*) from public.opportunity_candidates;
select 'university_apps='   || count(*) from public.university_apps;
select 'ministry_apps='     || count(*) from public.ministry_apps;
select 'public_policies='   || count(*) from pg_policies where schemaname='public';
select 'public_functions='  || count(*) from pg_proc where pronamespace='public'::regnamespace;
SQL
  echo "RESTORE-TEST DONE: compare the counts above with production (Dashboard table editor /"
  echo "select count(*) per table). Matching counts = the backup is restorable. Then delete the"
  echo "scratch database/project; it contains real user data."
}

case "${1:-}" in
  backup)       shift; cmd_backup "$@" ;;
  verify)       shift; cmd_verify "$@" ;;
  restore-test) shift; cmd_restore_test "$@" ;;
  *) echo "usage: $0 {backup [out-dir]|verify <file.dump>|restore-test <file.dump>}" >&2; exit 2 ;;
esac
