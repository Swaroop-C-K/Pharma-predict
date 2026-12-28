-- Aggregate allele counts from public reference datasets (gnomAD). Population-level facts, not participant data.
CREATE TABLE "reference_variant_frequencies" (
    "id" UUID NOT NULL,
    "gene_id" UUID NOT NULL,
    "source_id" UUID NOT NULL,
    "cpic_site_name" TEXT NOT NULL,
    "chromosome" TEXT NOT NULL,
    "position" BIGINT NOT NULL,
    "ref_allele" TEXT NOT NULL,
    "alt_allele" TEXT NOT NULL,
    "rsid" TEXT,
    "population" TEXT NOT NULL,
    "allele_count" INTEGER NOT NULL,
    "allele_number" INTEGER NOT NULL,
    CONSTRAINT "reference_variant_frequencies_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "reference_variant_frequencies_source_id_chromosome_position_ref_allele_alt_allele_population_key"
  ON "reference_variant_frequencies"("source_id", "chromosome", "position", "ref_allele", "alt_allele", "population");
CREATE INDEX "reference_variant_frequencies_gene_id_idx" ON "reference_variant_frequencies"("gene_id");
ALTER TABLE "reference_variant_frequencies" ADD CONSTRAINT "reference_variant_frequencies_source_id_fkey" FOREIGN KEY ("source_id") REFERENCES "kb_sources"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "reference_variant_frequencies" ADD CONSTRAINT "chk_rvf_counts" CHECK (allele_count >= 0 AND allele_number > 0 AND allele_count <= allele_number);
