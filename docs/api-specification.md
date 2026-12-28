# API Specification (implemented so far — step 3)

Base: `/api/v1`. JSON only. Errors: `{ "error": { "code", "message", "details?", "correlationId" } }` (also `X-Correlation-Id` header).
Lists: `?page=1&pageSize=25` (max 100) -> `{ data, page, pageSize, total }`.

## Session & CSRF
Cookie session `pgx.sid` (HttpOnly, SameSite=Lax, Secure in production, 8h). Every non-GET request needs header `x-csrf-token`
(obtain via `GET /auth/csrf`, refreshed in login / `/auth/me` responses). Session is regenerated at login.

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | /health | public | `{status:"ok"}` only |
| GET | /auth/csrf | public | issues CSRF token (creates session) |
| POST | /auth/login | public | rate-limited (10/15 min/IP); generic error on failure |
| POST | /auth/logout | any | destroys session |
| GET | /auth/me | any | user + permissions |
| GET | /admin/users | users.manage | paginated |
| POST | /admin/users | users.manage | password >=12 chars, upper+lower+digit |
| PATCH | /admin/users/:id | users.manage | displayName, role, isActive, password; no self-demote/deactivate; last super admin protected |
| GET | /admin/audit-logs | audit.read | filters: action, outcome, actorId |
| GET | /admin/system/health | system.read | db + job-queue counts |

## Role-permission matrix
| Permission | SUPER_ADMIN | ADMIN | RESEARCHER |
|---|:-:|:-:|:-:|
| users.manage, system.read | ✔ | | |
| audit.read | ✔ | ✔ | |
| submissions.review, participants.write, jobs.trigger | ✔ | ✔ | |
| participants.read, analytics.read, genetics.read | ✔ | ✔ | ✔ |

Role and active status are re-read from the database on every request, so changes apply immediately.


## Submission workflow (step 4)

Public intake: `POST /submissions` needs the session CSRF token (the "form token"), a CAPTCHA token verified server-side (Cloudflare Turnstile; fails closed),
a collector access code (`COLLECTOR_CODES`), and is rate-limited (default 30/hour/IP). Bodies are strict: any unlisted field (name, date of birth, address) is rejected with 400 and never stored.
The submitter only ever receives `{ reference, status: "RECEIVED", message }`; duplicate matches and validation outcomes are not echoed back.

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | /submissions/vocabulary | public | disease names, medication names/classes, approved consent versions |
| POST | /submissions | public (CSRF + CAPTCHA + collector code) | sections A-F; stored in staging as PENDING, VALIDATION_FAILED or DUPLICATE_REVIEW |
| GET | /admin/submissions | submissions.review | `?status=&page=&pageSize=`; returns per-status counts |
| GET | /admin/submissions/:id | submissions.review | payload + validation summary (audited view) |
| POST | /admin/submissions/:id/approve | submissions.review | re-validates; one transaction; 422 if errors/duplicate of approved participant; 409 if already decided |
| POST | /admin/submissions/:id/reject | submissions.review | `{ reason }` (3-500 chars) required |
| POST | /admin/submissions/bulk-approve | submissions.review | `{ ids[1..100], confirm }`; `confirm:false` = preview only |
| GET | /participants | participants.read | pseudonymous codes + record counts only |

Bulk approval: the server re-validates every selected record (at preview and again at commit), classes each as `valid | invalid | duplicate | not_eligible`,
and commits all valid ones in a single transaction (all-or-nothing). Everything else stays in staging unchanged. Only PENDING records are bulk-eligible.

Staging rules: payload holds no CAPTCHA token or collector code; after approval it is replaced by a redacted stub (no second copy of approved data);
rejected/pending rows carry `retainUntil` (default 90 days). Real-data submissions are marked failed while `ALLOW_REAL_DATA=false`.
Not stored from the form: the gene of interest (interpretations are produced per gene by the worker in step 6).

## Files, genetic tests and jobs (step 5)
All need a session + CSRF token. File routes never return storage keys, paths or raw content; there is no download endpoint in this release.

| Method | Path | Permission | Notes |
|---|---|---|---|
| POST | /genetic-tests | participants.write | attach a test to an existing participant |
| POST | /files/upload-init | participants.write | `{ geneticTestId, fileFormat, originalFilename, fileSizeBytes, sha256 }`; needs current consent |
| PUT | /files/:id/content | participants.write | raw bytes, `Content-Type: application/octet-stream`, exact `Content-Length` |
| POST | /files/upload-complete | participants.write | signature check, queues a `FILE_VALIDATE` job (202) |
| GET | /files/:id/status | genetics.read | upload status, jobs, validation QC summary and limitations |
| POST | /genetics/analysis-jobs | jobs.trigger | `{ fileId, jobType: "FILE_VALIDATE" }`; one active job per file |
| GET | /genetics/analysis-jobs/:id | genetics.read | job + results (provenance) |
| GET | /genetics/participants/:id | genetics.read | tests, files, interpretations |

## Interpretation jobs (step 6)
`POST /genetics/analysis-jobs` (permission `jobs.trigger`) now also accepts `{ "fileId", "jobType": "VCF_INTERPRET", "missingSitePolicy"?: "UNKNOWN" | "REFERENCE_FOR_MISSING" }`.
- 400 if `missingSitePolicy` is sent with another job type or has another value; 409 unless the file is a `VALIDATED` VCF, or if a job for the file is already active; 202 `{jobId,status}` otherwise.
- The job result (`GET /genetics/analysis-jobs/:id`) has type `STAR_ALLELE_INTERPRETATION`: per-gene `status` (HIGH|LIMITED|UNRESOLVED), diplotype, phenotype, reasons, limitations, candidate pairs, site counts, KB version, pipeline version.
- `GET /genetics/participants/:id` now returns, per test, `interpretations` newest first with `starAllele1/2`, `diplotype`, `phenotype`, `confidenceStatus`, `interpretationMethod`, `knowledgeBaseVersion` and `limitations` (reasons and limitations as text). Interpretation rows from the seed are labelled `SYNTHETIC_ASSIGNED`; worker rows are labelled `vcf-star-allele-interpretation/...`.
- Worker-side failures (set on the job): `FILE_NOT_VALIDATED`, `CONSENT_NOT_GIVEN`, `NOT_ELIGIBLE`, `CHECKSUM_MISMATCH`, `OBJECT_MISSING`, `BAD_POLICY`.

## Statistics (step 7)
See `docs/statistics-methods.md`. `GET /analysis/options`, `POST /analysis/stats-jobs` (202 `{jobId,status}`; 400 for unknown gene/medication/endpoint, `minCell` under 5 or extra fields; 403 without `jobs.trigger`), `GET /analysis/results` (paginated summaries), `GET /analysis/results/:id` (full record). Read access is `analytics.read`.

## Public datasets (2026-12-28)
- `POST /genetics/analysis-jobs` with `VCF_INTERPRET` also accepts `trustStatisticalPhasing: true` for population-phased files (no PS tag). Results are capped at LIMITED and say so.
- `GET /analysis/reference-frequencies?gene=&studyCode=` (permission `analytics.read`): per CPIC site, allele frequency in the imported public cohort next to gnomAD South Asian and all-ancestry counts. Observed counts of 1 to 4 are masked.
