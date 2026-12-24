#!/usr/bin/env bash
# Builds a fresh database on plain Postgres and runs the database tests. Needs PGHOST/PGUSER etc. to point at a server.
set -euo pipefail
cd "$(dirname "$0")/.."
DB=${DB:-inventory_test}
psql -qX -d postgres -c "drop database if exists $DB" -c "create database $DB"
run() { psql -qX -v ON_ERROR_STOP=1 -d "$DB" -f "$1"; }
run scripts/local-shim.sql
for f in supabase/migrations/*.sql; do run "$f"; done
# The tests say current_date for "today", so they run on the shop's clock
[ "${1:-}" = "--no-tests" ] || for f in supabase/tests/*.sql; do PGTZ=Asia/Kolkata run "$f"; done
echo "Database OK"
