"""Prints a clearly synthetic CYP2C19 VCF for a chosen diplotype, built from the loaded CPIC tables (demo and test data only).
Usage: python -m pgx_worker.make_synthetic_vcf '*1' '*2' [--unphased] [--sample SYN-0001] > demo.vcf"""
import argparse

from . import jobs
from .interpret import kb as ikb
from .synthetic import records_for_diplotype, vcf_text

ap = argparse.ArgumentParser()
ap.add_argument("allele1"); ap.add_argument("allele2")
ap.add_argument("--unphased", action="store_true"); ap.add_argument("--sample", default="SYN-0001")
a = ap.parse_args()
with jobs.connect() as conn:
    kb = ikb.from_db(conn, "CYP2C19", "10")
if not kb.usable:
    raise SystemExit("knowledge base not loaded")
for x in (a.allele1, a.allele2):
    if x not in kb.alleles:
        raise SystemExit(f"unknown allele {x}")
print(vcf_text("GRCh38", records_for_diplotype(kb, a.allele1, a.allele2, unphased=a.unphased), sample=a.sample), end="")
