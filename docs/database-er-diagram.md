# Database ER Diagram (draft)

```mermaid
erDiagram
  roles ||--o{ users : has
  data_sources ||--o{ participants : provenance
  participants ||--o{ participant_diagnoses : has
  diseases ||--o{ participant_diagnoses : of
  participants ||--o{ treatment_records : receives
  medications ||--o{ treatment_records : of
  participant_diagnoses ||--o{ treatment_records : indication
  treatment_records ||--o{ therapeutic_responses : followups
  participants ||--o{ genetic_tests : has
  genetic_tests ||--o{ genetic_variants : yields
  genes ||--o{ genetic_variants : in
  genetic_tests ||--o{ genetic_interpretations : interpreted
  genes ||--o{ genetic_interpretations : for
  genetic_tests ||--o{ sequence_files : stores
  participants ||--o{ consent_records : consents
  submissions ||--o{ consent_records : staged
  users ||--o{ submissions : reviews
  users ||--o{ audit_logs : acts
  analysis_jobs ||--o{ analysis_results : produces
  genes ||--o{ kb_alleles : defines
  kb_sources ||--o{ kb_alleles : from
  kb_sources ||--o{ kb_diplotype_phenotypes : from
```

Staging (`submissions`) is separate from approved normalized tables. Knowledge-base tables (`kb_*`) are separate from participant data. Raw files live in object storage; only metadata/checksums are in Postgres.
Full field definitions: see spec section 6 (data dictionary to be generated from the Prisma schema in step 2).
