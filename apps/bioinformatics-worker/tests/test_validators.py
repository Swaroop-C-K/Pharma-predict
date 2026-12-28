import gzip
import pytest
from pgx_worker.synthetic import vcf_text, write_vcf
from pgx_worker.validation.vcf import validate_vcf
from pgx_worker.validation.fastq import validate_fastq
from pgx_worker.validation.fasta import validate_fasta
from pgx_worker.validation.report import validate_report

SITES = {"CYP2C19": {94781859, 94762706}, "CYP2D6": {42126611}}  # arbitrary positions for coverage tests
GOOD = [("10", 94781859, "G", "A", "0/1"), ("10", 94762706, "A", "G", "0/0"), ("22", 42126611, "C", "T", "1/1")]
codes = lambda o, k="errors": [i["code"] for i in getattr(o, k)]


def vcf(tmp_path, text, name="a.vcf", gz=False):
    return write_vcf(str(tmp_path / name), text, gz)


# ---------- VCF ----------
def test_valid_grch38_vcf_passes_and_is_interpretable(tmp_path):
    o = validate_vcf(vcf(tmp_path, vcf_text("GRCh38", GOOD)), "GRCh38", SITES)
    assert o.errors == [] and o.warnings == [] and o.qc_status == "PASSED"
    assert o.inferred_build == "GRCh38" and o.interpretable
    assert o.metrics["kb_site_coverage"]["CYP2C19"]["records_at_sites"] == 2
    assert o.metrics["kb_site_coverage"]["CYP2D6"]["records_at_sites"] == 1
    assert any("CYP2D6 copy-number" in l for l in o.limitations)  # always stated


def test_gzipped_and_chr_prefixed_contigs(tmp_path):
    o = validate_vcf(vcf(tmp_path, vcf_text("GRCh38", GOOD, chr_prefix=True), "a.vcf.gz", gz=True), None, SITES)
    assert o.errors == [] and o.inferred_build == "GRCh38"


def test_build_mismatch_is_rejected(tmp_path):
    o = validate_vcf(vcf(tmp_path, vcf_text("GRCh37", GOOD)), "GRCh38", SITES)
    assert "BUILD_MISMATCH" in codes(o) and o.qc_status == "REJECTED"


def test_grch37_file_is_valid_but_not_interpretable(tmp_path):
    o = validate_vcf(vcf(tmp_path, vcf_text("GRCh37", GOOD)), "GRCh37", SITES)
    assert o.errors == [] and not o.interpretable
    assert any("GRCh38" in l for l in o.limitations)


def test_unknown_build_warns_and_is_not_interpretable(tmp_path):
    o = validate_vcf(vcf(tmp_path, vcf_text(None, GOOD)), None, SITES)
    assert "BUILD_UNVERIFIED" in codes(o, "warnings") and o.qc_status == "LIMITED" and not o.interpretable


def test_conflicting_reference_text_and_contigs(tmp_path):
    t = vcf_text("GRCh38", GOOD, extra_header=["##reference=file:///data/hg19.fa"])
    assert "BUILD_AMBIGUOUS" in codes(validate_vcf(vcf(tmp_path, t), None, SITES))


@pytest.mark.parametrize("text,code", [
    ("not a vcf\n", "NOT_VCF"),
    ("##fileformat=VCFv4.2\n10\t1\t.\tA\tG\t.\t.\t.\tGT\t0/1\n", "MISSING_HEADER"),
    ("##fileformat=VCFv4.2\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\n", "NO_SAMPLE"),
])
def test_bad_headers(tmp_path, text, code):
    assert code in codes(validate_vcf(vcf(tmp_path, text), None, SITES))


def test_multi_sample_rejected(tmp_path):
    t = vcf_text("GRCh38", []).replace("SYN-0001", "S1\tS2")
    assert "MULTI_SAMPLE" in codes(validate_vcf(vcf(tmp_path, t), None, SITES))


@pytest.mark.parametrize("rec,code", [
    (("10", 100, "A", "G", "0/9"), "GT_INDEX_OUT_OF_RANGE"),
    (("10", 100, "A", "G", "banana"), "BAD_GT"),
    (("10", 100, "A", "Z!", "0/1"), "BAD_ALT"),
    (("10", 100, "XX", "G", "0/1"), "BAD_REF"),
    (("10", 100, "A", "G", "0/1", "high"), "BAD_QUAL"),
])
def test_bad_records_are_rejected(tmp_path, rec, code):
    assert code in codes(validate_vcf(vcf(tmp_path, vcf_text("GRCh38", [rec])), None, SITES))


def test_truncated_record_line(tmp_path):
    t = vcf_text("GRCh38", GOOD) + "10\t200\t.\tA\n"
    assert "MALFORMED_RECORD" in codes(validate_vcf(vcf(tmp_path, t), None, SITES))


def test_no_call_and_filter_fractions_warn(tmp_path):
    recs = [("10", 100 + i, "A", "G", "./.", 60, "LowQual") for i in range(10)]
    o = validate_vcf(vcf(tmp_path, vcf_text("GRCh38", recs)), None, SITES)
    assert {"NO_CALL_FRACTION_HIGH", "FILTERED_FRACTION_HIGH", "NO_KB_SITE_RECORDS"} <= set(codes(o, "warnings"))
    assert o.qc_status == "LIMITED" and not o.interpretable


def test_no_call_at_kb_site_is_counted(tmp_path):
    o = validate_vcf(vcf(tmp_path, vcf_text("GRCh38", [("10", 94781859, "G", "A", "./.")])), None, SITES)
    assert o.metrics["kb_site_coverage"]["CYP2C19"]["no_call_at_sites"] == 1


def test_truncated_gzip(tmp_path):
    p = tmp_path / "t.vcf.gz"
    data = gzip.compress(vcf_text("GRCh38", GOOD * 2000).encode())
    p.write_bytes(data[: len(data) // 2])
    assert "CORRUPT_OR_TRUNCATED_GZIP" in codes(validate_vcf(str(p), None, SITES))


def test_decompression_bomb_is_stopped(tmp_path):
    p = tmp_path / "bomb.vcf.gz"
    p.write_bytes(gzip.compress(b"##fileformat=VCFv4.2\n" + b"#" * (5 * 1024 * 1024) + b"\n"))
    assert "DECOMPRESSION_LIMIT" in codes(validate_vcf(str(p), None, SITES, max_bytes=1024 * 1024))


# ---------- FASTQ ----------
def fq(tmp_path, text, name="r.fastq"):
    p = tmp_path / name; p.write_text(text); return str(p)


def test_valid_fastq_metrics(tmp_path):
    o = validate_fastq(fq(tmp_path, "@r1\nACGTN\n+\nIIIII\n@r2\nGGCC\n+\n####\n"))
    assert o.errors == [] and o.metrics["n_reads"] == 2 and o.metrics["total_bases"] == 9
    assert o.metrics["gc_percent"] == round(100 * 6 / 8, 2)      # G,C,G,G,C,C of 8 non-N bases... computed from data
    assert not o.interpretable and any("no alignment" in l for l in o.limitations)


def test_low_quality_warns(tmp_path):
    o = validate_fastq(fq(tmp_path, "@r\nACGT\n+\n!!!!\n"))
    assert "LOW_MEAN_QUALITY" in codes(o, "warnings") and o.qc_status == "LIMITED"


@pytest.mark.parametrize("text,code", [
    ("@r1\nACGT\n+\nIII\n", "LENGTH_MISMATCH"),
    ("@r1\nACGT\n+\nIIII\n@r2\nACGT\n+\n", "TRUNCATED"),
    ("r1\nACGT\n+\nIIII\n", "BAD_HEADER"),
    ("@r1\nACXT\n+\nIIII\n", "BAD_BASES"),
    ("@r1\nACGT\n-\nIIII\n", "BAD_SEPARATOR"),
    ("", "EMPTY"),
])
def test_bad_fastq(tmp_path, text, code):
    assert code in codes(validate_fastq(fq(tmp_path, text)))


# ---------- FASTA ----------
def fa(tmp_path, text):
    p = tmp_path / "s.fasta"; p.write_text(text); return str(p)


def test_valid_fasta(tmp_path):
    o = validate_fasta(fa(tmp_path, ">seq1\nACGT\nACGT\n>seq2\nGGCC\n"))
    assert o.errors == [] and o.metrics["n_sequences"] == 2 and o.metrics["total_length"] == 12 and not o.interpretable
    assert any("not raw sequencing data" in l for l in o.limitations)


@pytest.mark.parametrize("text,code", [
    ("ACGT\n>seq\nACGT\n", "SEQUENCE_BEFORE_HEADER"),
    (">seq\n>seq2\nACGT\n", "EMPTY_SEQUENCE"),
    (">prot\nMKVLAAGIVGLLLAQ\n", "NON_NUCLEOTIDE"),
    ("", "EMPTY"),
])
def test_bad_fasta(tmp_path, text, code):
    assert code in codes(validate_fasta(fa(tmp_path, text)))


# ---------- Report ----------
def test_report_only_pdf_and_never_interpreted(tmp_path):
    p = tmp_path / "r.pdf"; p.write_bytes(b"%PDF-1.7 fake")
    o = validate_report(str(p))
    assert o.errors == [] and "NOT_PARSED" in codes(o, "warnings") and not o.interpretable
    q = tmp_path / "x.pdf"; q.write_bytes(b"hello")
    assert "NOT_PDF" in codes(validate_report(str(q)))
