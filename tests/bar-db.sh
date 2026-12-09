#!/usr/bin/env bash
# Applies bar/db migrations to a throwaway PostgreSQL database with Supabase-like roles, then runs tests/bar-db.sql.
# Usage: PGHOST=... PGPORT=... PGUSER=postgres tests/bar-db.sh
set -euo pipefail
cd "$(dirname "$0")/.."
DB="bar_test_$$"
psql -v ON_ERROR_STOP=1 -qAt -d postgres -c "create database $DB"
trap 'psql -qAt -d postgres -c "drop database if exists $DB" >/dev/null' EXIT
psql -v ON_ERROR_STOP=1 -qAt -d "$DB" <<'SQL'
do $$ begin
 if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
 if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
 if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role nologin; end if;
end $$;
create schema extensions;
SQL
for f in bar/db/*.sql; do
  echo "migrate $f"
  psql -v ON_ERROR_STOP=1 -qAt -d "$DB" -f "$f" >/dev/null
done
psql -v ON_ERROR_STOP=1 -qAt -d "$DB" -f tests/bar-db.sql
