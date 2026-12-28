# Pre-go-live security checklist

Tick every line before any non-synthetic data, or any exposure beyond localhost. Items marked (gap) are not built yet.

- [ ] Ethics approval and consent text recorded; `APPROVED_CONSENT_VERSIONS` matches it.
- [ ] HTTPS in front of the web container; `COOKIE_SECURE=true`; HSTS set at the proxy.
- [ ] Postgres port not published; strong unique passwords; separate database user for the app if possible.
- [ ] `.env` not in version control; secrets rotated from any development value; collector codes unique per team.
- [ ] Real Turnstile site key and secret (not the test keys that always pass).
- [ ] Demo logins and the synthetic cohort are not present (`SELECT count(*) FROM users WHERE email LIKE '%@example.test'` returns 0).
- [ ] Super admin accounts few, named, with long passphrases. (gap) MFA.
- [ ] Backups run daily, are encrypted and stored off the host; a restore was tested this month.
- [ ] Uploads volume private, backed up, and excluded from any web root.
- [ ] (gap) Malware scanning of uploads; until then files are labelled NOT_SCANNED and are never executed or served.
- [ ] Audit log reviewed on a schedule; no passwords, tokens or sequence data appear in logs.
- [ ] Rate limits set for the expected users; reverse proxy limits request size to the upload cap.
- [ ] Container images rebuilt from patched bases; `npm audit` and `pip list --outdated` reviewed.
- [ ] Data-sharing and disclosure review process agreed before any result leaves the team (small-cell masking is not enough on its own).
- [ ] Reference-table licences confirmed by the owner (decision 12).
