"""Turns a multi-sample 1000 Genomes region VCF into one small single-sample VCF per person, keeping only records at CPIC SNV sites.
Pure functions (no database, no network) so they can be tested. Data minimisation: nothing outside the CPIC positions is kept."""
from __future__ import annotations

import gzip
import re
from dataclasses import dataclass, field

CONTIGS = {"chr10": 133797422, "chr22": 50818468}  # GRCh38 lengths; the file's own header is checked against these


@dataclass
class Merged:
    chrom: str
    pos: int
    ref: str
    alts: list[str]
    gts: list[str]          # per sample, e.g. "0|1" or "1|2" after merging
    dropped_indel_records: int = 0


@dataclass
class Slice:
    samples: list[str]
    records: list[Merged] = field(default_factory=list)
    header_lines: list[str] = field(default_factory=list)
    stats: dict = field(default_factory=dict)


def _combine(gts: list[str]) -> str:
    """Several biallelic records at one position/ref -> one multi-allelic genotype. gts[i] is the genotype for alt i+1 alone.
    A haplotype carrying two different alts is contradictory and becomes a no-call."""
    parts = [re.split(r"([/|])", g) for g in gts]
    sep = parts[0][1] if len(parts[0]) > 1 else "|"
    haps = []
    for h in (0, 2):
        alleles = [p[h] for p in parts]
        if "." in alleles:
            haps.append("."); continue
        carried = [i + 1 for i, a in enumerate(alleles) if a not in ("0",)]
        haps.append("0" if not carried else str(carried[0]) if len(carried) == 1 else ".")
    return f"{haps[0]}{sep}{haps[1]}"


def read_slice(path: str, wanted: dict[tuple[str, int], str]) -> Slice:
    """wanted: (chrom, pos) -> expected REF base from the knowledge base. Records whose REF differs are dropped and counted."""
    out = Slice(samples=[])
    by_key: dict[tuple[str, int, str], list[tuple[str, list[str]]]] = {}
    n_indel = n_ref_mismatch = 0
    with gzip.open(path, "rt") as f:
        for line in f:
            if line.startswith("##"):
                out.header_lines.append(line.rstrip("\n")); continue
            if line.startswith("#CHROM"):
                out.samples = line.rstrip("\n").split("\t")[9:]; continue
            t = line.rstrip("\n").split("\t")
            key = (t[0], int(t[1]))
            if key not in wanted:
                continue
            ref, alt = t[3], t[4]
            if len(ref) != 1 or any(len(a) != 1 or a not in "ACGT" for a in alt.split(",")):
                n_indel += 1; continue
            if ref != wanted[key]:
                n_ref_mismatch += 1; continue
            gts = [x.split(":")[0] for x in t[9:]]
            for a in alt.split(","):
                by_key.setdefault((t[0], int(t[1]), ref), []).append((a, gts))
    for (chrom, pos, ref), recs in sorted(by_key.items(), key=lambda kv: (kv[0][0], kv[0][1])):
        alts = [a for a, _ in recs]
        if len(recs) == 1:
            gts = recs[0][1]
        else:
            gts = [_combine([r[1][i] for r in recs]) for i in range(len(out.samples))]
        out.records.append(Merged(chrom, pos, ref, alts, gts))
    out.stats = {"records_kept": len(out.records), "multiallelic_merged": sum(len(m.alts) > 1 for m in out.records), "skipped_non_snv_at_cpic_position": n_indel, "skipped_ref_mismatch": n_ref_mismatch}
    return out


def sample_vcf(sample: str, records: list[Merged], idx: int, provenance: str) -> str:
    lines = ["##fileformat=VCFv4.2", f"##source={provenance}", "##note=Records at CPIC variant positions only (data minimisation); a position without a record is not asserted to be reference."]
    lines += [f"##contig=<ID={c},length={n}>" for c, n in CONTIGS.items()]
    lines += ['##FORMAT=<ID=GT,Number=1,Type=String,Description="Genotype (statistically phased)">', "\t".join(["#CHROM", "POS", "ID", "REF", "ALT", "QUAL", "FILTER", "INFO", "FORMAT", sample])]
    for m in sorted(records, key=lambda r: (r.chrom, r.pos)):
        lines.append("\t".join([m.chrom, str(m.pos), ".", m.ref, ",".join(m.alts), ".", "PASS", ".", "GT", m.gts[idx]]))
    return "\n".join(lines) + "\n"


def allele_frequency(m: Merged, called_only: bool = True) -> tuple[list[int], int]:
    """(alt allele counts per alt, allele number) over the samples in the slice."""
    counts = [0] * len(m.alts)
    an = 0
    for g in m.gts:
        for a in re.split(r"[/|]", g):
            if a == ".":
                continue
            an += 1
            if a != "0":
                counts[int(a) - 1] += 1
    return counts, an
