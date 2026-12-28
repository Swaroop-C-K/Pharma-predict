"""Rule-based star-allele interpretation from VCF genotypes. Pure functions: no database, no files.

Rules (all deliberate, all reported back as limitations):
  * A site is "usable" only if the VCF has exactly one PASS diploid record at the CPIC position whose REF equals the
    knowledge-base reference base. No-calls, filtered records, REF mismatches and duplicate records make a site unusable.
  * A site with no record is unknown (a plain VCF cannot say "reference" from "not assayed"). The operator may state that
    the file lists every assessed site (policy REFERENCE_FOR_MISSING); the call is then capped at LIMITED.
  * Any unusable site means no star-allele call (UNRESOLVED). Nothing is guessed.
  * Phase is used only if every heterozygous site is phased in one shared phase set (PS); otherwise genotypes are unordered
    and all allele pairs consistent with them are enumerated. Exactly one pair is a call;
    several pairs are a call only if every pair gives the same table phenotype (diplotype then stays blank).
  * Alleles without a function entry, alleles that need structural evidence, and diplotypes missing from the table
    are never called.
  * CYP2D6 is never called from a plain VCF (copy number is required); observed variants are only reported.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field

from .kb import GeneKB, Site

UNKNOWN = "UNKNOWN"
REFERENCE_FOR_MISSING = "REFERENCE_FOR_MISSING"
POLICIES = (UNKNOWN, REFERENCE_FOR_MISSING)
_BASE = re.compile(r"^[ACGT]$")
_SPLIT = re.compile(r"[/|]")
MAX_LISTED = 25


@dataclass(frozen=True)
class VcfRecord:
    chrom: str
    pos: int
    ref: str
    alts: tuple[str, ...]
    gt: str
    qual: str
    filter: str
    ps: str | None = None   # FORMAT/PS phase-set id, if present


@dataclass
class SiteObs:
    site: Site
    status: str                       # OK | MISSING | MISSING_ASSUMED_REF | NO_CALL | FILTERED | REF_MISMATCH | MULTIPLE_RECORDS | NOT_DIPLOID | UNSUPPORTED_ALT
    bases: tuple[str, str] | None = None
    genotype: str | None = None
    phased: bool = False
    ps: str | None = None

    @property
    def usable(self) -> bool:
        return self.status in ("OK", "MISSING_ASSUMED_REF")


@dataclass
class Interpretation:
    gene: str
    status: str                       # HIGH | LIMITED | UNRESOLVED
    allele1: str | None = None
    allele2: str | None = None
    diplotype: str | None = None
    phenotype: str | None = None
    activity_score: str | None = None
    reasons: list[str] = field(default_factory=list)       # why the call is limited/unresolved (machine-readable codes + text)
    limitations: list[str] = field(default_factory=list)
    candidates: list[str] = field(default_factory=list)
    n_candidates: int = 0
    supporting: list[dict] = field(default_factory=list)
    counts: dict = field(default_factory=dict)


def observe(kb: GeneKB, records_by_pos: dict[int, list[VcfRecord]], policy: str) -> dict[int, SiteObs]:
    out: dict[int, SiteObs] = {}
    for col, site in kb.sites.items():
        recs = records_by_pos.get(site.position, [])
        if not recs:
            if policy == REFERENCE_FOR_MISSING:
                out[col] = SiteObs(site, "MISSING_ASSUMED_REF", (site.ref, site.ref), "assumed ref")
            else:
                out[col] = SiteObs(site, "MISSING")
            continue
        if len(recs) > 1:
            out[col] = SiteObs(site, "MULTIPLE_RECORDS"); continue
        r = recs[0]
        if r.ref.upper() != site.ref:
            out[col] = SiteObs(site, "REF_MISMATCH", genotype=r.gt); continue
        parts = _SPLIT.split(r.gt)
        if len(parts) != 2:
            out[col] = SiteObs(site, "NOT_DIPLOID", genotype=r.gt); continue
        if "." in parts:
            out[col] = SiteObs(site, "NO_CALL", genotype=r.gt); continue
        if r.filter not in ("PASS", "."):
            out[col] = SiteObs(site, "FILTERED", genotype=r.gt); continue
        alleles = (r.ref.upper(),) + tuple(a.upper() for a in r.alts)
        try:
            bases = tuple(alleles[int(p)] for p in parts)
        except (ValueError, IndexError):
            out[col] = SiteObs(site, "UNSUPPORTED_ALT", genotype=r.gt); continue
        if not all(_BASE.match(b) for b in bases):
            out[col] = SiteObs(site, "UNSUPPORTED_ALT", genotype=r.gt); continue
        out[col] = SiteObs(site, "OK", bases, r.gt, "|" in r.gt, r.ps)  # type: ignore[arg-type]
    return out


def is_phased(obs: dict[int, SiteObs], trust_statistical: bool = False) -> bool:
    """Haplotype order may be used only if every heterozygous usable site is phased ('|') in one shared phase set (FORMAT/PS).
    trust_statistical: the operator states the whole file was statistically phased (e.g. population panels such as 1000 Genomes),
    so '|' alone is accepted without a PS tag; interpret() then caps confidence at LIMITED.
    With at most one heterozygous site there is nothing to order, which is the same as unphased."""
    het = [o for o in obs.values() if o.status == "OK" and o.bases[0] != o.bases[1]]  # type: ignore[index]
    if len(het) < 2:
        return False
    if trust_statistical:
        return all(o.phased for o in het)
    return all(o.phased and o.ps for o in het) and len({o.ps for o in het}) == 1


def candidate_pairs(kb: GeneKB, obs: dict[int, SiteObs], phased: bool = False) -> list[tuple[str, str]]:
    names = kb.callable_alleles()
    cols = [c for c, o in obs.items() if o.usable]
    sets = {a: {c: kb.base_set(a, c) for c in cols} for a in names}
    found = []
    for i, a in enumerate(names):
        for b in names[i:]:
            if phased:  # haplotype 1 must be one allele and haplotype 2 the other, consistently across all sites
                fwd = all(obs[c].bases[0] in sets[a][c] and obs[c].bases[1] in sets[b][c] for c in cols)  # type: ignore[index]
                rev = all(obs[c].bases[0] in sets[b][c] and obs[c].bases[1] in sets[a][c] for c in cols)  # type: ignore[index]
                ok = fwd or rev
            else:
                ok = all((obs[c].bases[0] in sets[a][c] and obs[c].bases[1] in sets[b][c]) or (obs[c].bases[1] in sets[a][c] and obs[c].bases[0] in sets[b][c]) for c in cols)  # type: ignore[index]
            if ok:
                found.append((a, b))
    return found


def _supporting(obs: dict[int, SiteObs]) -> list[dict]:
    rows = []
    for col in sorted(obs):
        o = obs[col]
        row = {"col": col, "variant": o.site.name, "rsid": o.site.rsid, "grch38_position": o.site.position, "status": o.status}
        if o.status == "OK":
            row["observed_bases"] = list(o.bases)  # type: ignore[arg-type]
            row["genotype"] = o.genotype
        rows.append(row)
    return rows


def _common_limitations(kb: GeneKB) -> list[str]:
    lim = [
        "Only the variant positions defined in the CPIC allele definition table are examined; a novel or unlisted variant elsewhere in the gene cannot be excluded.",
    ]
    if kb.non_assessable_cols:
        lim.append("Not assessable from a plain VCF: " + ", ".join(sorted(kb.non_assessable_cols.values())) + ".")
    ex = kb.excluded_alleles()
    if ex:
        lim.append(f"{len(ex)} allele(s) ({', '.join(sorted(ex))}) need structural evidence and are never called from a VCF; carriers of these cannot be distinguished here.")
    return lim


def interpret_cyp2d6_report_only(kb: GeneKB, records_by_pos: dict[int, list[VcfRecord]]) -> Interpretation:
    obs = observe(kb, records_by_pos, UNKNOWN)
    it = Interpretation(kb.gene, "UNRESOLVED")
    it.reasons = ["NO_COPY_NUMBER_EVIDENCE: CYP2D6 phenotype needs copy-number/structural evidence (e.g. *5 deletion, duplications, hybrids) that a plain VCF cannot provide; observed variants are reported only."]
    it.limitations = _common_limitations(kb) + ["No star allele, diplotype or phenotype is reported for CYP2D6."]
    it.supporting = [s for s in _supporting(obs) if s["status"] == "OK"]
    it.counts = {"sites_in_kb": len(kb.sites), "sites_with_genotype": sum(o.status == "OK" for o in obs.values())}
    return it


def interpret(kb: GeneKB, records_by_pos: dict[int, list[VcfRecord]], policy: str = UNKNOWN, file_qc_status: str = "PASSED",
              trust_statistical_phasing: bool = False) -> Interpretation:
    if policy not in POLICIES:
        raise ValueError(f"unknown policy {policy}")
    it = Interpretation(kb.gene, "UNRESOLVED")
    it.limitations = _common_limitations(kb)
    if not kb.usable:
        it.reasons = ["KNOWLEDGE_BASE_UNUSABLE: " + "; ".join(kb.problems)]
        return it
    obs = observe(kb, records_by_pos, policy)
    it.supporting = _supporting(obs)
    unusable = [o for o in obs.values() if not o.usable]
    assumed = [o for o in obs.values() if o.status == "MISSING_ASSUMED_REF"]
    it.counts = {"sites_in_kb": len(obs), "sites_usable": len(obs) - len(unusable), "sites_unusable": len(unusable), "sites_assumed_reference": len(assumed)}
    phased = is_phased(obs, trust_statistical_phasing)
    statistical = phased and not is_phased(obs, False)
    it.counts["phased"] = phased
    it.counts["statistical_phasing_used"] = statistical
    it.limitations.append("Genotypes are statistically phased (no phase-set tag); the operator accepted this, haplotype order is enforced but phase errors are possible." if statistical else
                          "Genotypes are phased in a single phase set; haplotype order is enforced." if phased else
                          "Genotypes are treated as unphased; allele pairs consistent with them are enumerated and ambiguity is reported, not resolved.")
    pairs = candidate_pairs(kb, obs, phased)
    it.n_candidates = len(pairs)
    it.candidates = [f"{a}/{b}" for a, b in pairs[:MAX_LISTED]]

    if unusable:
        by = {}
        for o in unusable:
            by.setdefault(o.status, []).append(o.site.name)
        detail = "; ".join(f"{s}: {', '.join(v[:6])}{' …' if len(v) > 6 else ''}" for s, v in sorted(by.items()))
        it.reasons.append(f"INCOMPLETE_EVIDENCE: {len(unusable)} of {len(obs)} sites have no usable genotype ({detail}).")
        return it
    if not pairs:
        it.reasons.append("NO_MATCHING_ALLELE_PAIR: the observed genotypes are not explained by any allele pair in the knowledge base (possible novel or unlisted variant, or a structural allele).")
        return it

    resolved = []
    for a, b in pairs:
        problems = [x for x in (a, b) if not kb.function.get(x)]
        hit = kb.phenotype_for(a, b)
        resolved.append((a, b, problems, hit))
    bad = [r for r in resolved if r[2] or not r[3]]
    if bad:
        a, b, problems, _ = bad[0]
        why = f"allele(s) {', '.join(problems)} have no entry in the CPIC function table" if problems else f"diplotype {a}/{b} is not in the CPIC diplotype table"
        it.reasons.append(f"NO_TABLE_PHENOTYPE: {why}" + (f" (and {len(bad) - 1} other candidate pair(s))" if len(bad) > 1 else "") + ".")
        return it

    cap_limited = bool(assumed) or file_qc_status != "PASSED" or statistical
    if statistical:
        it.reasons.append("STATISTICAL_PHASING_ACCEPTED: haplotype order comes from population (statistical) phasing, not from the sample's own reads; confidence is capped at LIMITED.")
    if assumed:
        it.reasons.append(f"MISSING_SITES_ASSUMED_REFERENCE: {len(assumed)} site(s) had no VCF record and were treated as reference because the operator stated the file lists every assessed site.")
        it.limitations.append("Reference genotypes were assumed at sites without a VCF record; a not-assayed site would be indistinguishable from reference.")
    if file_qc_status != "PASSED":
        it.reasons.append(f"FILE_QC_{file_qc_status}: the upload's QC raised warnings; confidence is capped at LIMITED.")

    phenos = {r[3][1] for r in resolved}
    if len(resolved) == 1:
        a, b, _, (dip, pheno, score) = resolved[0]
        it.allele1, it.allele2, it.diplotype, it.phenotype, it.activity_score = a, b, dip, pheno, score
        it.status = "LIMITED" if cap_limited else "HIGH"
        return it
    if len(phenos) == 1:
        it.phenotype = next(iter(phenos))
        it.reasons.append(f"AMBIGUOUS_DIPLOTYPE: {len(resolved)} allele pairs fit the genotypes but all give the same table phenotype; no diplotype is reported.")
        it.status = "LIMITED"
        return it
    it.reasons.append(f"AMBIGUOUS_DIPLOTYPE: {len(resolved)} allele pairs fit the genotypes and they give different phenotypes.")
    return it
