-- Data-integrity rules that Prisma cannot express
ALTER TABLE treatment_records ADD CONSTRAINT chk_dose_unit CHECK (dose_value IS NULL OR dose_unit IS NOT NULL);
ALTER TABLE treatment_records ADD CONSTRAINT chk_dates CHECK (end_date IS NULL OR start_date IS NULL OR end_date >= start_date);
ALTER TABLE treatment_records ADD CONSTRAINT chk_adherence CHECK (adherence_measure IS NULL OR (adherence_measure >= 0 AND adherence_measure <= 1));
ALTER TABLE therapeutic_responses ADD CONSTRAINT chk_response_cat CHECK (response_category IN ('IMPROVED','UNCHANGED','WORSENED','UNKNOWN'));
ALTER TABLE submissions ADD CONSTRAINT chk_sub_status CHECK (status IN ('PENDING','VALIDATION_FAILED','APPROVED','REJECTED','DUPLICATE_REVIEW'));
ALTER TABLE genetic_interpretations ADD CONSTRAINT chk_confidence CHECK (confidence_status IN ('HIGH','LIMITED','UNRESOLVED'));
ALTER TABLE genetic_variants ADD CONSTRAINT chk_call_status CHECK (call_status IN ('CALLED','NO_CALL','UNCERTAIN'));
ALTER TABLE consent_records ADD CONSTRAINT chk_consent_target CHECK (participant_id IS NOT NULL OR submission_id IS NOT NULL);
ALTER TABLE consent_records ADD CONSTRAINT chk_consent_status CHECK (consent_status IN ('GIVEN','WITHDRAWN','NOT_OBTAINED'));
ALTER TABLE analysis_jobs ADD CONSTRAINT chk_job_status CHECK (status IN ('QUEUED','RUNNING','SUCCEEDED','FAILED'));
-- An UNRESOLVED interpretation must not carry a phenotype
ALTER TABLE genetic_interpretations ADD CONSTRAINT chk_unresolved_no_phenotype CHECK (confidence_status <> 'UNRESOLVED' OR phenotype IS NULL);
