# Open Decisions (need project-owner approval)

Status: OPEN unless marked DECIDED. Working defaults are used for the synthetic demo only and are **not** scientific commitments.

| # | Decision | Status | Working default for synthetic demo |
|---|---|---|---|
| 1 | Target disease(s) | OPEN | Placeholder vocabulary: Major depressive disorder, Acute coronary syndrome (labelled demo) |
| 2 | Medication(s) | OPEN | Demo: clopidogrel (CYP2C19), citalopram/escitalopram (CYP2C19), codeine/tramadol (CYP2D6) |
| 3 | Inclusion/exclusion criteria | OPEN | Needs a linked participant + exposure + genetic result + outcome |
| 4 | Target sample size | OPEN | Synthetic n=300 |
| 5 | Input formats in release 1 | DECIDED | VCF interpreted; FASTQ/FASTA validation + QC only |
| 6 | Reference genome build | OPEN | GRCh38 assumed in demo; build is stored and mismatches are rejected |
| 7 | Star-allele / phenotype software | DECIDED (partial) | Rule-based from versioned CPIC/PharmVar tables; PharmCAT evaluation deferred |
| 8 | Primary endpoint & covariates | OPEN | Binary response (improved vs not) and adverse effect; covariates: age, dose, adherence |
| 9 | Real human data ever uploaded? | PARTIAL | Staff and collector uploads: no, requires ethics approval. Exception, decision 19: two open public sources. |
| 10 | Ethics / consent / data-sharing | OPEN | Consent versioning implemented; protocol text is a placeholder |
| 11 | Elixir | DECIDED | Not used |
| 12 | CPIC/PharmVar tables | PARTIAL | CYP2C19 and CYP2D6 tables supplied by owner (2026-12-27) and imported with checksums into `kb_*` (see `database/reference/cpic/`). Licence/terms still to be verified by owner. |
| 13 | Object storage | DECIDED | MinIO image could not be pulled (Docker Hub/quay 401). Using a private local-disk driver behind a storage interface; S3 driver can be added later. |
| 14 | Alleles with no function entry in the supplied tables (CYP2C19: 13 of 49; CYP2D6: 25 of 184) | OPEN | Treated as unresolved (no phenotype inferred) |
| 15 | CYP2D6 from VCF | DECIDED | Phenotype table lookup needs a full diplotype incl. copy number. A plain VCF has no copy-number evidence, so VCF-derived CYP2D6 stays UNRESOLVED. Only a CNV-aware assay result (or the synthetic generator) can supply a CYP2D6 diplotype. |
| 16 | Unphased genotypes and sites without a VCF record | DECIDED (provisional) | No parsimony or "most likely" picking. Ambiguous unphased data stays UNRESOLVED (or LIMITED if every candidate has the same phenotype). A missing site is unknown unless the operator states the file lists every assessed site. Owner may prefer a different rule (e.g. require phased data). |
| 17 | Replacing seeded `SYNTHETIC_ASSIGNED` interpretations with worker-called ones | OPEN | Seeded rows stay (clearly labelled) so the stats engine has a cohort; the matcher is checked against them by test. Say if you want the cohort regenerated as VCFs and run through the worker. |
| 18 | Statistics defaults (endpoint coding, reference group, minCell 5, one record per participant, no power calculation) | DECIDED (provisional) | Working defaults documented in `docs/statistics-methods.md`; the owner and a statistician should confirm them before any real analysis. |
| 19 | Real data from open public repositories | DECIDED (owner, 2026-12-28) | 1000 Genomes (South Asian, 489 people) is allowed as non-synthetic participants, kept separate (`1KG-SAS`), with source, licence note and access date in `data_sources` and an open-release consent record. All other real data stays blocked until ethics approval. See `docs/public-datasets.md`. |
| 20 | Terms of use of 1000 Genomes and gnomAD; PharmLines scope | OPEN | Owner to confirm both terms (gnomAD listings disagree). PharmLines found to be co-prescription data, not genotypes; not imported. |
| 21 | Statistical phasing and assumed-reference sites for population panels | DECIDED (provisional) | Allowed only by explicit job options, always capped at LIMITED and stated in the result. Defaults stay strict. |
