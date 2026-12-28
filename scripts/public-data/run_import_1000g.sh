#!/usr/bin/env bash
# Runs the importer inside the worker image so uploads land in the same Docker volume the API and worker use.
#   ./scripts/public-data/run_import_1000g.sh [--limit N] [--no-interpret]
set -euo pipefail
cd "$(dirname "$0")/../.."
set -a; . ./.env; set +a
docker compose up -d postgres >/dev/null
MSYS_NO_PATHCONV=1 docker run --rm --network bioinfo_pbl_default \
  -e DATABASE_URL="postgresql://${POSTGRES_USER}:${POSTGRES_PASSWORD}@postgres:5432/${POSTGRES_DB}" -e FILE_STORAGE_DIR=/data/storage \
  -v bioinfo_pbl_uploads:/data/storage -v "$(pwd -W 2>/dev/null || pwd)/data-public/1000g:/data-public/1000g:ro" \
  -v "$(pwd -W 2>/dev/null || pwd)/apps/bioinformatics-worker/src:/app/src:ro" \
  bioinfo_pbl-worker python -m pgx_worker.public_data.import_1000g --dir /data-public/1000g "$@"
