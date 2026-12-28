# Pharmacogenomics-Based Patient Response Analysis Platform

## AI Agent Execution Specification

**Project type:** Undergraduate Biotechnology / Bioinformatics research
platform\
**Primary objective:** Build a working web application for collecting,
curating, analyzing and visualizing pharmacogenomic and
treatment-response data.\
**Initial genes:** `CYP2C19` and `CYP2D6`\
**Research scope:** Academic research and statistical association
analysis. This is not a clinical diagnostic, prescribing or treatment
recommendation system.

------------------------------------------------------------------------

# 1. Instructions to the AI development agent

You are the technical implementation agent for this project. Build the
application in small, verifiable phases. Do not attempt to generate the
entire system in one step.

## Non-negotiable rules

1.  **Scientific validity comes before feature count.** Never invent
    patient data, genotype calls, drug responses, allele definitions,
    clinical recommendations or statistical findings.
2.  Do not claim that a DNA sequence alone establishes gene expression,
    enzyme activity or clinical response.
3.  Distinguish raw sequence data, called variants, star alleles,
    diplotypes, metabolizer phenotypes and observed treatment outcomes.
4.  Never merge genetic and clinical records from different people or
    unrelated cohorts as if they were paired observations.
5.  Public datasets must retain their source, accession/study
    identifier, licence/access conditions, release/version, processing
    method and provenance.
6.  Use synthetic data for development and demos unless the project
    supervisor and institution have approved a real-data workflow.
7.  Do not expose identifiable patient data, uploaded sequences,
    credentials, API keys or secrets in frontend code, logs, GitHub,
    analytics or error messages.
8.  Do not implement automated diagnosis, medication selection, dose
    recommendations or patient-specific clinical advice.
9.  Every analytical result must show the sample size, missing-data
    count, method, limitations and data provenance.
10. If an input, scientific rule, external API, dataset or tool is
    uncertain, stop and document the uncertainty. Do not silently guess.
11. Do not add extra genes, diseases or medications without recording
    the change in the project scope and obtaining project-owner
    approval.
12. Keep all work in Git branches and make small, reviewable commits. Do
    not overwrite existing work without checking it first.

## Working method

For each phase: - Inspect the repository and existing files first. -
Explain the proposed change briefly. - Implement only the agreed
phase. - Add or update tests. - Run tests, linting and type checks. -
Update documentation and `.env.example`. - Report files changed,
commands run, test results, assumptions and unresolved issues. - Wait
for approval before moving to a major new phase.

------------------------------------------------------------------------

# 2. Project overview

The platform will collect structured research records from authorized
research-team members, maintain a review queue, curate approved records,
associate genetic information with medication exposure and therapeutic
outcomes when valid participant-level linkage exists, and provide
research analytics.

## Core research question

Among appropriately matched research participants, are CYP2C19 or CYP2D6
genetic variants, star alleles, diplotypes or inferred metabolizer
phenotypes associated with differences in response or adverse effects
for selected medications?

The answer must be treated as an association, not proof of causation.

## Main application modules

1.  Public/research submission portal.
2.  Admin review and curation dashboard.
3.  Super-admin system administration.
4.  Patient/participant and treatment-record database.
5.  Genetic-file management and bioinformatics pipeline.
6.  Pharmacogenomic knowledge-base integration.
7.  Statistical analysis engine.
8.  Research analytics dashboard.
9.  Audit, consent, privacy and security management.
10. Deployment, monitoring, backup and documentation.

## Important terminology

Use **participant** in the research data model and user interface unless
the study protocol specifically requires the term patient. A data
submitter may be a research-team member or authorized data collector and
is not necessarily the participant.

------------------------------------------------------------------------

# 3. Scope and assumptions

## Confirmed project decisions

  -----------------------------------------------------------------------
  Item                                Decision
  ----------------------------------- -----------------------------------
  Project domain                      Pharmacogenomics and bioinformatics

  Initial genes                       CYP2C19 and CYP2D6

  Purpose                             Academic research and statistical
                                      correlation

  Data entry                          Research team or authorized data
                                      collectors

  Initial data source                 Public datasets

  Future sources                      Public datasets, genetic reports
                                      and sequencing files, subject to
                                      permissions and validation

  Database                            PostgreSQL

  Version control                     Git and GitHub

  Containerization                    Docker where useful

  Frontend direction                  React

  Hosting direction                   Vercel for frontend; Render or
                                      equivalent for backend/services
  -----------------------------------------------------------------------

## Not yet finalized --- do not assume

-   Initial disease(s).
-   Exact medication(s) and medication classes.
-   Inclusion/exclusion criteria.
-   Target sample size.
-   Whether the study uses FASTQ, FASTA, VCF, laboratory reports or a
    combination in the first release.
-   Reference genome build and transcript conventions.
-   Specific variant-calling and star-allele software.
-   Final statistical endpoints and covariates.
-   Whether real human data will ever be uploaded.
-   Institutional ethics approval, consent protocol and data-sharing
    permissions.
-   Whether Elixir is required. The recommended initial backend is one
    language/framework, not two.

The agent must maintain a `docs/decisions/OPEN_DECISIONS.md` file and
ask the project owner before finalizing these items.

------------------------------------------------------------------------

# 4. Recommended technical architecture

Avoid unnecessary technology duplication. Start with a modular monolith
plus a separately executable bioinformatics worker. Split services only
when there is a demonstrated need.

## Recommended stack

  -----------------------------------------------------------------------
  Layer                   Recommendation          Responsibility
  ----------------------- ----------------------- -----------------------
  Frontend                React + TypeScript +    Forms, dashboards,
                          Vite                    charts

  UI styling              Tailwind CSS or another Responsive interface
                          consistent UI system    

  Backend                 Node.js + TypeScript +  API, validation, roles,
                          NestJS or Express       workflow

  Database                PostgreSQL              Structured research
                                                  records

  ORM/migrations          Prisma or Drizzle       Schema and migrations

  Bioinformatics          Python                  Sequence QC, variant
                                                  processing, annotation
                                                  integration

  Python libraries        Biopython, pandas,      File parsing and
                          SciPy, statsmodels      statistical work as
                                                  appropriate

  Background jobs         Redis-backed queue or   Long-running analysis
                          PostgreSQL job table    jobs
                          initially               

  File storage            Private object storage  FASTQ/FASTA/VCF and
                                                  reports

  Authentication          Backend-managed         Admin access
                          sessions or secure      
                          tokens                  

  Password hashing        Argon2id preferred;     Password storage
                          bcrypt acceptable if    
                          configured securely     

  CAPTCHA                 Turnstile/reCAPTCHA or  Abuse reduction
                          equivalent, verified    
                          server-side             

  Deployment              Vercel + Render or      Frontend and backend
                          equivalent              

  Containers              Docker / Docker Compose Reproducible local
                                                  services

  Version control         Git + GitHub            Collaboration and
                                                  history

  Testing                 Vitest/Jest, Supertest, Automated quality
                          Pytest                  checks
  -----------------------------------------------------------------------

### Important architecture notes

-   React and Vue are alternatives. Use React only in the first release.
-   Elixir and Node.js are alternative backend choices for this
    project's initial scale. Use Node.js/TypeScript unless the owner
    explicitly chooses Elixir for a justified requirement.
-   bcrypt is a password-hashing library, not middleware.
-   API keys must never be displayed in plaintext in a dashboard. The
    super admin may manage integration configuration, but secrets must
    be stored server-side in environment variables or a secrets manager.
-   Do not store large sequencing files as PostgreSQL binary blobs.
    Store them in private object storage and keep metadata, checksums
    and access-controlled object keys in PostgreSQL.
-   Do not run sequence processing inside a normal HTTP request. Submit
    a background job and return a job identifier.
-   Keep the bioinformatics worker isolated from the public web process.

## Logical architecture

``` text
Research data collector
        |
        v
React + TypeScript frontend
        |
        v
Backend API (Node.js + TypeScript)
        |
        +------ Authentication / RBAC
        |
        +------ CAPTCHA / rate limiting
        |
        +------ Submission validation
        |
        +------ Admin approval workflow
        |
        +------ Audit and consent services
        |
        +------ PostgreSQL
        |          |
        |          +-- Staging submissions
        |          +-- Approved research records
        |          +-- Treatments and outcomes
        |          +-- Genetic interpretations
        |          +-- Knowledge-base references
        |
        +------ Private object storage
        |          |
        |          +-- FASTQ / FASTA / VCF / reports
        |
        +------ Background job queue
                   |
                   v
          Python bioinformatics worker
                   |
                   +-- File validation
                   +-- QC / processing
                   +-- Variant interpretation workflow
                   +-- Result provenance
                   |
                   v
          Analysis results in PostgreSQL
                   |
                   v
          Statistical analysis and dashboards
```

------------------------------------------------------------------------

# 5. Repository and folder structure

Use a monorepo initially so that the frontend, backend, worker,
infrastructure and documentation remain versioned together.

``` text
pharmacogenomics-platform/
|
|-- apps/
|   |-- web/                         # React frontend
|   |   |-- public/
|   |   |-- src/
|   |   |   |-- app/
|   |   |   |-- components/
|   |   |   |-- features/
|   |   |   |   |-- submission/
|   |   |   |   |-- admin/
|   |   |   |   |-- super-admin/
|   |   |   |   |-- participants/
|   |   |   |   |-- treatments/
|   |   |   |   |-- genetics/
|   |   |   |   |-- analytics/
|   |   |   |   |-- authentication/
|   |   |   |-- hooks/
|   |   |   |-- lib/
|   |   |   |-- routes/
|   |   |   |-- types/
|   |   |   |-- styles/
|   |   |-- tests/
|   |   |-- package.json
|   |
|   |-- api/                         # Node.js backend
|   |   |-- src/
|   |   |   |-- modules/
|   |   |   |   |-- auth/
|   |   |   |   |-- users/
|   |   |   |   |-- roles/
|   |   |   |   |-- submissions/
|   |   |   |   |-- participants/
|   |   |   |   |-- diseases/
|   |   |   |   |-- medications/
|   |   |   |   |-- treatments/
|   |   |   |   |-- responses/
|   |   |   |   |-- genetics/
|   |   |   |   |-- files/
|   |   |   |   |-- analysis/
|   |   |   |   |-- knowledge-base/
|   |   |   |   |-- consent/
|   |   |   |   |-- audit/
|   |   |   |   |-- system/
|   |   |   |-- common/
|   |   |   |-- config/
|   |   |   |-- database/
|   |   |   |-- middleware/
|   |   |   |-- jobs/
|   |   |   |-- main.ts
|   |   |-- tests/
|   |   |-- package.json
|   |
|   |-- bioinformatics-worker/       # Python processing service
|       |-- src/
|       |   |-- ingestion/
|       |   |-- validation/
|       |   |-- qc/
|       |   |-- reference_data/
|       |   |-- variant_processing/
|       |   |-- star_alleles/
|       |   |-- phenotype/
|       |   |-- annotation/
|       |   |-- provenance/
|       |   |-- reporting/
|       |-- tests/
|       |-- requirements.txt
|       |-- Dockerfile
|
|-- packages/
|   |-- shared-types/
|   |-- api-client/
|   |-- validation-schemas/
|
|-- database/
|   |-- migrations/
|   |-- seeds/
|   |-- diagrams/
|   |-- schema/
|
|-- infrastructure/
|   |-- docker/
|   |-- deployment/
|   |-- monitoring/
|   |-- backup/
|
|-- docs/
|   |-- project-charter.md
|   |-- architecture.md
|   |-- database-er-diagram.md
|   |-- api-specification.md
|   |-- bioinformatics-pipeline.md
|   |-- statistical-analysis-plan.md
|   |-- data-dictionary.md
|   |-- security-and-privacy.md
|   |-- ethics-and-consent.md
|   |-- testing-plan.md
|   |-- deployment-guide.md
|   |-- decisions/
|       |-- OPEN_DECISIONS.md
|
|-- .github/
|   |-- workflows/
|
|-- .env.example
|-- .gitignore
|-- docker-compose.yml
|-- README.md
|-- LICENSE
```

Do not commit `.env`, patient records, raw sequence files, private
reports, database dumps, credentials or production secrets. Use
synthetic fixtures in the repository.

------------------------------------------------------------------------

# 6. Database design

Use a normalized relational schema. Avoid a single giant participant
table.

## Core entities

### 6.1 `users`

For authenticated staff accounts.

  Field           Type                Notes
  --------------- ------------------- --------------------------------
  id              UUID                Primary key
  email           CITEXT or VARCHAR   Unique
  password_hash   TEXT                Never store plaintext password
  display_name    TEXT                Staff display name
  role_id         UUID                Foreign key
  is_active       BOOLEAN             Account status
  created_at      TIMESTAMPTZ         Audit timestamp
  updated_at      TIMESTAMPTZ         Audit timestamp

### 6.2 `roles`

Initial roles: - `SUPER_ADMIN` - `ADMIN` - Optional `RESEARCHER` if
different permissions are needed.

Public submitters do not need an account in the first release.

### 6.3 `participants`

Use a generated pseudonymous participant ID. Avoid using name as the
primary identifier.

  -----------------------------------------------------------------------
  Field                   Type                    Notes
  ----------------------- ----------------------- -----------------------
  id                      UUID                    Primary key

  study_code              TEXT                    Study/cohort reference

  participant_code        TEXT                    Pseudonymous unique
                                                  code

  age_at_collection       SMALLINT                Prefer age or age band,
                                                  not full DOB

  sex_recorded            TEXT / coded value      Define study protocol
                                                  and permitted values

  region                  TEXT                    North India / South
                                                  India / other / unknown
                                                  only if justified

  diet_category           TEXT                    Vegetarian /
                                                  non-vegetarian / mixed
                                                  / unknown

  created_at              TIMESTAMPTZ             Timestamp

  data_source_id          UUID                    Provenance reference
  -----------------------------------------------------------------------

Names should be optional and, if truly needed, held separately in a
restricted identity vault. Do not collect names by default.

### 6.4 `diseases`

  Field                Type   Notes
  -------------------- ------ -------------------------------
  id                   UUID   Primary key
  disease_code         TEXT   Standard code where available
  disease_name         TEXT   Standardized label
  terminology_system   TEXT   e.g. ICD version if used

### 6.5 `participant_diagnoses`

  Field               Type             Notes
  ------------------- ---------------- ---------------------------
  id                  UUID             Primary key
  participant_id      UUID             Participant FK
  disease_id          UUID             Disease FK
  diagnosis_date      DATE             Optional
  baseline_severity   NUMERIC / TEXT   Must have defined scale
  severity_scale      TEXT             Record instrument/version
  source_id           UUID             Provenance

### 6.6 `medications`

  Field                Type   Notes
  -------------------- ------ ------------------------------
  id                   UUID   Primary key
  drug_name            TEXT   Generic name preferred
  drug_class           TEXT   Controlled vocabulary
  active_ingredient    TEXT   Standardized
  drug_code            TEXT   Optional external identifier
  terminology_source   TEXT   Source/version

Store the individual medication, not only a broad drug group.

### 6.7 `treatment_records`

  Field                              Type             Notes
  ---------------------------------- ---------------- --------------------------------
  id                                 UUID             Primary key
  participant_id                     UUID             Participant FK
  medication_id                      UUID             Medication FK
  dose_value                         NUMERIC          If known
  dose_unit                          TEXT             Required if dose is entered
  route                              TEXT             Oral, IV, etc.
  frequency                          TEXT             Structured or controlled value
  start_date                         DATE             If known
  end_date                           DATE             If known
  adherence_measure                  TEXT / NUMERIC   Define method
  indication_diagnosis_id            UUID             Diagnosis FK
  concomitant_medications_recorded   BOOLEAN          Missingness indicator
  source_id                          UUID             Provenance

### 6.8 `therapeutic_responses`

Allow repeated follow-ups. Do not overwrite a previous response.

  Field               Type                     Notes
  ------------------- ------------------------ -------------------------------------------
  id                  UUID                     Primary key
  treatment_id        UUID                     Treatment FK
  assessment_date     DATE                     Required where available
  baseline_measure    NUMERIC                  Defined scale
  followup_measure    NUMERIC                  Same scale
  scale_name          TEXT                     Validated or defined instrument
  response_category   TEXT                     Improved / unchanged / worsened / unknown
  adverse_effects     JSONB or related table   Prefer coded terms
  severity            TEXT                     Defined severity system
  assessor_type       TEXT                     Patient-reported / clinician / researcher
  source_id           UUID                     Provenance

### 6.9 `genes`

Initial gene records: - CYP2C19 - CYP2D6

Store stable identifiers and nomenclature references. Do not rely only
on free-text gene names.

### 6.10 `genetic_tests`

  Field                   Type   Notes
  ----------------------- ------ -------------------------------------
  id                      UUID   Primary key
  participant_id          UUID   Participant FK
  test_type               TEXT   Sequencing / genotyping / report
  platform                TEXT   If known
  sample_type             TEXT   If known
  collection_date         DATE   If known
  reference_genome        TEXT   e.g. GRCh37 or GRCh38
  assay_version           TEXT   If known
  laboratory_or_dataset   TEXT   Source
  quality_status          TEXT   Pending / passed / failed / limited
  source_id               UUID   Provenance

### 6.11 `genetic_variants`

  Field                  Type      Notes
  ---------------------- --------- ----------------------------------------
  id                     UUID      Primary key
  genetic_test_id        UUID      Test FK
  gene_id                UUID      Gene FK
  chromosome             TEXT      Build-specific
  position               BIGINT    Coordinate
  reference_allele       TEXT      Reference
  alternate_allele       TEXT      Alternate
  genome_build           TEXT      Required for coordinate interpretation
  rsid                   TEXT      Optional
  variant_call_quality   NUMERIC   If available
  call_status            TEXT      Called / no-call / uncertain

### 6.12 `genetic_interpretations`

  --------------------------------------------------------------------------------------------
  Field                    Type                    Notes
  ------------------------ ----------------------- -------------------------------------------
  id                       UUID                    Primary key

  genetic_test_id          UUID                    Test FK

  gene_id                  UUID                    Gene FK

  star_allele_1            TEXT                    If confidently assigned

  star_allele_2            TEXT                    If confidently assigned

  diplotype                TEXT                    If confidently assigned

  phenotype                TEXT                    Poor/intermediate/normal/rapid/ultrarapid
                                                   as applicable

  function_score           NUMERIC                 Only where the gene-specific method
                                                   supports it

  interpretation_method    TEXT                    Tool and version

  knowledge_base_version   TEXT                    Required

  confidence_status        TEXT                    High / limited / unresolved

  limitations              TEXT                    Explain unresolved calls
  --------------------------------------------------------------------------------------------

Never infer a star allele from an incomplete set of variants. CYP2D6
requires special handling for copy-number and structural variation.
Record unresolved or ambiguous results rather than forcing a phenotype.

### 6.13 `sequence_files`

  Field                 Type          Notes
  --------------------- ------------- ------------------------------------
  id                    UUID          Primary key
  genetic_test_id       UUID          Test FK
  file_format           TEXT          FASTQ / FASTA / VCF / report
  storage_object_key    TEXT          Private object key, not public URL
  original_filename     TEXT          Sanitize before display
  file_size_bytes       BIGINT        Limit enforced
  sha256_checksum       TEXT          Integrity
  upload_status         TEXT          Pending / validated / rejected
  malware_scan_status   TEXT          Pending / clean / flagged
  created_at            TIMESTAMPTZ   Timestamp

### 6.14 `data_sources`

Capture provenance for every imported record.

Fields: - id - source_name - source_url - accession_or_study_id -
source_version_or_release - access_date - licence_or_access_conditions -
cohort_description - processing_notes - imported_by - created_at

### 6.15 `submissions`

Staging workflow, separate from approved research data.

Fields: - id - submission_reference - submitted_by_label or collector
code - submitted_payload - status: `PENDING`, `VALIDATION_FAILED`,
`APPROVED`, `REJECTED`, `DUPLICATE_REVIEW` - validation_summary -
reviewed_by - reviewed_at - rejection_reason - created_at

Avoid keeping a second uncontrolled copy of sensitive data in JSON.
Define retention and deletion rules for staging records.

### 6.16 `consent_records`

Fields: - id - participant_id or submission_id - consent_version -
consent_text_hash - consent_status - consent_timestamp -
consent_method - person_obtaining_consent - withdrawal_timestamp -
permitted_purposes - source/proof reference

Consent must be meaningful and aligned with the approved protocol. A
checkbox alone does not establish that the overall research process is
ethically approved.

### 6.17 `audit_logs`

Record: - actor ID - action - resource type and ID - timestamp -
outcome - request/correlation ID - minimal before/after metadata where
appropriate

Do not log passwords, tokens, raw DNA sequences or unnecessary personal
data.

### 6.18 `analysis_jobs` and `analysis_results`

Track: - job ID - input record/file IDs - pipeline name and version -
reference data versions - status - start/end timestamps - output object
keys - structured result metadata - error code and safe error summary

## Database rules

-   Use UUID primary keys.
-   Add foreign keys and appropriate indexes.
-   Use transactions for approval and data import.
-   Use soft deletion only where it does not conflict with consent
    withdrawal, retention or legal obligations.
-   Enforce uniqueness for dataset accession + participant code where
    appropriate.
-   Record missing values explicitly; do not convert unknown to normal
    or negative.
-   Keep raw input, normalized values and derived interpretations
    distinguishable.
-   Include schema migrations and synthetic seed data.
-   Create an ER diagram before implementing all tables.

------------------------------------------------------------------------

# 7. Data collection form

The public/research submission form should be usable by authorized data
collectors. It is not an unrestricted anonymous patient portal.

## Form sections

### Section A --- Study and participant information

-   Study/cohort code.
-   Pseudonymous participant code.
-   Age or age band.
-   Sex variable as defined by protocol.
-   Region, if justified.
-   Diet category, if justified.
-   Optional name only if approved and necessary; default is not to
    collect it.

### Section B --- Diagnosis

-   Disease/diagnosis.
-   Diagnosis date or approximate period.
-   Disease severity at baseline.
-   Severity scale or measurement method.
-   Relevant clinical context permitted by protocol.

### Section C --- Medication and treatment

-   Generic medication name.
-   Drug class.
-   Dose and unit.
-   Route.
-   Frequency.
-   Start date and end date.
-   Treatment indication.
-   Concomitant medications.
-   Adherence information.

### Section D --- Therapeutic response

-   Assessment date.
-   Baseline measurement.
-   Follow-up measurement.
-   Response category.
-   Symptom changes.
-   Adverse effects.
-   Adverse-effect severity.
-   Assessment source.

### Section E --- Genetic information

-   Gene: CYP2C19 / CYP2D6.
-   Existing test/report availability.
-   Test type and platform.
-   Reference genome build if known.
-   Optional file upload.
-   File type: FASTQ / FASTA / VCF / approved report.
-   Dataset accession or laboratory reference.
-   File provenance.

### Section F --- Consent and declaration

-   Approved consent version.
-   Consent confirmation.
-   Confirmation that the collector is authorized to submit the
    information.
-   Contact or withdrawal procedure as approved by the study.

Do not ask for direct identifiers, full date of birth, address, phone
number or unrelated medical information unless the approved protocol
requires them.

------------------------------------------------------------------------

# 8. Submission and admin approval workflow

## Public/research submission workflow

1.  Collector opens the submission page.
2.  Server-generated form token and CAPTCHA challenge are checked.
3.  Collector completes the structured form.
4.  Client performs basic usability validation.
5.  Server independently validates every field.
6.  Uploaded files are placed in a quarantine area.
7.  File size, extension, content signature, format and checksum are
    checked.
8.  Malware scanning is performed where supported.
9.  Duplicate checks are performed without exposing another
    participant's data.
10. Submission is stored in the staging area.
11. A reference number is returned.
12. No submitted record enters the approved research dataset until
    review and approval.

## Admin dashboard

Pages: - Login. - Overview. - Pending submissions. - Submission
detail. - Validation failures. - Duplicate-review queue. - Approved
records. - Rejected records. - Participants. - Diagnoses. -
Treatments. - Genetic tests and files. - Analysis jobs. - Analytics. -
Audit log.

Admin actions: - View a submission. - Review validation warnings. -
Approve an individual valid submission. - Reject with a reason. -
Request correction through an approved controlled process if
implemented. - Bulk approve only records that passed all required
checks. - Edit approved research data only with an audit trail and
appropriate permission. - Trigger an analysis job where authorized.

### Bulk approval safeguards

1.  Admin selects eligible submissions.
2.  Server revalidates each selected submission.
3.  System separates valid, invalid and duplicate-review records.
4.  Admin sees counts and a summary.
5.  Admin confirms the operation.
6.  Valid records are committed transactionally.
7.  Failed records remain in staging with clear reasons.
8.  Every action is recorded in the audit log.

Never bulk approve records that failed consent, identity-linkage,
schema, provenance or required quality checks.

## Super-admin dashboard

-   Create, disable and manage staff accounts.
-   Assign roles and permissions.
-   Manage system configuration.
-   View service health and job queues.
-   Configure external integration identifiers.
-   Rotate secrets through secure server-side configuration.
-   View security and audit events.
-   Manage backup status and recovery procedures.

The super admin must not see plaintext API secrets after they are
stored. Use a secret manager or environment configuration.

------------------------------------------------------------------------

# 9. Bioinformatics pipeline

Keep this as a separate Python worker. The first release should support
controlled, reproducible processing rather than pretending that any
uploaded sequence can be interpreted automatically.

## Pipeline stages

``` text
Input file / validated research dataset
              |
              v
File format and integrity validation
              |
              v
Quality assessment (where applicable)
              |
              v
Read trimming / preprocessing (FASTQ only, if required)
              |
              v
Reference alignment (sequencing reads)
              |
              v
Variant calling (validated workflow)
              |
              v
Variant normalization and quality filtering
              |
              v
Variant annotation
              |
              v
Gene-specific allele interpretation
              |
              v
Diplotype and phenotype interpretation
              |
              v
Evidence and knowledge-base annotation
              |
              v
Quality-controlled structured result
              |
              v
Database + provenance + report
```

## Format-specific behavior

### FASTQ

Contains reads and per-base quality scores. A valid workflow may include
read QC, trimming, alignment and variant calling. Required metadata
includes sequencing platform, library/design information where
available, reference genome and pipeline version.

### FASTA

Contains sequence records without FASTQ quality scores. FASTA is not a
substitute for raw sequencing reads. A targeted reference/consensus
sequence may be analyzed only if its origin, orientation, genomic
coordinates and completeness are known. Do not treat arbitrary FASTA
sequence as ready-to-call clinical genotype data.

### VCF

Contains called variants and associated metadata. Validate the header,
genome build, sample identity, genotype fields and quality metrics. VCF
alone may not contain enough information to resolve all CYP2D6
structural variants or star alleles.

### Laboratory report

Use only reports with permission to process. Prefer structured,
validated fields or human-reviewed extraction. Do not claim that a
PDF/image has been automatically interpreted correctly without
verification.

## CYP2C19-specific requirements

-   Use a maintained, versioned allele-definition source such as
    PharmVar.
-   Record variants supporting each allele assignment.
-   Record no-calls and ambiguous calls.
-   Map diplotype to phenotype using a versioned, evidence-backed method
    such as applicable CPIC guidance.
-   Preserve source and guideline version.
-   Do not hardcode allele rules without version tracking.

## CYP2D6-specific requirements

-   Handle copy-number variation and structural variation.
-   Consider gene deletion, duplication/multiplication and hybrid
    alleles where supported by the assay.
-   Do not rely on a simple SNP-only workflow as a complete CYP2D6
    assay.
-   Record assay limitations and unresolved diplotypes.
-   Use a validated tool and reference definitions appropriate to the
    input data.
-   Do not output a confident metabolizer phenotype if required evidence
    is absent.

## Suggested tools to evaluate

The agent must evaluate current documentation, licensing, compatibility
and validation status before selecting tools. Candidates include: -
FastQC for FASTQ quality assessment. - fastp for read preprocessing
where appropriate. - BWA-MEM2 or another validated aligner for suitable
read types. - GATK or another validated variant-calling workflow,
depending on assay and study design. - bcftools for VCF operations. -
PharmCAT for pharmacogenomic interpretation where input and gene support
are appropriate. - Gene-specific CYP2D6 tools such as Aldy or Stargazer,
subject to current support, validation and input requirements. -
Biopython for sequence parsing and utility functions.

These are candidates, not a claim that every tool is appropriate for
every dataset. The agent must not chain tools together without a
documented workflow and test data.

## Pipeline output contract

Every processed genetic result should include: - Participant
pseudonymous ID. - Genetic test ID. - Gene. - Input file checksum. -
Input format. - Reference genome build. - Pipeline name and version. -
Tool versions and parameters. - Quality-control status. - Variants
observed. - Star allele/diplotype if resolved. - Phenotype if
supported. - Knowledge-base/guideline version. - Confidence or
unresolved status. - Limitations and warnings. - Processing timestamp. -
Link to the detailed report in private storage.

------------------------------------------------------------------------

# 10. Pharmacogenomic knowledge-base module

Maintain a separate curated knowledge base rather than mixing reference
facts into patient records.

Suggested entities: - gene - drug - allele - genotype/diplotype -
metabolizer phenotype - drug-gene annotation - clinical guideline -
evidence level - source - version/release - review status

Potential sources: - PharmVar: allele nomenclature and definitions. -
ClinPGx/PharmGKB: curated pharmacogenomic annotations. - CPIC: clinical
gene-drug guidelines and genotype-to-phenotype recommendations. - NCBI:
reference sequence and genomic resources.

For every imported knowledge item, store: - Original source URL or
identifier. - Version/release/date accessed. - Relevant gene and drug. -
Evidence or recommendation category as supplied by the source. -
Licence/access conditions. - Import date. - Manual review status.

Do not scrape or redistribute restricted database content contrary to
terms. Prefer supported downloads/APIs and cite sources in the
application and report.

The application may show evidence-based educational annotations but must
not convert them into personalized prescribing advice.

------------------------------------------------------------------------

# 11. Statistical analysis plan

This module should answer the academic research question without
overstating the evidence.

## First define the analysis population

Include only participants with: - Valid participant linkage. - Relevant
genetic result. - Defined medication exposure. - A defined therapeutic
response or adverse-effect endpoint. - Sufficient provenance and quality
metadata.

Create an analysis-ready cohort and document exclusion reasons.

## Suggested analyses

### Descriptive statistics

-   Number of participants.
-   Age distribution.
-   Region and other protocol-approved variables.
-   Disease and medication distribution.
-   Genotype/diplotype frequencies.
-   Metabolizer phenotype distribution.
-   Missing-data summary.

### Association analyses

Depending on endpoint and sample size: - Genotype/phenotype versus
categorical response: chi-square or Fisher's exact test. - Continuous
response measure across groups: suitable parametric or non-parametric
test. - Binary adverse-effect outcome: logistic regression where sample
size permits. - Continuous outcome: linear regression where assumptions
are reasonable. - Adjusted models: include prespecified confounders such
as age, dose, adherence, disease severity and concomitant medication
when available.

### Essential safeguards

-   Prespecify primary outcomes.
-   Report sample size for every comparison.
-   Report confidence intervals and effect sizes, not only p-values.
-   Correct for multiple comparisons where appropriate.
-   Assess missingness and selection bias.
-   Avoid overfitting with small samples.
-   Do not make subgroup claims with very small counts.
-   Separate exploratory from confirmatory analyses.
-   Report uncertainty and limitations.
-   Do not infer causation from observational correlation.

### Important CYP-specific confounders

-   CYP2D6/CYP2C19 inhibitors or inducers where relevant.
-   Dose and duration.
-   Adherence.
-   Concomitant medication.
-   Age and other clinically relevant factors.
-   Disease severity.
-   Genotyping assay coverage and uncertainty.

Do not assume that a drug's response is explained by CYP2C19 or CYP2D6
alone.

## Dashboard visualizations

1.  Participant/cohort overview.
2.  Disease and medication distribution.
3.  CYP2C19 diplotype and phenotype distribution.
4.  CYP2D6 diplotype and phenotype distribution.
5.  Drug-gene evidence table.
6.  Genotype/phenotype versus response charts.
7.  Adverse-effect frequency charts.
8.  Missingness and data-quality dashboard.
9.  Analysis methods, sample sizes and confidence intervals.
10. Downloadable de-identified research summary, if permitted.

Do not show tiny subgroup percentages without their denominators.

------------------------------------------------------------------------

# 12. API design

Use versioned REST endpoints initially. Validate every request on the
server.

## Authentication and staff

``` text
POST   /api/v1/auth/login
POST   /api/v1/auth/logout
GET    /api/v1/auth/me
POST   /api/v1/admin/users
GET    /api/v1/admin/users
PATCH  /api/v1/admin/users/:id
```

## Submissions

``` text
POST   /api/v1/submissions
GET    /api/v1/admin/submissions
GET    /api/v1/admin/submissions/:id
POST   /api/v1/admin/submissions/:id/approve
POST   /api/v1/admin/submissions/:id/reject
POST   /api/v1/admin/submissions/bulk-approve
```

## Participants and clinical records

``` text
GET    /api/v1/participants
GET    /api/v1/participants/:id
POST   /api/v1/participants
PATCH  /api/v1/participants/:id
GET    /api/v1/participants/:id/treatments
POST   /api/v1/treatments
POST   /api/v1/treatments/:id/responses
```

## Genetics and files

``` text
POST   /api/v1/genetic-tests
POST   /api/v1/files/upload-init
POST   /api/v1/files/upload-complete
GET    /api/v1/files/:id/status
POST   /api/v1/genetics/analysis-jobs
GET    /api/v1/genetics/analysis-jobs/:id
GET    /api/v1/genetics/participants/:id
```

## Analytics

``` text
GET    /api/v1/analytics/overview
GET    /api/v1/analytics/genotypes
GET    /api/v1/analytics/phenotypes
GET    /api/v1/analytics/drug-response
GET    /api/v1/analytics/adverse-effects
GET    /api/v1/analytics/data-quality
```

## System administration

``` text
GET    /api/v1/admin/system/health
GET    /api/v1/admin/system/jobs
GET    /api/v1/admin/audit-logs
GET    /api/v1/admin/system/integrations
```

These are proposed endpoint names. Implement only after agreeing
request/response schemas, authorization rules, pagination, filtering and
error formats.

Never expose raw sequence data through a public GET endpoint. Use
short-lived, access-controlled download links only when authorized and
necessary.

------------------------------------------------------------------------

# 13. Security, privacy and research ethics

This is a critical workstream, not a final cosmetic feature.

## Before any real human data is collected or processed

The project owner must consult the institution/supervisor and
determine: - Whether Institutional Ethics Committee review/approval is
required. - Whether the proposed public datasets permit the intended
use. - Whether controlled-access data require an application or data-use
agreement. - Whether consent covers genomic processing, linkage,
secondary research and sharing. - Applicable Indian data-protection
requirements and rules in force at implementation time. - Data
retention, deletion and withdrawal obligations. - Whether the
institution has an approved storage and access-control environment.

The AI agent must not represent this document as legal advice or assume
that public availability means unrestricted reuse.

## Technical controls

-   HTTPS in deployment.
-   Secure, HTTP-only, SameSite cookies if using cookie sessions.
-   CSRF protection for cookie-based authentication.
-   Strong password hashing.
-   Role-based access control enforced in the backend.
-   MFA for super-admin accounts if feasible.
-   Rate limiting and server-side CAPTCHA verification.
-   Input validation and output encoding.
-   Parameterized SQL/ORM queries.
-   Secure file upload quarantine.
-   File-size and decompression limits.
-   Malware scanning where available.
-   Private object storage and least-privilege access.
-   Encryption at rest and in transit.
-   Secrets in environment variables or a secrets manager.
-   Audit logging.
-   Backups and tested restore procedures.
-   Dependency and container image scanning.
-   No sensitive information in application logs.
-   No patient/genetic data in GitHub or frontend analytics.
-   Retention and deletion workflow.
-   Incident response procedure.

CAPTCHA is an abuse-control measure, not proof of identity or
authorization.

------------------------------------------------------------------------

# 14. Testing strategy

## Frontend tests

-   Form required-field behavior.
-   Conditional fields.
-   Accessible form labels.
-   Error messages.
-   Admin review actions.
-   Role-based route visibility.
-   Responsive layouts.

## Backend tests

-   Authentication and authorization.
-   Role escalation prevention.
-   Schema validation.
-   Submission workflow.
-   Bulk approval transaction behavior.
-   Duplicate detection.
-   Audit event creation.
-   File upload security.
-   Rate limiting.
-   Consent-state enforcement.

## Database tests

-   Foreign-key constraints.
-   Unique constraints.
-   Transaction rollback.
-   Migration from a clean database.
-   Backup and restore.
-   Correct separation of staging and approved data.

## Bioinformatics tests

-   Known, documented test inputs.
-   Valid and invalid FASTQ/FASTA/VCF examples.
-   Corrupt and truncated files.
-   Reference-build mismatch.
-   No-call and low-quality variants.
-   CYP2D6 copy-number/structural-variant limitations.
-   Reproducibility across pipeline versions.
-   Comparison with trusted reference examples or validated outputs.

## Statistical tests

-   Known synthetic datasets with expected results.
-   Missing-value handling.
-   Small-cell behavior.
-   Multiple-testing handling.
-   Confidence interval calculations.
-   Model assumptions and diagnostics.
-   Reproducibility from fixed input data.

Use synthetic records clearly labelled as synthetic. Never present them
as real patients.

------------------------------------------------------------------------

# 15. Deployment and Docker plan

## Local development

Use Docker Compose for: - PostgreSQL. - Optional Redis/job queue. -
Backend API. - Python worker. - Local object-storage emulator if needed.

Frontend may run locally with the normal development server.

## Deployment

-   Frontend: Vercel.
-   Backend API: Render or equivalent.
-   Worker: separate background service/container.
-   Database: managed PostgreSQL.
-   Sequence files: private object storage.
-   Secrets: platform environment configuration or secrets manager.
-   Domain: HTTPS enabled.

Do not assume a low-cost web-service instance is suitable for large
genomic processing. Benchmark memory, CPU, storage and job duration
before selecting deployment resources.

Do not put large FASTQ files in GitHub or deploy them as frontend
assets.

## CI/CD

On every pull request: 1. Install locked dependencies. 2. Run formatting
and linting. 3. Run TypeScript checks. 4. Run frontend/backend tests. 5.
Run Python tests. 6. Build Docker images. 7. Scan dependencies/images
where feasible. 8. Require approval before production deployment.

------------------------------------------------------------------------

# 16. Phased implementation plan

The agent must deliver each phase before proceeding.

## Phase 0 --- Requirements and scientific scope

Tasks: - Confirm target disease(s). - Confirm medication(s). - Confirm
study question and endpoints. - Define inclusion/exclusion criteria. -
Identify datasets and access conditions. - Define genetic data formats
and assay types. - Define ethics and consent requirements. - Write
open-decision register.

Deliverables: - `docs/project-charter.md` -
`docs/decisions/OPEN_DECISIONS.md` - `docs/statistical-analysis-plan.md`
draft - Dataset inventory with provenance and access status.

**Acceptance criteria:** No unapproved assumptions about diseases,
drugs, datasets or human data.

## Phase 1 --- Architecture and database

Tasks: - Create monorepo. - Create ER diagram. - Define database
schema. - Create migrations. - Define API contracts. - Define
role-permission matrix. - Create synthetic seed data.

Deliverables: - Working PostgreSQL schema. - ER diagram. - Data
dictionary. - API specification.

**Acceptance criteria:** Clean database migration works; foreign keys
and constraints are tested; sample data is synthetic.

## Phase 2 --- Frontend foundation

Tasks: - Build responsive layout. - Create login page. - Create research
submission form. - Create admin dashboard shell. - Create super-admin
dashboard shell. - Implement client-side validation and accessible error
states.

Deliverables: - Navigable frontend with mock API integration.

**Acceptance criteria:** Forms are usable on desktop and mobile; no
secrets or sensitive records are embedded in frontend code.

## Phase 3 --- Backend and access control

Tasks: - Implement authentication. - Implement role-based permissions. -
Implement staff management. - Implement API validation. - Implement
session security. - Implement audit logs.

Deliverables: - Working backend API. - Role/permission tests.

**Acceptance criteria:** Unauthorized users cannot access admin
endpoints even if they call the API directly.

## Phase 4 --- Submission and approval

Tasks: - Implement CAPTCHA verification. - Implement rate limiting. -
Implement staging submissions. - Implement server-side validation. -
Implement duplicate-review workflow. - Implement individual
approval/rejection. - Implement safe bulk approval. - Implement audit
logging.

Deliverables: - Complete submission-to-approval workflow.

**Acceptance criteria:** Only valid, eligible and reviewed records enter
the approved research dataset.

## Phase 5 --- Data ingestion and curation

Tasks: - Create source registry. - Import an initial public dataset. -
Record accession, licence/access status and release. - Normalize disease
and medication terms. - Preserve source-to-record mapping. - Validate
participant-level linkage.

Deliverables: - Reproducible import scripts. - Data provenance report. -
Curated test cohort.

**Acceptance criteria:** Every imported record can be traced to its
source; unrelated cohorts are not falsely joined.

## Phase 6 --- Bioinformatics worker

Tasks: - Implement file quarantine and validation. - Implement supported
format parsers. - Implement QC workflow appropriate to each input. -
Select and document variant-processing tools. - Implement gene-specific
interpretation integrations. - Record tool and knowledge-base
versions. - Store structured results and reports.

Deliverables: - Containerized Python worker. - Pipeline documentation. -
Test dataset and expected-output tests.

**Acceptance criteria:** Unsupported or insufficient inputs are rejected
or marked unresolved; no fabricated genotype or phenotype is produced.

## Phase 7 --- Statistical engine

Tasks: - Define analysis cohort. - Define primary/secondary endpoints. -
Implement descriptive statistics. - Implement appropriate association
tests. - Implement adjusted models only when justified by sample size
and design. - Add confidence intervals and multiple-testing controls. -
Produce reproducible analysis reports.

Deliverables: - Versioned analysis scripts. - Analysis metadata. - Test
results on synthetic data.

**Acceptance criteria:** Every result has denominator, method,
uncertainty and limitations; no causal claim is made from correlation
alone.

## Phase 8 --- Dashboard integration

Tasks: - Connect approved cohort data. - Build genotype and phenotype
distributions. - Build drug-response comparisons. - Build adverse-effect
summaries. - Build data-quality dashboard. - Add filters and export
controls. - Restrict small or sensitive groups where needed.

Deliverables: - Functional research analytics dashboard.

**Acceptance criteria:** Charts match independently checked analysis
outputs and do not expose unauthorized participant data.

## Phase 9 --- Security, deployment and documentation

Tasks: - Complete security review. - Test backup/restore. - Configure
Docker and production services. - Configure HTTPS and secrets. -
Configure CI/CD. - Complete user/admin guides. - Prepare project
demonstration and research limitations.

Deliverables: - Deployed working application. - GitHub repository. -
Technical documentation. - Demo dataset. - Final project report and
presentation material.

**Acceptance criteria:** Reproducible deployment, tested access
controls, documented limitations and no real sensitive data in the demo
environment.

------------------------------------------------------------------------

# 17. Final demonstration scenario

Use a fully synthetic example unless a properly approved and authorized
dataset is available.

1.  An authorized collector submits a synthetic participant record.
2.  The system validates the fields and file.
3.  The submission enters the pending queue.
4.  An admin reviews and approves it.
5.  A synthetic or approved genetic test is processed.
6.  The system records the CYP2C19 or CYP2D6 genotype interpretation,
    including uncertainty.
7.  A medication exposure and follow-up response are linked to the same
    pseudonymous participant.
8.  The analytics engine includes the record only if it meets the
    analysis criteria.
9.  The dashboard displays the cohort-level distribution and association
    results.
10. The result page shows sample size, method, confidence interval,
    provenance and limitations.

The application must not tell the participant to start, stop or change a
medication.

------------------------------------------------------------------------

# 18. Required project documentation

The AI agent must maintain:

  -------------------------------------------------------------------------
  File                                  Purpose
  ------------------------------------- -----------------------------------
  `README.md`                           Setup and project overview

  `docs/project-charter.md`             Research objective and scope

  `docs/architecture.md`                System architecture

  `docs/database-er-diagram.md`         Database relationships

  `docs/data-dictionary.md`             Field definitions and allowed
                                        values

  `docs/api-specification.md`           Endpoint contracts

  `docs/bioinformatics-pipeline.md`     Sequence and variant workflow

  `docs/statistical-analysis-plan.md`   Endpoints and statistical methods

  `docs/security-and-privacy.md`        Security controls

  `docs/ethics-and-consent.md`          Ethics and consent assumptions

  `docs/testing-plan.md`                Test cases and results

  `docs/deployment-guide.md`            Deployment steps

  `docs/decisions/OPEN_DECISIONS.md`    Questions awaiting owner approval

  `CHANGELOG.md`                        Version history
  -------------------------------------------------------------------------

------------------------------------------------------------------------

# 19. Definition of project completion

The project is complete only when:

-   A research collector can submit a structured record.
-   Server-side validation and anti-bot controls work.
-   Admins can review and approve/reject submissions.
-   Bulk approval is safe and auditable.
-   Super-admin permissions are separate and protected.
-   PostgreSQL stores normalized research data.
-   Data provenance is maintained.
-   Genetic files are securely handled.
-   Supported bioinformatics workflows produce reproducible,
    quality-controlled outputs.
-   CYP2C19 and CYP2D6 interpretations are versioned and appropriately
    qualified.
-   Clinical and genetic records are correctly linked.
-   Statistical analyses are reproducible and report uncertainty.
-   Dashboards reflect the analysis outputs accurately.
-   Docker-based development and deployment are documented.
-   Tests pass.
-   No sensitive real-world patient information or secrets are exposed
    in the public repository or demo.

------------------------------------------------------------------------

# 20. First instruction to execute

**Do not start by coding the entire application.**

Begin with Phase 0 and Phase 1 only.

Your first response as the development agent must contain:

1.  A concise understanding of the research objective.
2.  The unresolved scientific and technical decisions.
3.  A proposed system architecture.
4.  A draft ER diagram and data dictionary.
5.  A proposed repository structure.
6.  A list of public dataset candidates, including access restrictions
    and suitability.
7.  A risk register covering scientific validity, data privacy, ethics
    and engineering.
8.  A phased implementation plan.
9.  A list of questions that require approval from the project owner.

Do not generate production code until the project owner approves the
architecture, scientific scope and initial database design.

**Project owner's priority:** Build a scientifically defensible, working
Bioinformatics research platform---not merely a CRUD website with
attractive charts.
