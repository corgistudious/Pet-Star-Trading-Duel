#!/usr/bin/env bash
# Deploy / update Đại Chiến Thú Cưng on the VPS (only touches the "dctc" compose project).
# usage: infrastructure/scripts/deploy.sh <git-ref>     e.g. deploy.sh claude/pet-star-trading-duel-luftdb
set -euo pipefail
cd "$(dirname "$0")/../.."
REF=${1:?git ref required}
bash infrastructure/scripts/preflight.sh
bash infrastructure/scripts/backup.sh                     # always back up before an update
PREV=$(git rev-parse HEAD); echo "$PREV" > infrastructure/.last_deployed
git fetch origin "$REF" && git checkout --detach FETCH_HEAD
docker compose -f infrastructure/docker-compose.yml -p dctc build api
docker tag dctc-api:latest "dctc-api:$(git rev-parse --short HEAD)"
docker compose -f infrastructure/docker-compose.yml -p dctc up -d          # migrations run on start (advisory-locked)
for i in $(seq 1 30); do curl -fsS http://127.0.0.1:${API_PORT:-18080}/health/ready && echo && exit 0; sleep 2; done
echo "health check failed — run infrastructure/scripts/rollback.sh" >&2; exit 1
