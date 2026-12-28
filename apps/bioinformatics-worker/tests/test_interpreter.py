"""Interpreter tests. They use the real CPIC tables from database/reference (no hand-typed allele knowledge). The hand-checked
scenarios below were worked out from the CPIC allele definition table, not from the interpreter's output."""
import pathlib

import pytest

from pgx_worker.interpret import engine as ie, kb as ikb
from pgx_worker.synthetic import records_for_diplotype

ROOT = pathlib.Path(__file__).resolve().parents[3] / "database" / "reference" / "cpic" / "json"
KB = ikb.from_json_dir(ROOT / "CYP2C19", "CYP2C19", "10")
KB2D6 = ikb.from_json_dir(ROOT / "CYP2D6", "CYP2D6", "22")


def recs(tuples):
    out = {}
    for chrom, pos, ref, alt, gt, *rest in tuples:
        q, f, ps = (rest + ["60", "PASS", None])[:3]
        out.setdefault(pos, []).append(ie.VcfRecord(chrom, pos, ref, tuple(a for a in alt.split(",") if a != "."), gt, str(q), f, ps))
    return out


def full(a, b, **kw):
    return recs(records_for_diplotype(KB, a, b, **kw))


def col_pos(col):
    return KB.sites[col].position


# ---------- knowledge base ----------
def test_kb_is_usable_and_reference_allele_found_from_data():
    assert KB.usable, KB.problems
    assert KB.reference_allele == "*38" and len(KB.sites) == 43 and KB.non_assessable_cols == {44: "Structural Variation"}


def test_structural_alleles_are_never_callable():
    ex = KB.excluded_alleles()
    assert {"*36", "*37", "*42"} <= set(ex) and "*1" not in ex and "*38" not in ex


# ---------- hand-checked scenarios ----------
def test_all_variant_positions_at_reference_but_rs3758581_GG_is_star1_star1():
    # *1 is defined solely by 80161A>G (column 33); a sample homozygous G there and reference elsewhere is *1/*1.
    it = ie.interpret(KB, full("*1", "*1"))
    assert (it.status, it.diplotype, it.phenotype) == ("HIGH", "*1/*1", "CYP2C19 Normal Metabolizer")


def test_star2_heterozygote_with_phased_data_is_star1_star2_intermediate():
    it = ie.interpret(KB, full("*1", "*2", unphased=False))
    assert it.status == "HIGH" and it.diplotype == "*1/*2" and it.phenotype == "CYP2C19 Intermediate Metabolizer" and it.counts["phased"] is True


def test_same_genotypes_unphased_are_ambiguous_and_not_guessed():
    # Hand check: het at 12662A>G, 12802G>A and 19154G>A fits *1/*2, but also *2/*11 and *2/*35 (their definitions use R = A/G at those columns).
    it = ie.interpret(KB, full("*1", "*2"))
    assert it.status == "UNRESOLVED" and it.diplotype is None and it.phenotype is None
    assert it.reasons[0].startswith("AMBIGUOUS_DIPLOTYPE") and {"*1/*2", "*2/*11", "*2/*35"} <= set(it.candidates)


def test_phased_but_in_different_or_missing_phase_sets_is_treated_as_unphased():
    r = full("*1", "*2", unphased=False)
    p = col_pos(13)
    old = r[p][0]
    r[p] = [ie.VcfRecord(old.chrom, old.pos, old.ref, old.alts, old.gt, old.qual, old.filter, "2")]
    assert ie.interpret(KB, r).counts["phased"] is False
    r[p] = [ie.VcfRecord(old.chrom, old.pos, old.ref, old.alts, old.gt, old.qual, old.filter, None)]
    assert ie.interpret(KB, r).counts["phased"] is False


def test_phase_is_not_just_taken_at_face_value_trans_configuration():
    # *2 on haplotype 1 and *35 (12662A>G only) on haplotype 2, explicitly phased: must not be called *1/*2.
    it = ie.interpret(KB, full("*2", "*35", unphased=False))
    assert it.counts["phased"] and "*1/*2" not in it.candidates and "*2/*35" in it.candidates


def test_star2_homozygote_is_poor_metabolizer():
    it = ie.interpret(KB, full("*2", "*2"))
    assert it.diplotype == "*2/*2" and "Poor" in it.phenotype


def test_star17_with_star2_is_called_from_data():
    it = ie.interpret(KB, full("*2", "*17"))
    assert it.status == "HIGH" and {it.allele1, it.allele2} == {"*2", "*17"}


def test_no_site_may_be_guessed_missing_record_is_unresolved():
    it = ie.interpret(KB, full("*1", "*1", skip_cols=[28]))
    assert it.status == "UNRESOLVED" and it.phenotype is None and it.diplotype is None
    assert it.reasons[0].startswith("INCOMPLETE_EVIDENCE") and "19154G>A" in it.reasons[0]


def test_variant_only_vcf_is_unresolved_by_default_and_limited_when_operator_states_complete():
    only_variants = {p: r for p, r in full("*1", "*2", unphased=False).items() if r[0].gt != "0|0"}
    assert ie.interpret(KB, only_variants).status == "UNRESOLVED"
    it = ie.interpret(KB, only_variants, ie.REFERENCE_FOR_MISSING)
    assert it.status == "LIMITED" and it.diplotype == "*1/*2" and any(r.startswith("MISSING_SITES_ASSUMED_REFERENCE") for r in it.reasons)
    assert it.counts["sites_assumed_reference"] > 0


@pytest.mark.parametrize("mutate,code", [
    (lambda r: ie.VcfRecord(r.chrom, r.pos, r.ref, r.alts, "./.", r.qual, r.filter), "NO_CALL"),
    (lambda r: ie.VcfRecord(r.chrom, r.pos, r.ref, r.alts, r.gt, r.qual, "LowQual"), "FILTERED"),
    (lambda r: ie.VcfRecord(r.chrom, r.pos, "N" if r.ref != "N" else "A", r.alts, r.gt, r.qual, r.filter), "REF_MISMATCH"),
    (lambda r: ie.VcfRecord(r.chrom, r.pos, r.ref, r.alts, "0", r.qual, r.filter), "NOT_DIPLOID"),
    (lambda r: ie.VcfRecord(r.chrom, r.pos, r.ref, ("<DEL>",), "0/1", r.qual, r.filter), "UNSUPPORTED_ALT"),
])
def test_unusable_records_block_the_call(mutate, code):
    r = full("*1", "*1")
    p = col_pos(28)
    r[p] = [mutate(r[p][0])]
    it = ie.interpret(KB, r)
    assert it.status == "UNRESOLVED" and code in it.reasons[0] and it.phenotype is None


def test_duplicate_records_at_a_site_block_the_call():
    r = full("*1", "*1")
    p = col_pos(28)
    r[p] = r[p] * 2
    assert "MULTIPLE_RECORDS" in ie.interpret(KB, r).reasons[0]


def test_unlisted_alt_base_matches_no_allele_pair():
    r = full("*1", "*1")
    p = col_pos(28)  # 19154G>A in the table; give G>C instead
    r[p] = [ie.VcfRecord("10", p, "G", ("C",), "0/1", "60", "PASS")]
    it = ie.interpret(KB, r)
    assert it.status == "UNRESOLVED" and it.reasons[0].startswith("NO_MATCHING_ALLELE_PAIR")


def test_allele_without_function_entry_is_not_called():
    assert not KB.function["*43"]
    it = ie.interpret(KB, full("*1", "*43"))
    assert it.status == "UNRESOLVED" and it.phenotype is None and it.reasons[0].startswith("NO_TABLE_PHENOTYPE") and "*43" in it.reasons[0]


def test_file_qc_warnings_cap_confidence_at_limited():
    it = ie.interpret(KB, full("*1", "*1"), file_qc_status="LIMITED")
    assert it.status == "LIMITED" and it.diplotype == "*1/*1" and any(r.startswith("FILE_QC_LIMITED") for r in it.reasons)


def test_every_call_carries_limitations():
    it = ie.interpret(KB, full("*1", "*1"))
    assert any("Structural Variation" in x for x in it.limitations) and any("unphased" in x for x in it.limitations)


def test_unknown_policy_rejected():
    with pytest.raises(ValueError):
        ie.interpret(KB, full("*1", "*1"), "GUESS")


# ---------- CYP2D6 ----------
def test_cyp2d6_is_never_called_from_vcf():
    some = [(s.position, s) for s in list(KB2D6.sites.values())[:5]]
    r = recs([("22", pos, s.ref, s.alt, "0/1") for pos, s in some])
    it = ie.interpret_cyp2d6_report_only(KB2D6, r)
    assert it.status == "UNRESOLVED" and it.phenotype is None and it.diplotype is None and it.allele1 is None
    assert it.reasons[0].startswith("NO_COPY_NUMBER_EVIDENCE") and len(it.supporting) == 5


# ---------- property: exhaustive round trip over the knowledge base ----------
def _eligible():
    names = [a for a in KB.callable_alleles() if KB.function.get(a)]
    return [(a, b) for i, a in enumerate(names) for b in names[i:]]


@pytest.mark.parametrize("unphased", [True, False])
def test_round_trip_every_diplotype_in_the_table_never_returns_a_wrong_call(unphased):
    """Generate genotypes for every callable diplotype, interpret them, and check the truth is never contradicted.
    A call is allowed to be less specific than the truth (ambiguity); it must never be a different diplotype."""
    unique = same_pheno = unresolved = 0
    for a, b in _eligible():
        it = ie.interpret(KB, full(a, b, unphased=unphased))
        truth = KB.phenotype_for(a, b)
        assert f"{a}/{b}" in it.candidates or it.n_candidates > ie.MAX_LISTED, (a, b)
        if it.diplotype:
            unique += 1
            assert it.diplotype == truth[0] and it.phenotype == truth[1], (a, b, it.diplotype)
        elif it.status == "LIMITED":
            same_pheno += 1
            assert it.phenotype == truth[1], (a, b)  # the shared phenotype must equal the truth's
        else:
            unresolved += 1
            assert it.phenotype is None
    total = unique + same_pheno + unresolved
    assert total == len(_eligible())
    print(f"\n[{'unphased' if unphased else 'phased'}] round trip over {total} diplotypes: {unique} unique, {same_pheno} ambiguous-same-phenotype, {unresolved} unresolved")
    assert unique / total > 0.5  # sanity floor, not a scientific claim


# ---------- statistically phased data (population panels such as 1000 Genomes) ----------
def _phased_without_ps():
    r = full("*1", "*2", unphased=False)
    return {p: [ie.VcfRecord(x.chrom, x.pos, x.ref, x.alts, x.gt, x.qual, x.filter, None) for x in v] for p, v in r.items()}


def test_phase_without_ps_is_not_trusted_by_default():
    it = ie.interpret(KB, _phased_without_ps())
    assert it.counts["phased"] is False and it.status == "UNRESOLVED" and it.reasons[0].startswith("AMBIGUOUS_DIPLOTYPE")


def test_statistical_phasing_is_used_only_when_the_operator_accepts_it_and_caps_confidence():
    it = ie.interpret(KB, _phased_without_ps(), trust_statistical_phasing=True)
    assert it.diplotype == "*1/*2" and it.status == "LIMITED" and it.counts["statistical_phasing_used"] is True
    assert any(r.startswith("STATISTICAL_PHASING_ACCEPTED") for r in it.reasons) and any("statistically phased" in x for x in it.limitations)


def test_trusting_statistical_phasing_does_not_help_unphased_genotypes():
    it = ie.interpret(KB, full("*1", "*2"), trust_statistical_phasing=True)  # '/' genotypes
    assert it.counts["phased"] is False and it.status == "UNRESOLVED"


def test_a_real_phase_set_is_not_reported_as_statistical():
    it = ie.interpret(KB, full("*1", "*2", unphased=False), trust_statistical_phasing=True)
    assert it.status == "HIGH" and it.counts["statistical_phasing_used"] is False
