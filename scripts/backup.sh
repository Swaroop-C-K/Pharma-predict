#!/usr/bin/env bash
# Database backup (compressed, custom format) from the compose postgres service. Uploads are backed up separately (see docs/operations.md).
#   ./scripts/backup.sh [output_dir]        default: ./backups
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; [ -f .env ] && . ./.env; set +a
OUT="${1:-backups}"; mkdir -p "$OUT"
FILE="$OUT/pgx-$(date -u +%Y%m%dT%H%M%SZ).dump"
docker compose exec -T postgres pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom --no-owner > "$FILE"
[ -s "$FILE" ] || { echo "backup is empty, removing"; rm -f "$FILE"; exit 1; }
sha256sum "$FILE" > "$FILE.sha256"
echo "wrote $FILE ($(wc -c < "$FILE") bytes). Backups hold participant data: store them encrypted and access-controlled."
