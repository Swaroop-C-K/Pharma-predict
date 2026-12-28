# User guide

This platform is for research. It never tells anyone what treatment to take. All data are pseudonymous: use codes, never names, birth dates, addresses, phone numbers or ID numbers.

## Data collectors
1. Open **Submit data**. You need the collector access code from the project team.
2. Fill sections A to F. Leave a field blank if you do not know it. Two choices matter:
   - **Adverse effects:** "not assessed" and "assessed, none observed" are different answers.
   - **Other medications / CYP inhibitor:** "unknown" is not the same as "no".
3. Disease and medication names come from approved lists. If one is missing, ask the project team; do not type a substitute.
4. Confirm consent and that you are authorised, then submit. You receive a reference number only. The record is **not** in the research dataset until a reviewer approves it, and you are not told the outcome of duplicate checks.
5. While only synthetic data is allowed, submit only synthetic or fictional records.

## Reviewers (admins)
- **Review** shows the queue with counts per status. Open a record to see its checks: errors block approval, warnings limit what the record can be used for later (for example "outcome unknown" excludes it from outcome analyses).
- **Approve** re-checks the record at that moment. **Reject** needs a reason and a confirmation.
- **Bulk approve:** tick records, choose "Check selected", read the result, then confirm. It is all or nothing: if any record fails, none are approved. Duplicates and failed records are never bulk-approved; handle them one at a time.
- **Participants:** add a genetic test, upload a result file (VCF, FASTQ, FASTA or PDF report), and for a validated VCF press **Interpret**. If a CPIC site has no record in the file, leave the default ("unknown") unless the file is known to list every assessed site.
- Uploads are accepted only when consent is on file and not withdrawn. A rejected file is kept aside, never processed.

## Researchers
- **Analytics** shows the cohort overview. Every chart states its denominator, and counts of 1 to 4 appear as "<5". "Unresolved" genotype is a category of its own.
- Admins can **run an analysis** (gene, medication, outcome). Each result page shows who was excluded and why, group sizes with 95% intervals, comparisons with multiplicity-corrected p-values, the model status, the limitations and the provenance.
- Read results as associations. They cannot show that a genotype causes a response, and the demo cohort has an artificial effect built in.

## What the labels mean
| Label | Meaning |
|---|---|
| unresolved | The evidence was incomplete or ambiguous. No phenotype is given and none is guessed. |
| limited | A result exists but something caps its confidence (file QC warnings, sites assumed reference, or ambiguity with the same phenotype). |
| high | Complete evidence, a single matching allele pair, and clean file QC. Still a research result. |
| synthetic | Generated data. Not about any real person. |
