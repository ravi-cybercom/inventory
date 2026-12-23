#!/usr/bin/env bash
# Joins the migrations into one file that can be pasted into the Supabase SQL Editor.
cd "$(dirname "$0")/.." && { echo "-- Inventory POS: full database. Paste into the Supabase SQL Editor and run once on a new project."; echo "begin;"; cat supabase/migrations/*.sql; echo "commit;"; } > supabase/setup.sql
