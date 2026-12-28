import gzip

from pgx_worker.public_data import g1k


def make(tmp_path, rows):
    p = tmp_path / "s.vcf.gz"
    with gzip.open(p, "wt") as f:
        f.write("##fileformat=VCFv4.2\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tA\tB\n")
        for r in rows:
            f.write("\t".join(r) + "\n")
    return str(p)


WANT = {("chr10", 100): "G", ("chr10", 200): "A", ("chr22", 50): "C"}


def test_keeps_only_cpic_positions_and_snvs_with_matching_ref(tmp_path):
    p = make(tmp_path, [("chr10", "100", ".", "G", "A", ".", ".", ".", "GT:AB", "0|1:x", "1|1:y"), ("chr10", "150", ".", "G", "A", ".", ".", ".", "GT", "0|1", "0|0"),
                        ("chr10", "200", ".", "AT", "A", ".", ".", ".", "GT", "0|1", "0|0"), ("chr22", "50", ".", "T", "G", ".", ".", ".", "GT", "0|1", "0|0")])
    s = g1k.read_slice(p, WANT)
    assert [(m.chrom, m.pos) for m in s.records] == [("chr10", 100)]
    assert s.records[0].gts == ["0|1", "1|1"] and s.stats["skipped_non_snv_at_cpic_position"] == 1 and s.stats["skipped_ref_mismatch"] == 1


def test_split_multiallelic_records_are_merged_into_one(tmp_path):
    p = make(tmp_path, [("chr22", "50", ".", "C", "A", ".", ".", ".", "GT", "0|1", "0|0"), ("chr22", "50", ".", "C", "T", ".", ".", ".", "GT", "0|0", "1|0")])
    s = g1k.read_slice(p, WANT)
    m = s.records[0]
    assert m.alts == ["A", "T"] and m.gts == ["0|1", "2|0"] and s.stats["multiallelic_merged"] == 1


def test_contradictory_haplotype_becomes_no_call():
    assert g1k._combine(["0|1", "0|1"]) == "0|."     # same haplotype carries both alts
    assert g1k._combine(["1|0", "0|1"]) == "1|2"


def test_missing_half_is_never_invented():
    assert g1k._combine([".|0", "0|1"]) == ".|2"


def test_single_sample_vcf_is_valid_for_the_worker_validator(tmp_path):
    from pgx_worker.validation.vcf import validate_vcf
    p = make(tmp_path, [("chr10", "100", ".", "G", "A", ".", ".", ".", "GT", "0|1", "1|1")])
    s = g1k.read_slice(p, WANT)
    out = tmp_path / "A.vcf"; out.write_text(g1k.sample_vcf("A", s.records, 0, "test"))
    o = validate_vcf(str(out), "GRCh38", {"CYP2C19": {100}})
    assert not o.errors and o.inferred_build == "GRCh38"


def test_allele_frequency_counts_alleles_not_people(tmp_path):
    p = make(tmp_path, [("chr10", "100", ".", "G", "A", ".", ".", ".", "GT", "0|1", "1|1")])
    m = g1k.read_slice(p, WANT).records[0]
    assert g1k.allele_frequency(m) == ([3], 4)
