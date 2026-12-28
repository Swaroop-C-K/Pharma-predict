-- CreateTable
CREATE TABLE "roles" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "display_name" TEXT NOT NULL,
    "role_id" UUID NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "data_sources" (
    "id" UUID NOT NULL,
    "source_name" TEXT NOT NULL,
    "source_url" TEXT,
    "accession_or_study_id" TEXT,
    "source_version_or_release" TEXT,
    "access_date" DATE,
    "licence_or_access_conditions" TEXT,
    "cohort_description" TEXT,
    "processing_notes" TEXT,
    "is_synthetic" BOOLEAN NOT NULL DEFAULT false,
    "imported_by" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "data_sources_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "participants" (
    "id" UUID NOT NULL,
    "study_code" TEXT NOT NULL,
    "participant_code" TEXT NOT NULL,
    "age_at_collection" SMALLINT,
    "sex_recorded" TEXT,
    "region" TEXT,
    "diet_category" TEXT,
    "is_synthetic" BOOLEAN NOT NULL DEFAULT false,
    "data_source_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "participants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "diseases" (
    "id" UUID NOT NULL,
    "disease_code" TEXT,
    "disease_name" TEXT NOT NULL,
    "terminology_system" TEXT,

    CONSTRAINT "diseases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "participant_diagnoses" (
    "id" UUID NOT NULL,
    "participant_id" UUID NOT NULL,
    "disease_id" UUID NOT NULL,
    "diagnosis_date" DATE,
    "baseline_severity" DECIMAL(10,3),
    "severity_scale" TEXT,
    "source_id" UUID NOT NULL,

    CONSTRAINT "participant_diagnoses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "medications" (
    "id" UUID NOT NULL,
    "drug_name" TEXT NOT NULL,
    "drug_class" TEXT,
    "active_ingredient" TEXT,
    "drug_code" TEXT,
    "terminology_source" TEXT,

    CONSTRAINT "medications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "treatment_records" (
    "id" UUID NOT NULL,
    "participant_id" UUID NOT NULL,
    "medication_id" UUID NOT NULL,
    "dose_value" DECIMAL(12,4),
    "dose_unit" TEXT,
    "route" TEXT,
    "frequency" TEXT,
    "start_date" DATE,
    "end_date" DATE,
    "adherence_measure" DECIMAL(6,3),
    "adherence_method" TEXT,
    "indication_diagnosis_id" UUID,
    "concomitant_medications_recorded" BOOLEAN,
    "cyp_inhibitor_inducer_present" BOOLEAN,
    "source_id" UUID NOT NULL,

    CONSTRAINT "treatment_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "therapeutic_responses" (
    "id" UUID NOT NULL,
    "treatment_id" UUID NOT NULL,
    "assessment_date" DATE,
    "baseline_measure" DECIMAL(10,3),
    "followup_measure" DECIMAL(10,3),
    "scale_name" TEXT,
    "response_category" TEXT NOT NULL DEFAULT 'UNKNOWN',
    "adverse_effects" JSONB,
    "severity" TEXT,
    "assessor_type" TEXT,
    "source_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "therapeutic_responses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "genes" (
    "id" UUID NOT NULL,
    "symbol" TEXT NOT NULL,
    "hgnc_id" TEXT,
    "ncbi_gene_id" TEXT,
    "ensembl_id" TEXT,
    "clinpgx_id" TEXT,

    CONSTRAINT "genes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "genetic_tests" (
    "id" UUID NOT NULL,
    "participant_id" UUID NOT NULL,
    "test_type" TEXT NOT NULL,
    "platform" TEXT,
    "sample_type" TEXT,
    "collection_date" DATE,
    "reference_genome" TEXT,
    "assay_version" TEXT,
    "laboratory_or_dataset" TEXT,
    "quality_status" TEXT NOT NULL DEFAULT 'PENDING',
    "source_id" UUID NOT NULL,

    CONSTRAINT "genetic_tests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "genetic_variants" (
    "id" UUID NOT NULL,
    "genetic_test_id" UUID NOT NULL,
    "gene_id" UUID NOT NULL,
    "chromosome" TEXT NOT NULL,
    "position" BIGINT NOT NULL,
    "reference_allele" TEXT NOT NULL,
    "alternate_allele" TEXT NOT NULL,
    "genome_build" TEXT NOT NULL,
    "rsid" TEXT,
    "genotype" TEXT,
    "variant_call_quality" DECIMAL(10,3),
    "call_status" TEXT NOT NULL,

    CONSTRAINT "genetic_variants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "genetic_interpretations" (
    "id" UUID NOT NULL,
    "genetic_test_id" UUID NOT NULL,
    "gene_id" UUID NOT NULL,
    "star_allele_1" TEXT,
    "star_allele_2" TEXT,
    "diplotype" TEXT,
    "phenotype" TEXT,
    "function_score" DECIMAL(6,3),
    "interpretation_method" TEXT NOT NULL,
    "knowledge_base_version" TEXT NOT NULL,
    "confidence_status" TEXT NOT NULL,
    "limitations" TEXT,
    "supporting_variants" JSONB,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "genetic_interpretations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sequence_files" (
    "id" UUID NOT NULL,
    "genetic_test_id" UUID NOT NULL,
    "file_format" TEXT NOT NULL,
    "storage_object_key" TEXT NOT NULL,
    "original_filename" TEXT NOT NULL,
    "file_size_bytes" BIGINT NOT NULL,
    "sha256_checksum" TEXT NOT NULL,
    "upload_status" TEXT NOT NULL DEFAULT 'PENDING',
    "malware_scan_status" TEXT NOT NULL DEFAULT 'PENDING',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sequence_files_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "submissions" (
    "id" UUID NOT NULL,
    "submission_reference" TEXT NOT NULL,
    "collector_code" TEXT,
    "submitted_payload" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "validation_summary" JSONB,
    "reviewed_by" UUID,
    "reviewed_at" TIMESTAMPTZ,
    "rejection_reason" TEXT,
    "retain_until" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "submissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "consent_records" (
    "id" UUID NOT NULL,
    "participant_id" UUID,
    "submission_id" UUID,
    "consent_version" TEXT NOT NULL,
    "consent_text_hash" TEXT NOT NULL,
    "consent_status" TEXT NOT NULL,
    "consent_timestamp" TIMESTAMPTZ NOT NULL,
    "consent_method" TEXT,
    "person_obtaining_consent" TEXT,
    "withdrawal_timestamp" TIMESTAMPTZ,
    "permitted_purposes" JSONB,
    "proof_reference" TEXT,

    CONSTRAINT "consent_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "actor_id" UUID,
    "action" TEXT NOT NULL,
    "resource_type" TEXT,
    "resource_id" TEXT,
    "outcome" TEXT NOT NULL,
    "correlation_id" TEXT,
    "metadata" JSONB,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "analysis_jobs" (
    "id" UUID NOT NULL,
    "job_type" TEXT NOT NULL,
    "input_refs" JSONB NOT NULL,
    "pipeline_name" TEXT NOT NULL,
    "pipeline_version" TEXT NOT NULL,
    "reference_data_versions" JSONB,
    "status" TEXT NOT NULL DEFAULT 'QUEUED',
    "requested_by" UUID,
    "queued_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "started_at" TIMESTAMPTZ,
    "finished_at" TIMESTAMPTZ,
    "error_code" TEXT,
    "error_summary" TEXT,

    CONSTRAINT "analysis_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "analysis_results" (
    "id" UUID NOT NULL,
    "job_id" UUID NOT NULL,
    "result_type" TEXT NOT NULL,
    "result" JSONB NOT NULL,
    "output_object_key" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "analysis_results_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kb_sources" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "url" TEXT,
    "version" TEXT NOT NULL,
    "date_accessed" DATE NOT NULL,
    "licence_note" TEXT,
    "file_checksums" JSONB,
    "review_status" TEXT NOT NULL DEFAULT 'UNREVIEWED',
    "imported_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "kb_sources_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kb_alleles" (
    "id" UUID NOT NULL,
    "gene_id" UUID NOT NULL,
    "source_id" UUID NOT NULL,
    "allele" TEXT NOT NULL,
    "clinical_function" TEXT,
    "evidence_strength" TEXT,
    "definition" JSONB NOT NULL,
    "is_structural" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "kb_alleles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kb_variant_sites" (
    "id" UUID NOT NULL,
    "gene_id" UUID NOT NULL,
    "source_id" UUID NOT NULL,
    "col" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "protein_effect" TEXT,
    "grch38_position" TEXT,
    "rsid" TEXT,

    CONSTRAINT "kb_variant_sites_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kb_diplotype_phenotypes" (
    "id" UUID NOT NULL,
    "gene_id" UUID NOT NULL,
    "source_id" UUID NOT NULL,
    "diplotype" TEXT NOT NULL,
    "activity_score" TEXT,
    "phenotype" TEXT NOT NULL,
    "ehr_priority" TEXT,

    CONSTRAINT "kb_diplotype_phenotypes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kb_function_pairs" (
    "id" UUID NOT NULL,
    "source_id" UUID NOT NULL,
    "allele1_function" TEXT NOT NULL,
    "allele2_function" TEXT NOT NULL,
    "phenotype" TEXT NOT NULL,
    "description" TEXT,

    CONSTRAINT "kb_function_pairs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kb_allele_frequencies" (
    "id" UUID NOT NULL,
    "source_id" UUID NOT NULL,
    "allele" TEXT NOT NULL,
    "frequencies" JSONB NOT NULL,

    CONSTRAINT "kb_allele_frequencies_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "roles_name_key" ON "roles"("name");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "participants_data_source_id_idx" ON "participants"("data_source_id");

-- CreateIndex
CREATE UNIQUE INDEX "participants_study_code_participant_code_key" ON "participants"("study_code", "participant_code");

-- CreateIndex
CREATE UNIQUE INDEX "diseases_disease_name_key" ON "diseases"("disease_name");

-- CreateIndex
CREATE INDEX "participant_diagnoses_participant_id_idx" ON "participant_diagnoses"("participant_id");

-- CreateIndex
CREATE UNIQUE INDEX "medications_drug_name_key" ON "medications"("drug_name");

-- CreateIndex
CREATE INDEX "treatment_records_participant_id_idx" ON "treatment_records"("participant_id");

-- CreateIndex
CREATE INDEX "treatment_records_medication_id_idx" ON "treatment_records"("medication_id");

-- CreateIndex
CREATE INDEX "therapeutic_responses_treatment_id_idx" ON "therapeutic_responses"("treatment_id");

-- CreateIndex
CREATE UNIQUE INDEX "genes_symbol_key" ON "genes"("symbol");

-- CreateIndex
CREATE INDEX "genetic_tests_participant_id_idx" ON "genetic_tests"("participant_id");

-- CreateIndex
CREATE INDEX "genetic_variants_genetic_test_id_idx" ON "genetic_variants"("genetic_test_id");

-- CreateIndex
CREATE INDEX "genetic_interpretations_genetic_test_id_idx" ON "genetic_interpretations"("genetic_test_id");

-- CreateIndex
CREATE INDEX "sequence_files_genetic_test_id_idx" ON "sequence_files"("genetic_test_id");

-- CreateIndex
CREATE UNIQUE INDEX "submissions_submission_reference_key" ON "submissions"("submission_reference");

-- CreateIndex
CREATE INDEX "submissions_status_idx" ON "submissions"("status");

-- CreateIndex
CREATE INDEX "audit_logs_created_at_idx" ON "audit_logs"("created_at");

-- CreateIndex
CREATE INDEX "audit_logs_actor_id_idx" ON "audit_logs"("actor_id");

-- CreateIndex
CREATE INDEX "analysis_jobs_status_idx" ON "analysis_jobs"("status");

-- CreateIndex
CREATE INDEX "analysis_results_job_id_idx" ON "analysis_results"("job_id");

-- CreateIndex
CREATE UNIQUE INDEX "kb_sources_name_version_key" ON "kb_sources"("name", "version");

-- CreateIndex
CREATE UNIQUE INDEX "kb_alleles_gene_id_source_id_allele_key" ON "kb_alleles"("gene_id", "source_id", "allele");

-- CreateIndex
CREATE UNIQUE INDEX "kb_variant_sites_gene_id_source_id_col_key" ON "kb_variant_sites"("gene_id", "source_id", "col");

-- CreateIndex
CREATE UNIQUE INDEX "kb_diplotype_phenotypes_gene_id_source_id_diplotype_key" ON "kb_diplotype_phenotypes"("gene_id", "source_id", "diplotype");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "data_sources" ADD CONSTRAINT "data_sources_imported_by_fkey" FOREIGN KEY ("imported_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "participants" ADD CONSTRAINT "participants_data_source_id_fkey" FOREIGN KEY ("data_source_id") REFERENCES "data_sources"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "participant_diagnoses" ADD CONSTRAINT "participant_diagnoses_participant_id_fkey" FOREIGN KEY ("participant_id") REFERENCES "participants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "participant_diagnoses" ADD CONSTRAINT "participant_diagnoses_disease_id_fkey" FOREIGN KEY ("disease_id") REFERENCES "diseases"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "participant_diagnoses" ADD CONSTRAINT "participant_diagnoses_source_id_fkey" FOREIGN KEY ("source_id") REFERENCES "data_sources"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "treatment_records" ADD CONSTRAINT "treatment_records_participant_id_fkey" FOREIGN KEY ("participant_id") REFERENCES "participants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "treatment_records" ADD CONSTRAINT "treatment_records_medication_id_fkey" FOREIGN KEY ("medication_id") REFERENCES "medications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "treatment_records" ADD CONSTRAINT "treatment_records_indication_diagnosis_id_fkey" FOREIGN KEY ("indication_diagnosis_id") REFERENCES "participant_diagnoses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "treatment_records" ADD CONSTRAINT "treatment_records_source_id_fkey" FOREIGN KEY ("source_id") REFERENCES "data_sources"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "therapeutic_responses" ADD CONSTRAINT "therapeutic_responses_treatment_id_fkey" FOREIGN KEY ("treatment_id") REFERENCES "treatment_records"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "therapeutic_responses" ADD CONSTRAINT "therapeutic_responses_source_id_fkey" FOREIGN KEY ("source_id") REFERENCES "data_sources"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "genetic_tests" ADD CONSTRAINT "genetic_tests_participant_id_fkey" FOREIGN KEY ("participant_id") REFERENCES "participants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "genetic_tests" ADD CONSTRAINT "genetic_tests_source_id_fkey" FOREIGN KEY ("source_id") REFERENCES "data_sources"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "genetic_variants" ADD CONSTRAINT "genetic_variants_genetic_test_id_fkey" FOREIGN KEY ("genetic_test_id") REFERENCES "genetic_tests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "genetic_variants" ADD CONSTRAINT "genetic_variants_gene_id_fkey" FOREIGN KEY ("gene_id") REFERENCES "genes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "genetic_interpretations" ADD CONSTRAINT "genetic_interpretations_genetic_test_id_fkey" FOREIGN KEY ("genetic_test_id") REFERENCES "genetic_tests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "genetic_interpretations" ADD CONSTRAINT "genetic_interpretations_gene_id_fkey" FOREIGN KEY ("gene_id") REFERENCES "genes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sequence_files" ADD CONSTRAINT "sequence_files_genetic_test_id_fkey" FOREIGN KEY ("genetic_test_id") REFERENCES "genetic_tests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_reviewed_by_fkey" FOREIGN KEY ("reviewed_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consent_records" ADD CONSTRAINT "consent_records_participant_id_fkey" FOREIGN KEY ("participant_id") REFERENCES "participants"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consent_records" ADD CONSTRAINT "consent_records_submission_id_fkey" FOREIGN KEY ("submission_id") REFERENCES "submissions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "analysis_jobs" ADD CONSTRAINT "analysis_jobs_requested_by_fkey" FOREIGN KEY ("requested_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "analysis_results" ADD CONSTRAINT "analysis_results_job_id_fkey" FOREIGN KEY ("job_id") REFERENCES "analysis_jobs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kb_alleles" ADD CONSTRAINT "kb_alleles_gene_id_fkey" FOREIGN KEY ("gene_id") REFERENCES "genes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kb_alleles" ADD CONSTRAINT "kb_alleles_source_id_fkey" FOREIGN KEY ("source_id") REFERENCES "kb_sources"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kb_diplotype_phenotypes" ADD CONSTRAINT "kb_diplotype_phenotypes_gene_id_fkey" FOREIGN KEY ("gene_id") REFERENCES "genes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kb_diplotype_phenotypes" ADD CONSTRAINT "kb_diplotype_phenotypes_source_id_fkey" FOREIGN KEY ("source_id") REFERENCES "kb_sources"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kb_function_pairs" ADD CONSTRAINT "kb_function_pairs_source_id_fkey" FOREIGN KEY ("source_id") REFERENCES "kb_sources"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kb_allele_frequencies" ADD CONSTRAINT "kb_allele_frequencies_source_id_fkey" FOREIGN KEY ("source_id") REFERENCES "kb_sources"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
