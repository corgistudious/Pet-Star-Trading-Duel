#!/usr/bin/env bash
# Restores a dump into a NEW database (dctc_restore) so production is never overwritten by accident; switch over manually.
set -euo pipefail
f=${1:?usage: restore.sh /path/dctc-....dump}
sha256sum -c "$f.sha256"
docker compose -p dctc exec -T db psql -U dctc -d postgres -c "DROP DATABASE IF EXISTS dctc_restore" -c "CREATE DATABASE dctc_restore"
docker compose -p dctc exec -T db pg_restore -U dctc -d dctc_restore --no-owner < "$f"
echo "restored into dctc_restore — verify, then switch DATABASE_URL"
