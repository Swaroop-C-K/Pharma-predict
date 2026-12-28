# Risk Register

| Area | Risk | Mitigation |
|---|---|---|
| Scientific | Fabricated/incorrect allele rules | Load only versioned CPIC/PharmVar tables; fixture tables flagged; no hand-written rules |
| Scientific | CYP2D6 SV/CNV misclassified from VCF | Always "unresolved" without CNV evidence; documented limitation |
| Scientific | Spurious associations, small n | Small-cell suppression, CIs, BH correction, exploratory vs confirmatory labels |
| Scientific | Joining unrelated cohorts | Linkage only via same participant_id + source; uniqueness on accession+code |
| Privacy | Real patient data exposure | Synthetic only; no names/DOB; secrets in env; no sensitive logging |
| Ethics | Use before IEC approval | Real-data upload disabled by config flag; documented in ethics doc |
| Security | Malicious file upload | Quarantine prefix, magic-byte/size/decompression limits, checksums, worker isolation |
| Security | Privilege escalation | Backend RBAC, tests for role escalation, super-admin separation |
| Engineering | Scope creep | Phased delivery; open-decision register |
| Engineering | Worker resource limits | No heavy alignment in release 1; job table with timeouts |

## Dataset candidates (access to be verified by owner before use)
| Source | Use | Access note |
|---|---|---|
| CPIC | Diplotype→phenotype, allele function tables | Open; check licence/version at download |
| PharmVar | Allele definitions | Open; check terms |
| ClinPGx/PharmGKB | Drug–gene annotations | Licence terms apply; do not redistribute restricted content |
| 1000 Genomes | Public VCFs for pipeline testing (not paired with drug response) | Open; no treatment outcomes — cannot be used for association |
| Synthetic generator | Paired participant/treatment/outcome/VCF | Seeded, labelled synthetic |

No public dataset with paired CYP genotype + treatment outcome has been selected; this is an open decision.
