# Pharmacogenomics Build Tracker

CYP2C19 / CYP2D6 research platform. Academic research only, synthetic data only. Status as of 27 Dec 2026.
(This file replaces the web-page tracker that was published during the build. `docs/PROGRESS.md` holds the same status in short form.)

**9 of 9 build steps built.** 173 tests pass (62 API, 98 worker, 13 web). 26 data tables + 7 knowledge-base tables. 2 genes loaded from the CPIC tables (233 alleles, 17,502 diplotypes).

## How one research record travels through the system

| Stage | Built in | What happens |
|---|---|---|
| Collector fills form | Step 8 | React form, sections A to F; consent version recorded |
| Checks on the server | Step 4 | Strict intake, CAPTCHA, collector code, rate limit; identifiers rejected |
| Staging queue | Step 4 | Held until reviewed; re-validated on every action |
| Admin review | Step 4 | Approve, reject (with reason), or checked all-or-nothing bulk approval |
| Normalised records | Step 4 | Written only on approval; staged copy redacted |
| Audit log | Step 3 | Logins, denials, user changes; no secrets stored |
| VCF upload checks | Step 5 | Consent, size, SHA-256, quarantine folder |
| Python worker | Step 5 | Header, build, genotypes; rejects bad or corrupt files |
| Star alleles to phenotype | Step 6 | CPIC tables; unresolved if the evidence has gaps |
| Analysis cohort | Step 7 | Needs gene result, drug and outcome; logs every exclusion |
| Statistics | Step 7 | Fisher / chi-square, confidence intervals, correction, small-cell rule |
| Dashboard | Step 8 | Every chart shows n, method, limits and source |

Foundation under every stage: PostgreSQL schema with constraints; CPIC/PharmVar knowledge base (CYP2C19, CYP2D6); synthetic cohort of 300; login, sessions, CSRF; role checks; staff management; CAPTCHA, rate limit, duplicate hold; audit log; file upload and validation worker; star-allele interpreter; statistics engine; web app; Docker stack.

CYP2D6 from a plain VCF always ends as unresolved, because the CPIC table needs copy-number information a VCF does not carry.

## Step tracker

### 01. Docs and scope: done
Charter, open decisions, ER diagram, risk register, dataset candidates.

### 02. Database, knowledge base and synthetic data: done
Prisma schema and migrations, SQL check constraints, CPIC tables for both genes imported with file checksums, 300 labelled synthetic participants.
- Constraints verified by inserting bad rows (missing dose unit, phenotype on an unresolved result, duplicate code).
- 25 CYP2D6 and 13 CYP2C19 alleles have no function entry and are treated as unresolved.

### 03. API core: done
Login, sessions, CSRF, role checks, staff management, audit log, error format, pagination.
- Tests run against the real database, including role escalation, session invalidation and rate limiting.
- No multi-factor login yet.

### 04. Submission and approval workflow: done
CAPTCHA, collector code and rate limit; strict intake that rejects names and birth dates; staging with re-runnable validation; duplicate hold; approve, reject and safe bulk approval; staging redacted after approval.
- Tests cover two reviewers approving at once (one wins), a failure mid-bulk rolling everything back, and duplicates never being revealed to the submitter.
- Real-data submissions are blocked until ethics approval is recorded.

### 05. File upload and Python worker: done
Consent-checked upload into a quarantine folder, checksums, VCF / FASTQ / FASTA / PDF validation with QC, a database job queue, and a result record with provenance and limitations.
- Tested end to end: the API accepts a file, the real Python worker validates it, and the API reports the verdict. A GRCh37 file declared as GRCh38 is rejected.
- Malware scanning is not available; files are recorded as not scanned.

### 06. Star-allele interpreter: done
CYP2C19 calls from validated VCFs using the loaded CPIC tables. Any site without usable evidence gives "unresolved"; nothing is guessed. CYP2D6 stays unresolved without copy-number evidence.
- Round trip over 595 CYP2C19 diplotypes: phased data recovers all 595; unphased recovers 588, leaves 7 ambiguous or unresolved, and never returns a wrong call. This checks consistency with the tables, not accuracy on real samples.
- Unphased heterozygous data is often ambiguous, so it is reported as unresolved. Seeded demo cohort results are still labelled as assigned, not called.

### 07. Statistics engine: done
Analysis cohort with a logged exclusion list, group proportions with confidence intervals, Fisher / chi-square / rank tests, multiple-testing correction, a guarded regression model, and a small-group rule.
- Methods are checked against hand-worked and published values; a planted effect is recovered; the same data always gives the same numbers.
- The demo cohort has an artificial built-in effect, and every result says so. Default endpoint coding and thresholds are working defaults for the owner to confirm.

### 08. Frontend: done
Submission form, login, admin and super-admin pages, analytics dashboard, a research-only banner on every page.
- Every chart states its sample size and masks counts under 5. Route guards mirror the role matrix; the server still enforces it.
- Tested in a simulated browser (13 tests) and checked against the live API through the dev proxy. Not yet viewed in a real browser by the builder.

### 09. Hardening and operations: done
Full Docker Compose, CI workflow, deployment templates, backup and restore scripts, staging purge, user and admin guides.
- The full stack (database, API, worker, web) was built and run in Docker: an anonymous submission was approved, a VCF was uploaded through the web container, validated and interpreted by the worker container, and used in an analysis. A backup was restored into a scratch database.
- Not done: nothing is deployed, the CI workflow has not run on GitHub, and the Render template needs a storage change before the API and worker can share uploads.

## What remains (owner)
Close the open decisions in `docs/decisions/OPEN_DECISIONS.md`, check the app in a real browser, run an accessibility and security review, and get ethics sign-off before any real data (`docs/security-checklist.md`).
