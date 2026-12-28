"""FASTQ validation + basic read QC. Raw reads only: this release performs no alignment or variant calling."""
from __future__ import annotations

from .common import FileProblem, Outcome, iter_lines, MAX_DECOMPRESSED_BYTES

MEAN_Q_WARN = 20       # operational default
N_FRACTION_WARN = 0.05
_ALLOWED = set("ACGTNacgtn")


def validate_fastq(path: str, max_bytes: int = MAX_DECOMPRESSED_BYTES) -> Outcome:
    o = Outcome(fmt="FASTQ")
    reads = bases = gc = acgt = nn = qsum = q30 = 0
    min_len, max_len = None, 0
    min_q, max_q = 1000, -1
    rec: list[str] = []
    rec_start = 1
    try:
        for ln_no, line in enumerate(iter_lines(path, max_bytes), start=1):
            if not rec:
                rec_start = ln_no
            rec.append(line)
            if len(rec) < 4:
                continue
            head, seq, plus, qual = rec
            rec = []
            if not head.startswith("@") or len(head) < 2:
                o.error("BAD_HEADER", "Read header must start with '@' and have an id", rec_start); continue
            if not plus.startswith("+"):
                o.error("BAD_SEPARATOR", "Third line of a record must start with '+'", rec_start + 2); continue
            if not seq:
                o.error("EMPTY_READ", "Read has no bases", rec_start + 1); continue
            if any(c not in _ALLOWED for c in seq):
                o.error("BAD_BASES", "Sequence contains characters other than A,C,G,T,N", rec_start + 1); continue
            if len(seq) != len(qual):
                o.error("LENGTH_MISMATCH", f"Sequence length {len(seq)} != quality length {len(qual)}", rec_start + 1); continue
            qs = [ord(c) - 33 for c in qual]
            if min(qs) < 0 or max(qs) > 93:
                o.error("BAD_QUALITY_CHARS", "Quality string has characters outside the Phred+33 range", rec_start + 3); continue
            reads += 1; L = len(seq); bases += L
            min_len = L if min_len is None else min(min_len, L); max_len = max(max_len, L)
            u = seq.upper(); gc += u.count("G") + u.count("C"); acgt += L - u.count("N"); nn += u.count("N")
            qsum += sum(qs); q30 += sum(1 for q in qs if q >= 30)
            min_q, max_q = min(min_q, min(qs)), max(max_q, max(qs))
    except FileProblem as e:
        o.error(e.code, e.message)
        return o
    if rec:
        o.error("TRUNCATED", f"File ends in the middle of a record (starting at line {rec_start})", rec_start)
    if reads == 0 and not o.errors:
        o.error("EMPTY", "File contains no reads")
    if reads:
        o.metrics = {"n_reads": reads, "total_bases": bases, "min_read_length": min_len, "max_read_length": max_len,
                     "mean_read_length": round(bases / reads, 2), "gc_percent": round(100 * gc / acgt, 2) if acgt else None,
                     "n_fraction": round(nn / bases, 5), "mean_phred": round(qsum / bases, 2), "percent_q30": round(100 * q30 / bases, 2)}
        if o.metrics["mean_phred"] < MEAN_Q_WARN:
            o.warn("LOW_MEAN_QUALITY", f"Mean Phred quality {o.metrics['mean_phred']} is below {MEAN_Q_WARN}")
        if o.metrics["n_fraction"] > N_FRACTION_WARN:
            o.warn("HIGH_N_FRACTION", "More than 5% of bases are N")
        if min_q >= 31:
            o.warn("POSSIBLE_PHRED64", "All quality values are >= 31: the file may use Phred+64 encoding")
    o.interpretable = False
    o.limitations += ["FASTQ holds raw reads. This release validates format and reports read QC only; there is no alignment, variant calling or interpretation.",
                      "Platform, library design and reference build are required before any future processing."]
    return o
