# Administrator guide

## Roles
| Role | Can do |
|---|---|
| Super admin | everything: staff accounts, roles, vocabulary, system health, audit log |
| Admin | review and approve submissions, manage participants and uploads, run interpretation and analyses, read the audit log |
| Researcher | read participants, genetics and analytics |

The server enforces these on every request; hiding a menu item is only a convenience. Roles are changed under **Staff**. You cannot demote or deactivate yourself.

## First setup
1. Create the first super admin with the bootstrap script (README). Choose a long passphrase; there is no MFA yet, so protect these accounts with network restrictions.
2. Load the approved vocabulary. Diseases and medications are an owner-approved list; only a super admin can add to it:
   `POST /api/v1/admin/vocabulary/diseases` `{diseaseName, approvalReference}` and `/medications` `{drugName, approvalReference}`. The approval reference (for example a decision number) is recorded in the audit log. Until terms exist, submissions that use them stay "validation failed".
3. Set the real values in `.env`: `COLLECTOR_CODES` (one per collector team, rotate on departures), `APPROVED_CONSENT_VERSIONS`, `TURNSTILE_SECRET` and the web `VITE_TURNSTILE_SITEKEY`.
4. Leave `ALLOW_REAL_DATA=false` until the project owner records ethics approval.

## Daily work
- Check **Staff > system health** for failed or stuck jobs. A failed job shows a short code (for example `CONSENT_NOT_GIVEN`, `FILE_NOT_VALIDATED`, `CHECKSUM_MISMATCH`); details are in the worker log, not in the browser.
- Review the **Audit log** for denied actions and repeated failed logins.
- Withdrawn consent: record a WITHDRAWN consent entry for the participant; uploads, interpretations and analyses then exclude them. Deleting existing data on withdrawal is a policy decision for the owner (not automated).

## Retention
Rejected submissions are deleted after `STAGING_RETENTION_DAYS` by the purge job (`docs/operations.md`). Approved submissions keep only their reference and codes. Open records past retention are listed, not deleted, so a person decides.

## Known limits
No MFA, no self-service password reset, no malware scanner (files are recorded as "not scanned"), no download endpoint for stored files, and the license terms of the CPIC/PharmVar tables are unconfirmed.
