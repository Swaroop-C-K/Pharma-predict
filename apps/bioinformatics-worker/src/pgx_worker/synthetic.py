"""Builds small, clearly synthetic VCF files for tests and demos. It takes explicit calls; it contains no allele knowledge."""
from __future__ import annotations

import gzip
from typing import Iterable

CONTIGS = {
    "GRCh38": {"10": 133797422, "22": 50818468},
    "GRCh37": {"10": 135534747, "22": 51304566},
}


def vcf_text(build: str | None, records: Iterable[tuple], sample: str = "SYN-0001", chr_prefix: bool = False,
             extra_header: list[str] | None = None) -> str:
    """records: (chrom, pos, ref, alt, gt[, qual[, filter]])"""
    lines = ["##fileformat=VCFv4.2", "##source=SYNTHETIC-test-data (not a real person)"]
    if build:
        for c, ln in CONTIGS[build].items():
            lines.append(f"##contig=<ID={'chr' if chr_prefix else ''}{c},length={ln}>")
    lines += extra_header or []
    lines.append('##FORMAT=<ID=GT,Number=1,Type=String,Description="Genotype">')
    lines.append("\t".join(["#CHROM", "POS", "ID", "REF", "ALT", "QUAL", "FILTER", "INFO", "FORMAT", sample]))
    for r in records:
        chrom, pos, ref, alt, gt = r[:5]
        qual = r[5] if len(r) > 5 else 60
        flt = r[6] if len(r) > 6 else "PASS"
        ps = r[7] if len(r) > 7 else None
        lines.append("\t".join([f"{'chr' if chr_prefix else ''}{chrom}", str(pos), ".", ref, alt, str(qual), flt, ".", "GT:PS" if ps else "GT", f"{gt}:{ps}" if ps else gt]))
    return "\n".join(lines) + "\n"


def write_vcf(path: str, text: str, gz: bool = False) -> str:
    if gz:
        with gzip.open(path, "wt") as f:
            f.write(text)
    else:
        with open(path, "w") as f:
            f.write(text)
    return path


def records_for_diplotype(kb, allele1: str, allele2: str, skip_cols: Iterable[int] = (), unphased: bool = True) -> list[tuple]:
    """Synthetic genotype records for a chosen diplotype, derived from the knowledge-base definitions (test/demo data only).
    Where a definition uses an ambiguity code (e.g. R = A/G) the base that differs from the reference is used.
    Sites in skip_cols get no record (lets tests model 'not assayed')."""
    """unphased=False writes "|" genotypes (allele1 on haplotype 1) with phase set 1."""
    skip = set(skip_cols)
    sep = "/" if unphased else "|"
    out = []
    for col, site in sorted(kb.sites.items(), key=lambda kv: kv[1].position):
        if col in skip:
            continue
        def concrete(a):
            s = kb.base_set(a, col)
            return next(iter(s)) if len(s) == 1 else (sorted(s - {site.ref}) or [site.ref])[0]
        b1, b2 = concrete(allele1), concrete(allele2)
        alts = sorted({b for b in (b1, b2) if b != site.ref}) or [site.alt]
        idx = {site.ref: 0, **{a: i + 1 for i, a in enumerate(alts)}}
        out.append((kb.chrom, site.position, site.ref, ",".join(alts), f"{idx[b1]}{sep}{idx[b2]}", 60, "PASS", None if unphased else "1"))
    return out
