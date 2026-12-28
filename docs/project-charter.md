# Project Charter

## Objective
Build a research platform to collect, curate, analyze and visualize pharmacogenomic and treatment-response data for **CYP2C19** and **CYP2D6**.

## Research question
Among appropriately matched participants, are CYP2C19/CYP2D6 variants, star alleles, diplotypes or inferred metabolizer phenotypes **associated** with differences in treatment response or adverse effects for selected medications? Results are associations, not causation.

## Out of scope
Clinical diagnosis, prescribing, dose recommendations, patient-specific advice. Real human data until ethics approval exists.

## Confirmed decisions (2026-12-27)
| Item | Decision |
|---|---|
| Backend | Node.js + TypeScript (Express, Prisma) + separate Python worker |
| Frontend | React + TypeScript + Vite + Tailwind |
| Database | PostgreSQL |
| Object storage | MinIO (S3-compatible) locally |
| Pipeline depth | VCF-first, rule-based CYP2C19 calling; CYP2D6 "unresolved" without copy-number evidence; FASTQ/FASTA validation + QC only |
| Data | Synthetic participant data + public reference tables (CPIC/PharmVar) in the knowledge base |
| Runtime | Docker Compose locally; Vercel/Render configs written, not deployed |

## Scientific principles
1. Distinguish raw sequence, called variants, star alleles, diplotypes, phenotypes and observed outcomes.
2. Never infer a star allele from incomplete variant evidence; record "unresolved".
3. Never join genetic and clinical records from different people/cohorts.
4. Every result reports n, missingness, method, CI, limitations and provenance.
5. Synthetic data is always flagged `is_synthetic` and labelled in the UI.

## Success criteria
See spec section 19; demo scenario per spec section 17, using synthetic data only.
