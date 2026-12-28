# Build Progress

Updated 2026-12-27. Legend: [x] done, [ ] to do, **NEXT** = in line.

- [x] **1. Docs and scope** - charter, open decisions, ER diagram, risk register
- [x] **2. Database, knowledge base, synthetic data** - 26 tables + 7 `kb_*` tables, SQL constraints, CPIC CYP2C19 + CYP2D6 imported (checksummed), 300 synthetic participants
- [x] **3. API core** - login/sessions/CSRF, RBAC, staff management, audit log, error format, pagination (19 tests passing)
- [x] **4. Submission and approval workflow** - CAPTCHA + collector code + rate limit, strict intake schema, staging with re-runnable validation, duplicate hold, approve/reject, safe bulk approve (single transaction, rollback tested), staging redaction after approval (40 tests passing)
- [x] **5. File upload + Python worker** - quarantine upload, consent check, checksums, VCF/FASTQ/FASTA/PDF validation + QC, DB job queue, provenance output (51 API + 40 worker tests passing)
- [x] **6. Star-allele interpreter** - CYP2C19 from VCF via CPIC tables (phase-aware, never guesses, 595-diplotype round trip); CYP2D6 stays unresolved without copy-number evidence (53 API + 72 worker tests passing)
- [x] **7. Statistics engine** - logged cohort waterfall, Wilson/Fisher/Woolf/Newcombe, chi-square, Kruskal/Mann-Whitney, BH correction, guarded logistic model, small-cell rule; API to run and read results (57 API + 98 worker tests passing)
- [x] **8. Frontend** - submission form A-F, sign in, review queue with bulk check, participants with upload and interpretation, audit, staff, analytics dashboard with denominators and result pages (57 API + 98 worker + 13 web tests passing)
- [x] **9. Hardening and ops** - full Docker Compose run end to end, CI workflow, Vercel/Render templates, backup + restore scripts, staging purge, vocabulary endpoint, production-safe seed, guides (62 API + 98 worker + 13 web tests)

All nine steps are built. After step 9 (2026-12-28): 489 public 1000 Genomes South Asian people and gnomAD frequencies were imported (`docs/public-datasets.md`). **Next is the owner's:** close the open decisions, then a real-browser check, an accessibility and security review, and ethics sign-off before any real data (`docs/security-checklist.md`).

## Known gaps
- Malware scanning unavailable here (files recorded as NOT_SCANNED).
- No download endpoint for stored files (by design for now).
- Render blueprint cannot share one upload disk between API and worker as written (see docs/deployment.md). Nothing has been deployed.
- CI workflow has not run on GitHub; its steps were run locally.
- Diseases and medications can be added by a super admin through the API (with an approval reference); there is no screen for it yet.
- Consent text hash is a placeholder (hash of the version label) until the approved consent text is supplied.
- The staging purge is a script; scheduling it (cron / Render cron) is up to the operator.
- The "last active super admin" guard is a second line of defence that the API cannot reach (self-demotion is refused first); self-protection behaviour is tested.
- No MFA yet. Frontend not yet viewed in a real browser by the builder (see docs/frontend.md).
- MinIO image not pullable; local private-folder storage driver in use.
- Interpreter checked only for self-consistency with the CPIC tables; no real-sample concordance. Unphased het data is often ambiguous and stays unresolved (decision 16).
- Seeded cohort interpretations are still `SYNTHETIC_ASSIGNED` (decision 17).
- Placeholder diseases/drugs/endpoints pending owner decisions (`docs/decisions/OPEN_DECISIONS.md`).
