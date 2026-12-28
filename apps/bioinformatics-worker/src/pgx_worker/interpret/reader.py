"""Reads only the VCF records that sit at knowledge-base positions. Nothing else from the file is kept (data minimisation)."""
from __future__ import annotations

from ..validation.common import iter_lines, MAX_DECOMPRESSED_BYTES
from ..validation.vcf import norm_chrom
from .engine import VcfRecord


def read_records(path: str, wanted: dict[str, set[int]], max_bytes: int = MAX_DECOMPRESSED_BYTES) -> dict[str, dict[int, list[VcfRecord]]]:
    """wanted: normalised chromosome -> positions. Returns chrom -> pos -> records (with raw QUAL/FILTER)."""
    out: dict[str, dict[int, list[VcfRecord]]] = {c: {} for c in wanted}
    for line in iter_lines(path, max_bytes):
        if not line or line.startswith("#"):
            continue
        f = line.split("\t")
        if len(f) < 10 or not f[1].isdigit():
            continue
        chrom = norm_chrom(f[0])
        pos = int(f[1])
        if chrom in wanted and pos in wanted[chrom]:
            alts = tuple(a for a in f[4].split(",") if a != ".")
            keys, vals = f[8].split(":"), f[9].split(":")
            gt = vals[0] if keys[0] == "GT" else "."
            ps = vals[keys.index("PS")] if "PS" in keys and keys.index("PS") < len(vals) and vals[keys.index("PS")] not in (".", "") else None
            out[chrom].setdefault(pos, []).append(VcfRecord(chrom, pos, f[3], alts, gt, f[5], f[6], ps))
    return out
