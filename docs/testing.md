# Testing

| Suite | Where | Count | Needs |
|---|---|---|---|
| API (auth, submissions, files, analysis, ops) | `apps/api/tests` | 62 | Postgres with the seeded demo cohort; Python worker for the end-to-end cases |
| Worker (validators, interpreter, jobs, statistics) | `apps/bioinformatics-worker/tests` | 98 | Postgres for the job tests (they skip if unreachable) |
| Web | `apps/web/src/test` | 13 | nothing (jsdom, fetch mocked) |

Run: `npm test -w apps/api`, `cd apps/bioinformatics-worker && python -m pytest tests`, `npm test -w apps/web`. CI (`.github/workflows/ci.yml`) runs all three from an empty database, typechecks, builds the web app and the three Docker images, and checks that no `.env`, dump or sequence file is tracked. The workflow has not run on GitHub yet; its steps were exercised locally one by one.

**Stop the compose worker before running the API tests** (`docker compose stop worker`). The tests start their own worker against private test files; a second worker polling the same database would claim their jobs and fail them. CI has no such container.

## What the tests are meant to catch
- Role escalation and permission checks; session fixation; CSRF; rate limits; uniform error shape.
- Identifier fields rejected at intake; staging redacted on approval; two reviewers approving at once; bulk approval rolling back on a mid-way failure.
- Uploads: consent, size, checksum, magic bytes, quarantine, path traversal.
- Interpreter: hand-checked allele scenarios, every unusable-evidence case, an exhaustive round trip over 595 CYP2C19 diplotypes (phased and unphased) that must never return a wrong call.
- Statistics: values worked out by hand or from published examples, planted effects, exclusion counts, small-cell masking, reproducibility.
- Web: route guards by role, sign-in and form error handling, payload building (no identity fields; "not assessed" vs "none"; "unknown" vs "no").

## Done by hand for step 9
The Compose stack was built and run; a record was submitted anonymously, approved, given a VCF through nginx, validated and interpreted by the worker container over the shared volume, and used in a statistics job. A database backup was restored into a scratch database and the restore script refused the live one. Test data from that run was removed.

## Not covered
Real-browser and accessibility testing, load and penetration testing, CI on GitHub itself, upgrade-in-place with data, and any real (non-synthetic) sample.
