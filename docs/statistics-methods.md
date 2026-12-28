# Statistics engine (step 7)

Job type `STATS_ANALYSIS`, pipeline `stats-analysis` v0.1.0 (`apps/bioinformatics-worker/src/pgx_worker/stats/`). Read-only on cohort data. It reports **associations only**; it does not infer cause and gives no clinical advice.

## Request
`POST /analysis/stats-jobs` (permission `jobs.trigger`): `{gene, medication, endpoint, includeLimited?, minCell?, referenceGroup?}`. Genes and medications must already be in the approved lists; the endpoint is one of `RESPONSE_IMPROVED`, `ADVERSE_EFFECT`, `CHANGE_SCORE`. `minCell` defaults to 5 and cannot go lower. Results: `GET /analysis/results`, `GET /analysis/results/:id` (permission `analytics.read`); lists: `GET /analysis/options`.

## Cohort (logged waterfall, in this order)
1. All treatment records for the medication.
2. One record per participant: the latest start date is kept (independence).
3. Latest consent must be `GIVEN`.
4. Needs a genotype interpretation for the gene.
5. Conflicting results across the participant's tests are excluded.
6. Genotype must be HIGH (LIMITED only if `includeLimited`) and have a phenotype. UNRESOLVED is excluded, never imputed.
7. Outcome available: `RESPONSE_IMPROVED` excludes UNKNOWN; `ADVERSE_EFFECT` excludes not-assessed (null); `CHANGE_SCORE` needs baseline and follow-up on the most common scale.
8. Phenotype groups under `minCell` are dropped and not shown. Their exclusion count appears as `<5` and the previous step's remaining count is withheld so it cannot be subtracted.

Every step records `n_excluded` and `n_remaining`.

## Endpoints
- **RESPONSE_IMPROVED**: IMPROVED = 1; UNCHANGED or WORSENED = 0. *Placeholder definition pending owner approval (decision 8).*
- **ADVERSE_EFFECT**: any recorded adverse effect = 1; assessed with none = 0.
- **CHANGE_SCORE**: follow-up minus baseline; direction of benefit is not interpreted.

## Methods
| Item | Method |
|---|---|
| Group proportions | Wilson score 95% CI |
| Omnibus (binary) | Pearson chi-square, reported only if every expected count is at least 5, otherwise `valid: false` and no p-value |
| Contrast vs reference (default `<GENE> Normal Metabolizer`) | Fisher exact two-sided; odds ratio with Woolf CI (0.5 added to each cell if any cell is zero, and the result says so); risk difference with Newcombe hybrid-score CI |
| Multiplicity | Benjamini-Hochberg across the contrasts of this analysis (family size stated) |
| Adjusted model | Logistic regression (statsmodels) with standardised age, adherence and dose, only if events and non-events each reach 10 per parameter; refused on separation or non-convergence. Exploratory; p-values not multiplicity-adjusted |
| Continuous | Kruskal-Wallis omnibus; Mann-Whitney U contrasts with a seeded percentile-bootstrap CI for the median difference |

## Result record (`STATS_ASSOCIATION`)
`analysis` (parameters), `status` (`OK` or `NOT_ANALYSABLE`), `data_origin` (SYNTHETIC/MIXED/REAL), `n`, `exclusions`, `groups`, `omnibus`, `contrasts`, `multiplicity`, `model`, `missingness`, `method`, `limitations`, `warnings`, `provenance` (pipeline and library versions, genotype methods, knowledge-base versions, SHA-256 fingerprint of the analysed treatment ids). Re-running the same analysis on unchanged data gives identical numbers (tested).

## Small-cell and disclosure
Groups under 5 are not analysed or shown. Group event counts under 5 are masked in the display (`cell_masked`). P-values, odds ratios and CIs still use exact counts, so a masked cell could be back-calculated. Results need a disclosure review before leaving the team.

## Checks
Methods are tested against hand-computed or published values (Wilson, Fisher tea-tasting p = 0.4857, Woolf, Newcombe, Benjamini-Hochberg, chi-square, Kruskal-Wallis, Mann-Whitney). A planted odds ratio of 3.5 is recovered inside the logistic CI. Cohort exclusion counts are tested on planted data, and the job is run end to end through the API on the seeded cohort.

## Limits
Seeded data has an artificial built-in effect and its genotypes are `SYNTHETIC_ASSIGNED`; every result says so. Sample size is far below any real power calculation (decision 4). No power analysis, no survival or longitudinal models, no ancestry or population stratification, and no correction across separate analyses.
