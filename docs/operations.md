# Operations

## Services
`docker compose ps` shows postgres, api, worker and web (migrate runs once at start). The API health endpoint is `GET /api/v1/health`; staff see job counts under **Staff**.

| Task | Command |
|---|---|
| Start / stop | `docker compose up -d --build` / `docker compose down` (add `-v` only to destroy all data) |
| Logs | `docker compose logs -f api worker` |
| Apply new migrations | `docker compose run --rm migrate` |
| Backup database | `./scripts/backup.sh` (writes `backups/pgx-<time>.dump` plus a SHA-256) |
| Test a backup | `./scripts/restore.sh backups/<file>.dump` restores into a scratch database `pgx_restore_check` and prints row counts; it refuses to touch the live database |
| Purge staging (dry run) | `docker compose run --rm api npx tsx src/scripts/purge-staging.ts` |
| Purge staging (delete expired rejected records) | `docker compose run --rm -e PURGE_CONFIRM=yes api npx tsx src/scripts/purge-staging.ts` |

Run the purge daily (cron or the Render cron job in `render.yaml`). Back up the database at least daily and keep copies off the machine, encrypted. Test a restore after any change to the schema and at least monthly.

## Uploaded files
Stored in the `uploads` volume (`/data/storage`): `quarantine/`, `validated/`, `rejected/`. They are not in the database dump. Back the volume up with the same care (for example `docker run --rm -v bioinfo_pbl_uploads:/d -v "$PWD/backups:/b" alpine tar czf /b/uploads.tgz -C /d .`). Restoring a database without its files leaves file records pointing at missing objects; the worker then fails those jobs with `OBJECT_MISSING`.

## Recovery
1. Restore the database dump into a new database (`restore.sh <dump> <name>`), check the counts.
2. Point `DATABASE_URL` at it (or rename), restore the uploads volume, restart `api` and `worker`.
3. Record the incident in the project log. Sessions are in the database, so everyone is signed out only if the sessions table is not restored.

## Updating
Rebuild images (`docker compose up -d --build`); migrations run first. Never edit an applied migration; add a new one. The CPIC tables are versioned: loading a new release creates a new knowledge-base version, and old interpretations keep the version they used.

## Secrets
`.env` is git-ignored and must stay that way. Rotate `SESSION_SECRET` (signs out everyone), database password, collector codes and the CAPTCHA secret if exposed. CI refuses commits that track `.env`, dumps or sequence files.
