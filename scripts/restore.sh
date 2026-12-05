#!/usr/bin/env bash
# Zaxiradan tiklash — BO'SH (yangi) bazaga:  ./scripts/restore.sh backups/amaliyot_YYYYMMDD_HHMM.dump
# DATABASE_URL (yoki DB_HOST/DB_USER/DB_NAME) tiklanadigan MAQSAD bazani ko'rsatadi. Mavjud ma'lumotlar ustiga yozmang!
set -euo pipefail
FILE="${1:?Zaxira fayli yoli kerak}"
if [ -n "${DATABASE_URL:-}" ]; then
  pg_restore --no-owner --no-privileges --exit-on-error -d "$DATABASE_URL" "$FILE"
else
  pg_restore --no-owner --no-privileges --exit-on-error -h "${DB_HOST:-127.0.0.1}" -U "${DB_USER:-postgres}" -d "${DB_NAME:-amaliyot}" "$FILE"
fi
echo "Tiklandi: $FILE"
