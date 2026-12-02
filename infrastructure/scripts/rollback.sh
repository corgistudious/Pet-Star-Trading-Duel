#!/usr/bin/env bash
# Roll the API back to the previously deployed commit. Database migrations are forward-only and additive;
# if a migration must be undone, restore the pre-deploy backup with restore.sh into dctc_restore first and verify.
set -euo pipefail
cd "$(dirname "$0")/../.."
PREV=$(cat infrastructure/.last_deployed)
git checkout --detach "$PREV"
docker compose -f infrastructure/docker-compose.yml -p dctc build api
docker compose -f infrastructure/docker-compose.yml -p dctc up -d api
curl -fsS http://127.0.0.1:${API_PORT:-18080}/health/ready && echo " rolled back to $PREV"
