#!/usr/bin/env bash
# Logical backup of the game database only (custom format, compressed), with retention. Run from cron, e.g. hourly.
# Copy the files off the VPS (rclone/rsync to another host) — a backup on the same disk is not a disaster backup.
set -euo pipefail
DIR=${BACKUP_DIR:-/var/backups/dctc}; KEEP_DAYS=${KEEP_DAYS:-14}
mkdir -p "$DIR"
f="$DIR/dctc-$(date -u +%Y%m%dT%H%M%SZ).dump"
docker compose -p dctc exec -T db pg_dump -U dctc -d dctc -Fc > "$f.part" && mv "$f.part" "$f"
sha256sum "$f" > "$f.sha256"
find "$DIR" -name 'dctc-*.dump*' -mtime +"$KEEP_DAYS" -delete
echo "backup: $f"
