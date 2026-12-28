"""VCF validation + QC. Checks header, build, sample identity, genotype fields and quality metrics.
It does NOT call star alleles. Absence of a record at a site is ambiguous in a VCF (reference vs not assayed), which is recorded as a limitation."""
from __future__ import annotations

import re

from .common import FileProblem, Outcome, iter_lines, MAX_DECOMPRESSED_BYTES

# Contig lengths (bp) that identify the reference build. CYP2C19 is on chr10 and CYP2D6 on chr22 (NC_000010.11 / NC_000022.11 in the CPIC tables).
BUILD_CONTIG_LENGTHS = {
    "GRCh38": {"10": 133797422, "22": 50818468},
    "GRCh37": {"10": 135534747, "22": 51304566},
}
KB_BUILD = "GRCh38"  # the loaded CPIC/PharmVar position tables are GRCh38 (NC_000010.11 / NC_000022.11)
GENE_CHROM = {"CYP2C19": "10", "CYP2D6": "22"}

# Operational QC defaults (not scientific thresholds; adjust per assay).
NO_CALL_FRACTION_WARN = 0.10
FILTERED_FRACTION_WARN = 0.50

_BASES = re.compile(r"^[ACGTNacgtn]+$")
_ALT = re.compile(r"^([ACGTNacgtn*]+|<[A-Za-z0-9:_*.-]+>|.*[\[\]].*)$")
_GT = re.compile(r"^(\.|\d+)([/|](\.|\d+))*$")
_CONTIG = re.compile(r"##contig=<(.*)>")


def norm_chrom(c: str) -> str:
    return c[3:] if c.lower().startswith("chr") else c


def _header_build_hint(text: str) -> str | None:
    t = text.lower()
    if "grch38" in t or "hg38" in t:
        return "GRCh38"
    if "grch37" in t or "hg19" in t or "b37" in t:
        return "GRCh37"
    return None


def validate_vcf(path: str, declared_build: str | None, kb_sites: dict[str, set[int]] | None = None,
                 max_bytes: int = MAX_DECOMPRESSED_BYTES) -> Outcome:
    """kb_sites: gene -> set of GRCh38 positions from the knowledge base (used only for coverage QC)."""
    o = Outcome(fmt="VCF")
    contigs: dict[str, int] = {}
    ref_hint = None
    samples: list[str] = []
    saw_header_line = False
    gt_idx_ok = True
    n = n_nocall = n_filtered = n_qual = 0
    qual_sum = 0.0
    sites = {g: {"sites_in_kb": len(p), "records_at_sites": 0, "no_call_at_sites": 0, "filtered_at_sites": 0} for g, p in (kb_sites or {}).items()}
    build_resolved = False
    effective_build: str | None = None

    def resolve_build():
        nonlocal build_resolved, effective_build
        build_resolved = True
        matches = {b for b, d in BUILD_CONTIG_LENGTHS.items() for c, ln in contigs.items() if d.get(c) == ln}
        # a contig of a known chromosome with a length matching neither build is suspicious
        for c, ln in contigs.items():
            if any(c in d for d in BUILD_CONTIG_LENGTHS.values()) and not any(d.get(c) == ln for d in BUILD_CONTIG_LENGTHS.values()):
                o.warn("UNRECOGNISED_CONTIG_LENGTH", f"Contig {c} has length {ln}, which matches neither GRCh37 nor GRCh38")
        inferred = matches.pop() if len(matches) == 1 else None
        if len(matches) > 1:
            o.error("BUILD_AMBIGUOUS", "Contig lengths match more than one reference build")
        if inferred and ref_hint and ref_hint != inferred:
            o.error("BUILD_AMBIGUOUS", f"##reference text suggests {ref_hint} but contig lengths indicate {inferred}")
        if not inferred and ref_hint:
            inferred = ref_hint
            o.warn("BUILD_FROM_TEXT_ONLY", f"Build {ref_hint} taken from free-text header only (no recognisable contig lengths)")
        o.inferred_build = inferred
        if declared_build and inferred and declared_build != inferred:
            o.error("BUILD_MISMATCH", f"Declared build {declared_build} does not match the file ({inferred})")
        effective_build = inferred or None
        if not inferred:
            o.warn("BUILD_UNVERIFIED", "Reference build could not be determined from the file" + (f"; declared as {declared_build}" if declared_build else ""))
            effective_build = declared_build

    try:
        first = True
        for ln_no, line in enumerate(iter_lines(path, max_bytes), start=1):
            if first:
                first = False
                if not line.startswith("##fileformat=VCFv"):
                    o.error("NOT_VCF", "First line must be ##fileformat=VCFv…", ln_no)
                    return o
                continue
            if line.startswith("##"):
                m = _CONTIG.match(line)
                if m:
                    kv = dict(p.split("=", 1) for p in m.group(1).split(",") if "=" in p)
                    if "ID" in kv and kv.get("length", "").isdigit():
                        contigs[norm_chrom(kv["ID"])] = int(kv["length"])
                elif line.startswith("##reference="):
                    ref_hint = _header_build_hint(line)
                continue
            if line.startswith("#CHROM"):
                cols = line.lstrip("#").split("\t")
                if cols[:8] != ["CHROM", "POS", "ID", "REF", "ALT", "QUAL", "FILTER", "INFO"]:
                    o.error("BAD_HEADER", "#CHROM header line does not have the 8 mandatory columns", ln_no)
                    return o
                saw_header_line = True
                if len(cols) < 10 or cols[8] != "FORMAT":
                    o.error("NO_SAMPLE", "VCF has no FORMAT/sample column; genotypes are required", ln_no)
                    return o
                samples = cols[9:]
                if len(samples) != 1:
                    o.error("MULTI_SAMPLE", f"VCF has {len(samples)} samples; exactly one is required so the file maps to a single participant", ln_no)
                    return o
                resolve_build()
                if o.errors:
                    return o
                continue
            if not saw_header_line:
                o.error("MISSING_HEADER", "Data record found before the #CHROM header line", ln_no)
                return o
            if not line.strip():
                continue
            f = line.split("\t")
            n += 1
            if len(f) != 10:
                o.error("MALFORMED_RECORD", f"Expected 10 tab-separated columns, found {len(f)}", ln_no)
                continue
            chrom, pos, _id, ref, alt, qual, filt, _info, fmt, sample = f
            if not chrom or not pos.isdigit() or int(pos) < 1:
                o.error("BAD_POS", "POS must be a positive integer", ln_no); continue
            if not _BASES.match(ref):
                o.error("BAD_REF", "REF must contain only A, C, G, T, N", ln_no); continue
            alts = alt.split(",")
            if alt != "." and not all(_ALT.match(a) for a in alts):
                o.error("BAD_ALT", "ALT contains invalid characters", ln_no); continue
            keys = fmt.split(":")
            if keys[0] != "GT":
                if gt_idx_ok:
                    o.error("NO_GT_FIELD", "FORMAT must start with GT for genotype records", ln_no)
                gt_idx_ok = False
                continue
            gt = sample.split(":")[0]
            if not _GT.match(gt):
                o.error("BAD_GT", f"Invalid genotype value '{gt[:20]}'", ln_no); continue
            idx = [a for a in re.split(r"[/|]", gt) if a != "."]
            n_alt = 0 if alt == "." else len(alts)
            if any(int(a) > n_alt for a in idx):
                o.error("GT_INDEX_OUT_OF_RANGE", "Genotype refers to an ALT allele that is not listed", ln_no); continue
            no_call = len(idx) < len(re.split(r"[/|]", gt))
            filtered = filt not in ("PASS", ".")
            n_nocall += no_call
            n_filtered += filtered
            if qual != ".":
                try:
                    qual_sum += float(qual); n_qual += 1
                except ValueError:
                    o.error("BAD_QUAL", "QUAL must be a number or '.'", ln_no)
            if effective_build == KB_BUILD:
                c = norm_chrom(chrom)
                for gene, positions in (kb_sites or {}).items():
                    if GENE_CHROM[gene] == c and int(pos) in positions:
                        sites[gene]["records_at_sites"] += 1
                        sites[gene]["no_call_at_sites"] += no_call
                        sites[gene]["filtered_at_sites"] += filtered
    except FileProblem as e:
        o.error(e.code, e.message)
        return o

    if not saw_header_line:
        o.error("MISSING_HEADER", "No #CHROM header line found")
        return o

    o.metrics = {
        "sample_id": samples[0] if samples else None, "n_records": n, "n_no_call": n_nocall, "n_filtered": n_filtered,
        "no_call_fraction": round(n_nocall / n, 4) if n else None, "filtered_fraction": round(n_filtered / n, 4) if n else None,
        "mean_qual": round(qual_sum / n_qual, 2) if n_qual else None, "contigs_with_length": len(contigs),
        "effective_build": effective_build, "kb_site_coverage": sites if effective_build == KB_BUILD else None,
    }
    if n == 0:
        o.warn("NO_RECORDS", "VCF contains no variant records")
    else:
        if n_nocall / n > NO_CALL_FRACTION_WARN:
            o.warn("NO_CALL_FRACTION_HIGH", f"{n_nocall}/{n} records are no-calls")
        if n_filtered / n > FILTERED_FRACTION_WARN:
            o.warn("FILTERED_FRACTION_HIGH", f"{n_filtered}/{n} records fail the FILTER column")
    covered = sum(s["records_at_sites"] for s in sites.values())
    if effective_build == KB_BUILD and kb_sites and covered == 0:
        o.warn("NO_KB_SITE_RECORDS", "No records at any CYP2C19/CYP2D6 knowledge-base site positions")

    o.interpretable = (not o.errors) and effective_build == KB_BUILD and covered > 0
    o.limitations += [
        "Sample name in the VCF is recorded but not verified against the participant; linkage rests on the file being attached to this genetic test.",
        "A site without a record is ambiguous in a VCF (reference genotype vs not assayed) unless the file is a reference-confirmed gVCF.",
        "CYP2D6 copy-number and structural variants cannot be assessed from a plain VCF; CYP2D6 stays unresolved without a copy-number-aware assay.",
    ]
    if effective_build and effective_build != KB_BUILD:
        o.limitations.append(f"Knowledge-base positions are {KB_BUILD}; this {effective_build} file is not eligible for interpretation until lifted over by a validated process.")
    if not effective_build:
        o.limitations.append("Reference build could not be verified; not eligible for interpretation.")
    return o
