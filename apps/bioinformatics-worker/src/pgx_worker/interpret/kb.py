"""Knowledge-base view used by the interpreter. Built either from the Postgres kb_* tables (worker) or from the CPIC JSON
files (tests). Nothing here is hand-written allele knowledge: every definition, function and phenotype comes from the
imported CPIC/PharmVar tables."""
from __future__ import annotations

import json
import pathlib
import re
from dataclasses import dataclass, field

IUPAC = {
    "A": "A", "C": "C", "G": "G", "T": "T", "R": "AG", "Y": "CT", "S": "CG", "W": "AT", "K": "GT", "M": "AC",
    "B": "CGT", "D": "AGT", "H": "ACT", "V": "ACG", "N": "ACGT",
}
_SNV = re.compile(r"^g\.(\d+)([ACGT])>([ACGT])$")


@dataclass(frozen=True)
class Site:
    col: int
    name: str
    position: int
    ref: str
    alt: str
    rsid: str | None


@dataclass
class GeneKB:
    gene: str
    chrom: str
    source_version: str
    source_id: str | None
    sites: dict[int, Site]                    # assessable single-nucleotide sites, by CPIC column
    non_assessable_cols: dict[int, str]       # column -> name (no GRCh38 SNV position, e.g. "Structural Variation")
    reference_allele: str | None              # the allele whose definition covers every assessable column
    alleles: dict[str, dict[int, str]]        # allele -> {col: IUPAC base}
    function: dict[str, str | None]           # allele -> clinical function (None = no entry in the function table)
    evidence: dict[str, str | None] = field(default_factory=dict)
    diplotypes: dict[str, tuple[str, str | None]] = field(default_factory=dict)  # "*1/*2" -> (phenotype, activity score)
    problems: list[str] = field(default_factory=list)

    # ----- derived -----
    def base_set(self, allele: str, col: int) -> frozenset[str]:
        d = self.alleles[allele]
        code = d.get(col) or self.alleles[self.reference_allele][col]
        return frozenset(IUPAC.get(code, ""))

    def excluded_alleles(self) -> dict[str, str]:
        """Alleles that cannot be told apart from SNV genotypes, with the reason. They are never called."""
        out: dict[str, str] = {}
        for a, d in self.alleles.items():
            if a == self.reference_allele:
                continue
            if any(c in self.non_assessable_cols for c in d):
                out[a] = "defined by a structural/non-SNV change that a plain VCF cannot show"
            elif not any(c in d and self.base_set(a, c) != self.base_set(self.reference_allele, c) for c in self.sites):
                out[a] = "has no SNV that distinguishes it from the reference sequence (structural or non-SNV change)"
        return out

    def callable_alleles(self) -> list[str]:
        ex = self.excluded_alleles()
        return [a for a in self.alleles if a not in ex]

    def phenotype_for(self, a: str, b: str) -> tuple[str, str, str | None] | None:
        """(diplotype string as written in the table, phenotype, activity score) or None if the table has no entry."""
        for key in (f"{a}/{b}", f"{b}/{a}"):
            if key in self.diplotypes:
                return key, *self.diplotypes[key]
        return None

    @property
    def usable(self) -> bool:
        return not self.problems


def _build(gene, chrom, version, source_id, variants, alleles_in, function_in, evidence_in, diplo_in) -> GeneKB:
    sites: dict[int, Site] = {}
    non: dict[int, str] = {}
    for v in variants:
        m = _SNV.match(v.get("grch38_position") or "")
        if m:
            sites[v["col"]] = Site(v["col"], v["name"], int(m.group(1)), m.group(2), m.group(3), v.get("rsid"))
        else:
            non[v["col"]] = v["name"]
    alleles = {a: {int(c): b for c, b in d.items()} for a, d in alleles_in.items()}
    problems: list[str] = []
    full = [a for a, d in alleles.items() if all(c in d for c in sites)]
    ref_allele = full[0] if len(full) == 1 else None
    if ref_allele is None:
        problems.append(f"expected exactly one reference-sequence allele covering all {len(sites)} sites, found {len(full)}")
    else:  # consistency: the reference allele's bases must agree with the genome reference base in the position string
        for c, s in sites.items():
            if alleles[ref_allele].get(c) != s.ref:
                problems.append(f"reference allele {ref_allele} base at column {c} disagrees with the GRCh38 reference base")
    return GeneKB(gene, chrom, version, source_id, sites, non, ref_allele, alleles, function_in, evidence_in, diplo_in, problems)


def from_db(conn, gene: str, chrom: str) -> GeneKB:
    src = conn.execute(
        "SELECT ks.id, ks.version FROM kb_sources ks WHERE ks.id = ("
        " SELECT a.source_id FROM kb_alleles a JOIN genes g ON g.id=a.gene_id WHERE g.symbol=%s ORDER BY (SELECT imported_at FROM kb_sources s WHERE s.id=a.source_id) DESC LIMIT 1)",
        (gene,)).fetchone()
    if not src:
        return GeneKB(gene, chrom, "", None, {}, {}, None, {}, {}, problems=["no knowledge base is loaded for this gene"])
    sid = src["id"]
    gid = conn.execute("SELECT id FROM genes WHERE symbol=%s", (gene,)).fetchone()["id"]
    variants = [{"col": r["col"], "name": r["name"], "grch38_position": r["grch38_position"], "rsid": r["rsid"]}
                for r in conn.execute("SELECT col, name, grch38_position, rsid FROM kb_variant_sites WHERE gene_id=%s AND source_id=%s ORDER BY col", (gid, sid))]
    rows = conn.execute("SELECT allele, clinical_function, evidence_strength, definition FROM kb_alleles WHERE gene_id=%s AND source_id=%s", (gid, sid)).fetchall()
    diplo = {r["diplotype"]: (r["phenotype"], r["activity_score"]) for r in conn.execute(
        "SELECT diplotype, phenotype, activity_score FROM kb_diplotype_phenotypes WHERE gene_id=%s AND source_id=%s", (gid, sid))}
    return _build(gene, chrom, src["version"], str(sid), variants, {r["allele"]: r["definition"] for r in rows},
                  {r["allele"]: r["clinical_function"] for r in rows}, {r["allele"]: r["evidence_strength"] for r in rows}, diplo)


def from_json_dir(directory: str | pathlib.Path, gene: str, chrom: str) -> GeneKB:
    d = pathlib.Path(directory)
    defs = json.loads((d / "allele_definitions.json").read_text())
    func = {r["allele"]: r for r in json.loads((d / "allele_function.json").read_text())}
    diplo = {r["diplotype"]: (r["phenotype"], r["activity_score"]) for r in json.loads((d / "diplotype_phenotype.json").read_text())}
    names = [a["allele"] for a in defs["alleles"]]
    return _build(gene, chrom, "json", None, defs["variants"], {a["allele"]: a["definition"] for a in defs["alleles"]},
                  {n: (func[n]["clinical_function"] if n in func else None) for n in names},
                  {n: (func[n]["strength_of_evidence"] if n in func else None) for n in names}, diplo)
