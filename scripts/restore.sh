#!/usr/bin/env bash
# Restores a backup into a SCRATCH database (default pgx_restore_check) so it can be verified without touching live data.
#   ./scripts/restore.sh backups/pgx-....dump [target_db]
# To replace the live database, restore into a new database and switch over deliberately; this script never drops the live one.
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; [ -f .env ] && . ./.env; set +a
FILE="${1:?usage: restore.sh <dump> [target_db]}"; TARGET="${2:-pgx_restore_check}"
[ "$TARGET" != "$POSTGRES_DB" ] || { echo "refusing to restore over the live database ($POSTGRES_DB)"; exit 1; }
[ -f "$FILE.sha256" ] && sha256sum -c "$FILE.sha256"
docker compose exec -T postgres psql -U "$POSTGRES_USER" -d postgres -c "DROP DATABASE IF EXISTS \"$TARGET\"" -c "CREATE DATABASE \"$TARGET\""
docker compose exec -T postgres pg_restore -U "$POSTGRES_USER" -d "$TARGET" --no-owner < "$FILE"
docker compose exec -T postgres psql -U "$POSTGRES_USER" -d "$TARGET" -tc "SELECT 'participants', count(*) FROM participants UNION ALL SELECT 'kb_alleles', count(*) FROM kb_alleles UNION ALL SELECT 'audit_logs', count(*) FROM audit_logs"
echo "restored into $TARGET. Drop it when finished: docker compose exec postgres psql -U $POSTGRES_USER -d postgres -c 'DROP DATABASE $TARGET'"
