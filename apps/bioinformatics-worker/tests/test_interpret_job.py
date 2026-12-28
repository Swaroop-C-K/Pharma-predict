"""VCF_INTERPRET job against the dev Postgres. Throwaway rows use the TESTI- prefix and are removed afterwards."""
import hashlib
import json
import pathlib
import uuid

import pytest

psycopg = pytest.importorskip("psycopg")
from pgx_worker import jobs
from pgx_worker.interpret import engine as ie, kb as ikb
from pgx_worker.storage import Storage
from pgx_worker.synthetic import records_for_diplotype, vcf_text

try:
    CONN = jobs.connect()
except Exception:  # pragma: no cover
    pytest.skip("database not reachable", allow_module_level=True)

ROOT = pathlib.Path(__file__).resolve().parents[3] / "database" / "reference" / "cpic" / "json"
KB = ikb.from_json_dir(ROOT / "CYP2C19", "CYP2C19", "10")
KB2D6 = ikb.from_json_dir(ROOT / "CYP2D6", "CYP2D6", "22")
RUN = uuid.uuid4().hex[:8].upper()


@pytest.fixture()
def env(tmp_path):
    storage = Storage(str(tmp_path / "store"))
    ds, part = uuid.uuid4(), uuid.uuid4()
    made = {"jobs": [], "files": [], "tests": []}
    CONN.execute("INSERT INTO data_sources (id, source_name, is_synthetic) VALUES (%s,'TESTI',true)", (ds,))
    CONN.execute("INSERT INTO participants (id, study_code, participant_code, is_synthetic, data_source_id) VALUES (%s,%s,'P1',true,%s)", (part, f"TESTI-{RUN}", ds))
    CONN.execute("INSERT INTO consent_records (id, participant_id, consent_version, consent_text_hash, consent_status, consent_timestamp) VALUES (%s,%s,'SYNTHETIC-1.0','x','GIVEN',now() - interval '1 hour')",
                 (uuid.uuid4(), part))

    def add_validated(text: str):
        """Uploads a VCF and runs the real validation job so interpretation sees a genuine FILE_VALIDATION result."""
        content = text.encode()
        tid, fid, jid = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
        CONN.execute("INSERT INTO genetic_tests (id, participant_id, test_type, reference_genome, source_id) VALUES (%s,%s,'VCF','GRCh38',%s)", (tid, part, ds))
        key = f"quarantine/{fid}"
        p = storage.resolve(key); p.parent.mkdir(parents=True, exist_ok=True); p.write_bytes(content)
        CONN.execute("INSERT INTO sequence_files (id, genetic_test_id, file_format, storage_object_key, original_filename, file_size_bytes, sha256_checksum, upload_status) "
                     "VALUES (%s,%s,'VCF',%s,'x',%s,%s,'VALIDATING')", (fid, tid, key, len(content), hashlib.sha256(content).hexdigest()))
        CONN.execute("INSERT INTO analysis_jobs (id, job_type, input_refs, pipeline_name, pipeline_version, status) VALUES (%s,'FILE_VALIDATE',%s,'file-validation','0.1.0','QUEUED')",
                     (jid, json.dumps({"fileId": str(fid)})))
        made["jobs"].append(jid); made["files"].append(fid); made["tests"].append(tid)
        while jobs.process_one(CONN, storage):
            pass
        return fid, tid

    def interpret(fid, **refs):
        jid = uuid.uuid4()
        CONN.execute("INSERT INTO analysis_jobs (id, job_type, input_refs, pipeline_name, pipeline_version, status) VALUES (%s,'VCF_INTERPRET',%s,'vcf-star-allele-interpretation','0.1.0','QUEUED')",
                     (jid, json.dumps({"fileId": str(fid), **refs})))
        made["jobs"].append(jid)
        while jobs.process_one(CONN, storage):
            pass
        return CONN.execute("SELECT * FROM analysis_jobs WHERE id=%s", (jid,)).fetchone()

    yield add_validated, interpret
    CONN.execute("DELETE FROM analysis_jobs WHERE id = ANY(%s)", (made["jobs"],))
    CONN.execute("DELETE FROM sequence_files WHERE id = ANY(%s)", (made["files"],))
    CONN.execute("DELETE FROM genetic_tests WHERE id = ANY(%s)", (made["tests"],))  # cascades to variants and interpretations
    CONN.execute("DELETE FROM consent_records WHERE participant_id=%s", (part,))
    CONN.execute("DELETE FROM participants WHERE id=%s", (part,))
    CONN.execute("DELETE FROM data_sources WHERE id=%s", (ds,))


def interps(tid):
    return {r["symbol"]: r for r in CONN.execute(
        "SELECT g.symbol, i.* FROM genetic_interpretations i JOIN genes g ON g.id=i.gene_id WHERE i.genetic_test_id=%s", (tid,))}


def vcf(a, b, unphased=False, skip=()):
    recs = records_for_diplotype(KB, a, b, skip_cols=skip, unphased=unphased)
    d2d6 = [(KB2D6.chrom, s.position, s.ref, s.alt, "0/1") for s in list(KB2D6.sites.values())[:3]]
    return vcf_text("GRCh38", recs + d2d6)


def test_validated_phased_vcf_is_interpreted_and_provenance_stored(env):
    add, interpret = env
    fid, tid = add(vcf("*1", "*2"))
    job = interpret(fid)
    assert job["status"] == "SUCCEEDED"
    r = interps(tid)
    c = r["CYP2C19"]
    assert (c["confidence_status"], c["diplotype"], c["phenotype"]) == ("HIGH", "*1/*2", "CYP2C19 Intermediate Metabolizer")
    assert c["interpretation_method"].startswith("vcf-star-allele-interpretation/") and c["knowledge_base_version"] and "Limitation:" in c["limitations"]
    d = r["CYP2D6"]
    assert d["confidence_status"] == "UNRESOLVED" and d["phenotype"] is None and d["diplotype"] is None and "NO_COPY_NUMBER_EVIDENCE" in d["limitations"]
    assert CONN.execute("SELECT count(*) AS n FROM genetic_variants WHERE genetic_test_id=%s", (tid,)).fetchone()["n"] >= len(KB.sites)
    res = CONN.execute("SELECT result FROM analysis_results WHERE job_id=%s", (job["id"],)).fetchone()["result"]
    for k in ["input_checksum_sha256", "pipeline", "method", "knowledge_base", "missing_site_policy", "genes", "tools", "processed_at", "participant_code"]:
        assert k in res, k
    assert job["reference_data_versions"]["kb_sources"]


def test_rerun_replaces_instead_of_duplicating(env):
    add, interpret = env
    fid, tid = add(vcf("*1", "*1"))
    interpret(fid); interpret(fid)
    assert CONN.execute("SELECT count(*) AS n FROM genetic_interpretations WHERE genetic_test_id=%s", (tid,)).fetchone()["n"] == 2
    n1 = CONN.execute("SELECT count(*) AS n FROM genetic_variants WHERE genetic_test_id=%s", (tid,)).fetchone()["n"]
    interpret(fid)
    assert CONN.execute("SELECT count(*) AS n FROM genetic_variants WHERE genetic_test_id=%s", (tid,)).fetchone()["n"] == n1


def test_variants_only_file_is_unresolved_unless_operator_states_completeness(env):
    add, interpret = env
    only_variants = "\n".join(l for l in vcf("*1", "*2").splitlines() if "\t0|0:" not in l)
    fid, tid = add(only_variants + "\n")
    interpret(fid)
    assert interps(tid)["CYP2C19"]["confidence_status"] == "UNRESOLVED"
    interpret(fid, missingSitePolicy=ie.REFERENCE_FOR_MISSING)
    c = interps(tid)["CYP2C19"]
    assert c["confidence_status"] == "LIMITED" and c["diplotype"] == "*1/*2"


def test_withdrawn_consent_blocks_interpretation(env):
    add, interpret = env
    fid, tid = add(vcf("*1", "*1"))
    CONN.execute("INSERT INTO consent_records (id, participant_id, consent_version, consent_text_hash, consent_status, consent_timestamp) "
                 "SELECT %s, t.participant_id, 'SYNTHETIC-1.0','x','WITHDRAWN', now() FROM genetic_tests t WHERE t.id=%s", (uuid.uuid4(), tid))
    job = interpret(fid)
    assert job["status"] == "FAILED" and job["error_code"] == "CONSENT_NOT_GIVEN" and not interps(tid)


def test_unvalidated_or_rejected_file_is_not_interpreted(env):
    add, interpret = env
    fid, tid = add(vcf_text("GRCh37", records_for_diplotype(KB, "*1", "*1")))  # build mismatch: declared GRCh38 -> rejected
    job = interpret(fid)
    assert job["status"] == "FAILED" and job["error_code"] == "FILE_NOT_VALIDATED" and not interps(tid)


def test_bad_policy_is_refused(env):
    add, interpret = env
    fid, tid = add(vcf("*1", "*1"))
    job = interpret(fid, missingSitePolicy="GUESS")
    assert job["status"] == "FAILED" and job["error_code"] == "BAD_POLICY"


def test_database_kb_reproduces_seeded_synthetic_diplotypes():
    """The seeded cohort's generator truth must be recoverable by the interpreter from the DB-loaded tables."""
    dbkb = ikb.from_db(CONN, "CYP2C19", "10")
    assert dbkb.usable, dbkb.problems
    rows = CONN.execute("SELECT DISTINCT i.star_allele_1 AS a, i.star_allele_2 AS b, i.diplotype FROM genetic_interpretations i JOIN genes g ON g.id=i.gene_id "
                        "WHERE g.symbol='CYP2C19' AND i.interpretation_method LIKE 'SYNTHETIC_ASSIGNED%%' AND i.diplotype IS NOT NULL").fetchall()
    if not rows:
        pytest.skip("seeded synthetic cohort not present")
    for r in rows:
        recs = {}
        for t in records_for_diplotype(dbkb, r["a"], r["b"], unphased=False):
            recs.setdefault(t[1], []).append(ie.VcfRecord(t[0], t[1], t[2], tuple(t[3].split(",")), t[4], "60", "PASS", t[7]))
        it = ie.interpret(dbkb, recs)
        assert it.diplotype == r["diplotype"] and it.status == "HIGH", (r, it.reasons)
