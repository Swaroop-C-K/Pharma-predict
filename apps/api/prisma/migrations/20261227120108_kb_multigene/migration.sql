-- Reference tables (kb_*) and the synthetic dev cohort are regenerable from database/reference + seed.ts.
-- Clear them so the new NOT NULL gene_id columns can be added; re-run the seed afterwards.
TRUNCATE kb_allele_frequencies, kb_function_pairs, kb_diplotype_phenotypes, kb_alleles, kb_variant_sites, kb_sources CASCADE;
TRUNCATE genetic_interpretations, genetic_variants, sequence_files, genetic_tests, therapeutic_responses, treatment_records,
         participant_diagnoses, consent_records, participants, data_sources CASCADE;
/*
  Warnings:

  - Added the required column `gene_id` to the `kb_allele_frequencies` table without a default value. This is not possible if the table is not empty.
  - Added the required column `gene_id` to the `kb_function_pairs` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "kb_allele_frequencies" ADD COLUMN     "gene_id" UUID NOT NULL;

-- AlterTable
ALTER TABLE "kb_alleles" ADD COLUMN     "activity_value" TEXT;

-- AlterTable
ALTER TABLE "kb_function_pairs" ADD COLUMN     "activity_score" TEXT,
ADD COLUMN     "activity_value1" TEXT,
ADD COLUMN     "activity_value2" TEXT,
ADD COLUMN     "gene_id" UUID NOT NULL;
