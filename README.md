# Pharmacogenomics Research Platform (CYP2C19 / CYP2D6)

Academic research only. Not a clinical tool: no diagnosis, dosing or prescribing advice. Synthetic data only until an ethics approval is recorded. Full spec: `pharmacogenomics_project_execution_spec.md`.

## What it is
A submission portal and review workflow feeding a normalised PostgreSQL database; a Python worker that validates uploaded files and calls CYP2C19 star alleles from VCFs using the CPIC tables; a statistics engine reporting associations with sample size, method, intervals and limitations; and a web dashboard. CYP2D6 stays "unresolved" without copy-number evidence, and nothing is guessed from incomplete evidence.

## Run the whole stack (Docker)
```
cp .env.example .env            # then edit: set your own passwords and secrets
docker compose up -d --build    # postgres, migrations + knowledge base, api, worker, web
```
Open http://localhost:8080. Only that port (and Postgres on 127.0.0.1:5432) is published.

First staff login, pick one:
- **Real setup:** `BOOTSTRAP_EMAIL=you@org BOOTSTRAP_PASSWORD='Str0ng-Passphrase' docker compose run --rm -e BOOTSTRAP_EMAIL -e BOOTSTRAP_PASSWORD api npx tsx src/scripts/bootstrap-superadmin.ts`
- **Demo (empty database only):** `docker compose --profile demo run --rm seed-demo` creates `superadmin@example.test` / `admin@example.test` (passwords from `.env`) and 300 synthetic participants whose effect is artificial.

## Develop without Docker for the apps
```
docker compose up -d postgres
npm install
cp .env apps/api/.env
cd apps/api && npx prisma migrate dev && npx tsx prisma/seed.ts     # demo seed outside production
npm run api:dev        # :4000
npm run web:dev        # :5173, proxies /api to :4000
pip install -r apps/bioinformatics-worker/requirements.txt
cd apps/bioinformatics-worker && PYTHONPATH=src python -m pgx_worker
```

## Tests
`npm test -w apps/api` (needs the database and Python), `npm test -w apps/web`, `cd apps/bioinformatics-worker && python -m pytest tests`. Details: `docs/testing.md`.

## Documents
| Topic | File |
|---|---|
| Build status and known gaps | `docs/PROGRESS.md` |
| Charter, open decisions, risks | `docs/project-charter.md`, `docs/decisions/OPEN_DECISIONS.md`, `docs/risk-register.md` |
| Data model | `docs/database-er-diagram.md` |
| API | `docs/api-specification.md` |
| Bioinformatics and statistics | `docs/bioinformatics-pipeline.md`, `docs/statistics-methods.md` |
| Frontend | `docs/frontend.md` |
| Public datasets (1000 Genomes, gnomAD) | `docs/public-datasets.md` |
| For data collectors, reviewers, researchers | `docs/user-guide.md` |
| For administrators | `docs/admin-guide.md`, `docs/operations.md` |
| Putting it online | `docs/deployment.md`, `docs/security-checklist.md` |

Reference tables (CPIC/PharmVar) are regenerated with `python database/reference/convert_cpic.py`. Their licence terms are for the owner to confirm (decision 12).
