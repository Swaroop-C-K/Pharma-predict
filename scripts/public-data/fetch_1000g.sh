#!/usr/bin/env bash
# Slices the CYP2C19 and CYP2D6 regions for the 489 South Asian (SAS) people of the 1000 Genomes 2,504-sample panel out of the
# NYGC 30x high-coverage phased callset (GRCh38). Only the two gene regions are downloaded (HTTP range requests), never whole genomes.
set -euo pipefail
cd "$(dirname "$0")/../../data-public/1000g"
BASE=https://ftp.1000genomes.ebi.ac.uk/vol1/ftp/data_collections/1000G_2504_high_coverage/working/20220422_3202_phased_SNV_INDEL_SV
run() { MSYS_NO_PATHCONV=1 docker run --rm -v "$(pwd -W 2>/dev/null || pwd):/work" -w /work pgx-bcftools "$@"; }
# regions = CPIC site span +/- 1 kb (from kb_variant_sites)
run bcftools view -S sas_samples.txt --force-samples -r chr10:94760900-94853914 -Oz -o chr10_sas_region.vcf.gz "$BASE/1kGP_high_coverage_Illumina.chr10.filtered.SNV_INDEL_SV_phased_panel.vcf.gz"
run bcftools view -S sas_samples.txt --force-samples -r chr22:42125578-42131778 -Oz -o chr22_sas_region.vcf.gz "$BASE/1kGP_high_coverage_Illumina.chr22.filtered.SNV_INDEL_SV_phased_panel.vcf.gz"
sha256sum chr10_sas_region.vcf.gz chr22_sas_region.vcf.gz > slices.sha256
