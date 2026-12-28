# Bioinformatics pipeline (release 1, step 5: file validation)

The worker (`apps/bioinformatics-worker`, Python) is a separate process. It polls `analysis_jobs` (`FOR UPDATE SKIP LOCKED`), so no sequence processing ever runs inside an HTTP request.
Run: `python -m pgx_worker` (loop) or `python -m pgx_worker --once` (drain the queue and exit). Image: `apps/bioinformatics-worker/Dockerfile` (non-root).

## Upload path
1. `POST /files/upload-init` - consent must be GIVEN and not withdrawn; extension must match format; declared size <= `MAX_UPLOAD_MB`; SHA-256 declared up front.
2. `PUT /files/:id/content` - streamed into `quarantine/<fileId>` (server-generated key), size and SHA-256 verified; bad bytes are deleted.
3. `POST /files/upload-complete` - magic-byte check (VCF `##fileformat=VCF`, FASTQ `@`, FASTA `>`, PDF `%PDF-`, gzip `1f8b`); creates a `FILE_VALIDATE` job.
4. Worker: re-hashes the stored file, validates, then moves it to `validated/` or `rejected/` and writes `analysis_results`.

Status flow: `PENDING -> RECEIVING -> RECEIVED -> VALIDATING -> VALIDATED | REJECTED`.

## What each validator checks (and does not do)
| Format | Checks | Interpreted? |
|---|---|---|
| VCF (`.vcf`, `.vcf.gz`) | header, exactly one sample, GT field, genotype/REF/ALT/QUAL syntax, reference build from contig lengths (chr10/chr22) vs declared build, no-call and FILTER fractions, coverage of CPIC knowledge-base site positions | Only as *eligible* for step 6: GRCh38, no errors, >=1 record at a knowledge-base site |
| FASTQ | 4-line records, bases, quality encoding, truncation, read QC (length, GC, N, mean Phred, %Q30) | No (no alignment or variant calling in this release) |
| FASTA | headers, nucleotide alphabet, empty records, basic stats | No (not raw reads; origin/coordinates unknown) |
| PDF report | magic bytes only | No (needs human-reviewed extraction) |

Safety limits: decompressed size cap (2 GiB) and line-length cap guard against decompression bombs; corrupt/truncated gzip is rejected; storage keys cannot escape the storage root.
Malware scanning: **not available in this environment**; recorded as `NOT_SCANNED`.

## Output contract (`analysis_results.result`, type `FILE_VALIDATION`)
participant/study code, genetic test id, file id, input SHA-256, format, declared and inferred reference build, pipeline name+version, tool versions, QC status
(`PASSED | LIMITED | REJECTED`) with errors, warnings and metrics, `interpretable`, limitations, knowledge-base versions used, malware-scan status, processing timestamp.
A rejected file still produces a `SUCCEEDED` job (the job ran; the verdict is in the result). Worker crashes produce `FAILED` with a safe code and no paths or stack traces.

## Known limitations (stated in every VCF result)
- Sample name in the VCF is recorded but not verified against the participant.
- A missing site record is ambiguous in a VCF (reference vs not assayed).
- CYP2D6 copy-number / structural variants cannot be assessed from a plain VCF.
- QC thresholds (no-call > 10%, filtered > 50%, mean Phred < 20) are operational defaults, not scientific cut-offs.

## Star-allele interpretation (step 6, job type `VCF_INTERPRET`)
Pipeline `vcf-star-allele-interpretation` v0.1.0 (`apps/bioinformatics-worker/src/pgx_worker/interpret/`). It is rule-based and reads the CPIC/PharmVar tables already imported into `kb_*`; no allele knowledge is written in code.

**Preconditions (re-checked by the worker, not trusted from the API):** the file is a `VALIDATED` VCF; the participant's latest consent is `GIVEN`; the stored SHA-256 still matches; the validation result shows the build was *inferred from contig lengths* as GRCh38 (a build taken only from the declared value is refused).

**Site evidence.** For each CPIC single-nucleotide site a genotype is *usable* only if there is exactly one PASS, diploid record at the GRCh38 position whose REF equals the table's reference base. These make a site unusable: no record, no-call, filtered, REF mismatch, duplicate records, haploid genotype, symbolic/multi-base ALT.

**Calling rules**
1. Any unusable site gives **UNRESOLVED** (no star allele, diplotype or phenotype). The reason lists the sites. Nothing is guessed.
2. Otherwise every allele pair consistent with the genotypes is enumerated. IUPAC codes in the definition table (R, Y, M) are honoured.
3. Phase is used only if every heterozygous site is phased (`|`) in one shared `FORMAT/PS` phase set; otherwise genotypes are treated as unordered.
4. One pair: diplotype and phenotype come from the CPIC diplotype table. Several pairs: if all give the same phenotype the result is **LIMITED** with phenotype only (no diplotype); otherwise **UNRESOLVED**, with the candidate pairs listed.
5. An allele with no entry in the function table, a pair missing from the diplotype table, or an allele needing structural evidence (e.g. CYP2C19 *36, *37, *42) is never called.
6. **HIGH** needs: complete evidence, one pair, a table phenotype, and a file QC status of PASSED. File QC warnings, or sites assumed reference (below), cap confidence at **LIMITED**.
7. `missingSitePolicy`: `UNKNOWN` (default) treats a site without a record as unknown. `REFERENCE_FOR_MISSING` treats it as reference, only when the data owner states the file lists every assessed site; the call is then LIMITED and says so.

**CYP2D6** is never called from a VCF. The result is UNRESOLVED with `NO_COPY_NUMBER_EVIDENCE`; the observed variants at the CPIC sites are stored (`genetic_variants`, `supporting_variants`) for information only.

**Outputs.** `genetic_variants` (only records at knowledge-base positions are kept), one `genetic_interpretations` row per gene (replaced on re-run; history stays in `analysis_results`), and an `analysis_results` row of type `STAR_ALLELE_INTERPRETATION` with input checksum, policy, KB version/source id, pipeline version, per-gene status, reasons, limitations, candidate pairs and site counts. `reference_data_versions` on the job records the KB sources. Readers wanting the current result should take the newest row per test and gene.

**Validation of the matcher.** Every diplotype of callable, function-annotated CYP2C19 alleles (595) is turned into synthetic genotypes from the table definitions and interpreted again. Phased: 595/595 recovered exactly. Unphased: 588 recovered, 2 ambiguous with identical phenotype, 5 unresolved, and none wrong. This proves the matcher is self-consistent with the tables; it does not prove the tables, and no real-sample concordance has been tested.

**Known limitations (stated in each result).** Only CPIC-listed positions are examined, so novel variants elsewhere are invisible. Structural alleles cannot be seen. Unphased heterozygous data is often ambiguous (for example het at 12662A>G, 12802G>A and 19154G>A fits *1/*2, *2/*11 and *2/*35). Reference-build lift-over is not done: GRCh37 files are not interpreted. The KB is as supplied by the owner; its licence is still to be confirmed (decision 12).

Demo input: `python -m pgx_worker.make_synthetic_vcf "*1" "*2" > demo.vcf` (from `apps/bioinformatics-worker` with `PYTHONPATH=src`).
