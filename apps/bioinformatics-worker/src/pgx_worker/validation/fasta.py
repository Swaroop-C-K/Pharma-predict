"""FASTA validation + basic stats. FASTA is not a substitute for raw sequencing reads."""
from __future__ import annotations

from .common import FileProblem, Outcome, iter_lines, MAX_DECOMPRESSED_BYTES

_IUPAC = set("ACGTRYKMSWBDHVNacgtrykmswbdhvn-")


def validate_fasta(path: str, max_bytes: int = MAX_DECOMPRESSED_BYTES) -> Outcome:
    o = Outcome(fmt="FASTA")
    n_seq = total = gc = acgt = amb = 0
    cur_len, in_rec, lengths = 0, False, []

    def close_record(line_no: int):
        nonlocal cur_len
        if in_rec:
            if cur_len == 0:
                o.error("EMPTY_SEQUENCE", "A FASTA record has a header but no sequence", line_no)
            lengths.append(cur_len)
        cur_len = 0

    ln_no = 0
    try:
        for ln_no, line in enumerate(iter_lines(path, max_bytes), start=1):
            if not line.strip():
                continue
            if line.startswith(">"):
                close_record(ln_no)
                if len(line.strip()) < 2:
                    o.error("EMPTY_HEADER", "FASTA header has no identifier", ln_no)
                in_rec = True; n_seq += 1
                continue
            if not in_rec:
                o.error("SEQUENCE_BEFORE_HEADER", "Sequence data found before the first '>' header", ln_no)
                return o
            s = line.strip()
            bad = [c for c in s if c not in _IUPAC]
            if bad:
                o.error("NON_NUCLEOTIDE", f"Invalid character(s) for a nucleotide FASTA: {''.join(sorted(set(bad)))[:10]}", ln_no)
                continue
            u = s.upper()
            cur_len += len(s); total += len(s)
            gc += u.count("G") + u.count("C"); acgt += sum(u.count(b) for b in "ACGT")
            amb += sum(1 for c in u if c not in "ACGT")
    except FileProblem as e:
        o.error(e.code, e.message)
        return o
    close_record(ln_no)
    if n_seq == 0 and not o.errors:
        o.error("EMPTY", "File contains no FASTA records")
    if n_seq:
        o.metrics = {"n_sequences": n_seq, "total_length": total, "min_length": min(lengths) if lengths else 0, "max_length": max(lengths) if lengths else 0,
                     "gc_percent": round(100 * gc / acgt, 2) if acgt else None, "ambiguous_or_gap_characters": amb}
        if total and amb / total > 0.05:
            o.warn("HIGH_AMBIGUITY", "More than 5% of characters are ambiguity codes, N or gaps")
    o.interpretable = False
    o.limitations += ["FASTA has no per-base quality and is not raw sequencing data.",
                      "It can be analysed only if origin, orientation, genomic coordinates and completeness are documented; none are recorded in this release, so it is not interpreted."]
    return o
