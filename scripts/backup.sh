#!/usr/bin/env bash
# Zaxira nusxa (PostgreSQL). Foydalanish:  DATABASE_URL=postgres://... ./scripts/backup.sh [papka]
# yoki lokal:  DB_NAME=amaliyot DB_USER=postgres DB_HOST=127.0.0.1 PGPASSWORD=... ./scripts/backup.sh
set -euo pipefail
DIR="${1:-./backups}"; mkdir -p "$DIR"
FILE="$DIR/amaliyot_$(TZ=Asia/Tashkent date +%Y%m%d_%H%M).dump"
if [ -n "${DATABASE_URL:-}" ]; then
  pg_dump --format=custom --no-owner --no-privileges "$DATABASE_URL" -f "$FILE"
else
  pg_dump --format=custom --no-owner --no-privileges -h "${DB_HOST:-127.0.0.1}" -U "${DB_USER:-postgres}" "${DB_NAME:-amaliyot}" -f "$FILE"
fi
echo "Zaxira tayyor: $FILE"
