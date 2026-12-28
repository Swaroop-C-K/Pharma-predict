# Deployment guide

Nothing here has been deployed. These are templates, written to be read and adapted.

## Principles
- HTTPS only. Set `COOKIE_SECURE=true`; the API then marks the session cookie Secure and trusts one proxy hop.
- Same site for web and API (`/api` proxied), so the cookie stays first-party and no CORS is needed.
- Database not reachable from the internet. The API and worker are the only clients.
- Uploads live on a private disk that only the API and worker can read.
- No real human data until ethics approval is recorded (`ALLOW_REAL_DATA` stays false).

## Option A: one VM with Docker Compose (simplest, recommended first)
1. Put a TLS-terminating reverse proxy in front of the `web` container (Caddy, nginx or a cloud load balancer) and forward `X-Forwarded-Proto`.
2. In `.env`: strong `POSTGRES_PASSWORD` and `SESSION_SECRET`, `COOKIE_SECURE=true`, real Turnstile keys, real `COLLECTOR_CODES`. Remove the Postgres port mapping from `docker-compose.yml`.
3. `docker compose up -d --build`, bootstrap the super admin, set up the daily backup and purge jobs, restrict who can reach the host.
4. Run through `docs/security-checklist.md`.

## Option B: Vercel (web) + Render (API, worker, database)
- `apps/web/vercel.json` builds the SPA and rewrites `/api/*` to the API host (replace the placeholder). Browsers then see one origin.
- `render.yaml` defines the database, API (migrations run before each deploy), worker and a nightly purge cron.
- **Limit:** a Render disk attaches to one service, but the API writes uploads and the worker reads them. Before using this option, either run the API and worker in one service, or add an object-storage driver behind the existing storage interface. Do not deploy as written and expect uploads to be processed.
- Free or shared database tiers are not suitable for participant data.

## Environment variables
See `.env.example`. Required in production: `DATABASE_URL`, `SESSION_SECRET`, `TURNSTILE_SECRET`, `COLLECTOR_CODES`, `APPROVED_CONSENT_VERSIONS`, `COOKIE_SECURE=true`. The seed refuses to create demo logins in production unless `ALLOW_DEMO_SEED=true` and explicit passwords are given.

## Before the first real user
Owner decisions in `docs/decisions/OPEN_DECISIONS.md` must be closed: ethics approval and consent text (9, 10), licence check for the reference tables (12), the approved disease, drug and endpoint lists (3, 8), and the statistical defaults (18).
