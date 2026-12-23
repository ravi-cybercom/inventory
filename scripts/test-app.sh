#!/usr/bin/env bash
# Opens every screen against a fresh sample database. Needs a Postgres server (PGHOST, PGUSER and so on).
set -euo pipefail
cd "$(dirname "$0")/.."
export DB=${DB:-inventory_app_test} API_PORT=${API_PORT:-54399}
./scripts/test-db.sh --no-tests >/dev/null
psql -qd "$DB" -c "insert into auth.users(email, encrypted_password, raw_user_meta_data) values ('admin@example.com','password1','{\"full_name\":\"Asha Admin\"}')"
psql -qd "$DB" -v ON_ERROR_STOP=1 -f supabase/sample-data.sql >/dev/null
node scripts/dev-server.mjs & API=$!; trap 'kill $API' EXIT; sleep 1
VITE_SUPABASE_URL=http://localhost:$API_PORT VITE_SUPABASE_KEY=local-test-key-0000 NO_PROXY=localhost npx vitest run "$@"
