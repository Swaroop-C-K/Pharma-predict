# Frontend (step 8)

`apps/web`: React 18, TypeScript, Vite, React Router, TanStack Query, Recharts. Plain CSS with light and dark themes. Run with `npm run web:dev` (port 5173); Vite proxies `/api` to the API on port 4000 so cookies stay same-origin and no CORS is needed. Tests: `npm test -w apps/web`.

## Pages and who sees them
| Route | Who | Content |
|---|---|---|
| `/` | everyone | what the platform is and is not; ground rules |
| `/submit` | everyone (needs a collector access code) | form with sections A to F; server field errors are shown on the fields; confirmation shows the reference only |
| `/login` | everyone | staff sign in |
| `/analytics`, `/analytics/results/:id` | `analytics.read` | cohort overview, charts with their denominators, run an analysis (`jobs.trigger`), saved results |
| `/admin`, `/admin/submissions/:id` | `submissions.review` | queue with status counts, bulk check then confirm, single approve and reject with a reason |
| `/participants`, `/participants/:id` | `participants.read` | pseudonymous list; genetic tests, file upload (`participants.write`), interpretation (`jobs.trigger`) |
| `/audit` | `audit.read` | filterable audit log |
| `/users` | `users.manage` | staff accounts, roles, health counters |

Navigation and route guards only mirror the role matrix for convenience. The API checks every permission again.

## Rules the UI follows
- A banner on every page: research only, not clinical advice, synthetic data only.
- Every chart caption states n (the denominator), the data source and the masking rule. Counts of 1 to 4 appear as `<5`; masked cells are not drawn.
- "Unresolved" genotype is a visible category. It is never filled in.
- Adverse effects keep three states: not assessed, assessed none, present. Concomitant medications and CYP inhibitor keep "unknown" apart from "no".
- The form has no free-text identity fields and warns against entering identifiers. Only the server's approved lists feed the disease and medication drop-downs.
- Result pages show the exclusion waterfall, intervals, multiplicity method, model status, limitations and provenance.

## CAPTCHA
Set `VITE_TURNSTILE_SITEKEY` to use the Cloudflare Turnstile widget. Without it the form sends a placeholder token and says so on screen; the API still runs its own check (the development secret accepts any token). Never ship without a real key.

## Not done yet
- No visual check in a real browser has been made by me; tests run in jsdom and the production build compiles.
- No end-to-end browser test (Playwright) yet.
- No MFA or password-change screen. Staff cannot reset passwords themselves.
- Admin cannot yet add diseases or medications from the UI.
- Accessibility has had a keyboard and label pass in code only; no screen-reader or contrast audit.

## Visual style (redesign, 2026-12-28)
Primary style from a Mayo Clinic page, tile rhythm from Apple's "Explore the line-up". The full lock is `.tastemaker/style-lock.md` (palette with checked contrast, type, radii, motion, "do not" list).
- **Chrome:** research-only strip, white top bar with a constructed logo (two interlocking rings, the two alleles), a blue gradient band with breadcrumb and serif title on every page.
- **Type:** Source Serif 4 for headings, Source Sans 3 for text, both self-hosted (`@fontsource-variable`), so the strict content-security policy needs no font host.
- **Home:** hero band, four soft-gradient tiles, a five-step flow, ground rules with one CC0 photo, closing band. Motion uses GSAP on this page only (loaded on demand, skipped for reduced motion); staff pages use a short CSS rise and skeleton loaders.
- **Colour:** one colour per metabolizer phenotype, shared by every chart and legend. Light and dark themes both pass the contrast contract.
- **Checks:** `taste_score.py` 98/100 (the only note is the loading skeleton shimmer). Screenshots were taken in headless Chrome at 1440 px (light and dark) and 390 px.
- **Not copied:** Mayo Clinic's logo, typeface, wording and photography, and Apple's imagery.
