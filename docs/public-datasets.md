# Public datasets (added 2026-12-28)

Chosen by the owner from the project's public-dataset list. Real people appear here, so everything is labelled and kept apart from the synthetic cohort.

## What was imported
| Source | Scale | What it is | Where it lives |
|---|---|---|---|
| 1000 Genomes Project, NYGC 30x high-coverage phased callset (GRCh38), South Asian group | 489 people (the unrelated 2,504-panel members with super-population SAS: BEB, GIH, ITU, PJL, STU) | Individual genotypes, sliced to the CYP2C19 and CYP2D6 regions, then reduced to records at the CPIC SNV positions | `participants` with study code `1KG-SAS`, `is_synthetic = false`; one genetic test, one VCF file and two interpretations (CYP2C19, CYP2D6) each |
| gnomAD v4.1 (joint exomes and genomes) | 158 of the 174 CPIC SNV sites (16 are not in gnomAD); 1,738 rows (all ancestry groups) | Aggregate allele counts only, no individuals | `reference_variant_frequencies`, provenance in `kb_sources` |
| PharmLines / Lifelines | **not imported** | See below | none |

Reproduce: `scripts/public-data/fetch_1000g.sh` (slices the regions with bcftools in a throwaway container, HTTP range requests, about 0.5 MB), `scripts/public-data/run_import_1000g.sh` (imports and runs the real validation and interpretation pipeline in the worker image), and `python -m pgx_worker.public_data.import_gnomad` (about 175 polite API calls, backs off when rate limited). Raw slices stay in `data-public/` (git-ignored).

## How the 1000 Genomes people were handled
- **Records kept:** only those at CPIC SNV positions (data minimisation). Indel records at those positions are dropped and counted; split multi-allelic records are merged into one so the interpreter does not see duplicates.
- **Consent record:** version `1000G-OPEN-DATA-RELEASE`, status GIVEN, method "open public release by the 1000 Genomes Project (not obtained by this project)". The platform's consent checks therefore pass, but this is a statement about the source, not a new consent.
- **Interpretation settings:** every file was validated by the real worker, then interpreted with `missingSitePolicy = REFERENCE_FOR_MISSING` (the callset lists every polymorphic site of 3,202 people, so an absent CPIC position means no variation there) and `trustStatisticalPhasing = true` (the data are phased by SHAPEIT4.2.2 across the chromosome, with no phase-set tag). Both settings cap results at **LIMITED**, and the result text says so. No imported person has a HIGH result, by design.
- **Result:** CYP2C19 gave a phenotype for 475 people (Intermediate 197, Normal 113, Poor 80, Rapid 73, Ultrarapid 12); 14 are unresolved (13 carry *40, which has no entry in the function table; 1 genotype matches no allele pair). CYP2D6 is unresolved for all 489, since a VCF has no copy-number evidence.
- **Cross-check against gnomAD:** allele frequencies of the imported people against gnomAD South Asian at 74 comparable sites correlate at 0.9985 with a largest difference of 3.8 percentage points (for example rs4244285 / CYP2C19 *2: 35.8% here, 32.0% in gnomAD). This supports the extraction and import; it does not validate the star-allele calls.
- **What it cannot do:** these people have no medication or response data, so they never enter the association analyses (they drop out at the first step of the cohort log). They feed the cohort overview and the frequency comparison.

## PharmLines / Lifelines
From public sources, PharmLines is the Groningen initiative linking the Lifelines cohort to a prescription database. Its published work is about how often CYP2D6, CYP2C19 and CYP2C9 substrates and inhibitors are co-prescribed. I found no genotype data, no open individual-level files and no confirmation of a CC BY 4.0 data record (the 2020 paper is open access). Lifelines data normally needs an access application. Nothing was downloaded. If you can share the exact NLM Dataset Catalog link, I can check whether a summary table can be used.

## Still open
- Terms of use for 1000 Genomes (IGSR statement) and gnomAD need owner confirmation; third-party listings of gnomAD's licence disagree. Both are recorded as "to be confirmed".
- The "synthetic only" rule now has a documented exception for these two public sources (decision 19).
