"""Integration test against the dev Postgres. Creates throwaway rows (prefix TESTW-) and removes them afterwards."""
import json
import uuid
import pathlib
import pytest

psycopg = pytest.importorskip("psycopg")
from pgx_worker import jobs
from pgx_worker.config import DATABASE_URL
from pgx_worker.storage import Storage
from pgx_worker.synthetic import vcf_text

try:
    CONN = jobs.connect()
except Exception:  # pragma: no cover
    pytest.skip("database not reachable", allow_module_level=True)

RUN = uuid.uuid4().hex[:8].upper()
GOOD = [("10", 94781859, "G", "A", "0/1")]


@pytest.fixture()
def env(tmp_path):
    import hashlib
    storage = Storage(str(tmp_path / "store"))
    ds = uuid.uuid4(); part = uuid.uuid4(); made = {"files": [], "tests": [], "jobs": []}
    CONN.execute("INSERT INTO data_sources (id, source_name, is_synthetic) VALUES (%s,'TESTW',true)", (ds,))
    CONN.execute("INSERT INTO participants (id, study_code, participant_code, is_synthetic, data_source_id) VALUES (%s,%s,'P1',true,%s)", (part, f"TESTW-{RUN}", ds))

    def add(content: bytes, fmt: str, declared_build="GRCh38", sha_override=None):
        tid, fid, jid = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
        CONN.execute("INSERT INTO genetic_tests (id, participant_id, test_type, reference_genome, source_id) VALUES (%s,%s,'VCF',%s,%s)", (tid, part, declared_build, ds))
        key = f"quarantine/{fid}"
        p = storage.resolve(key); p.parent.mkdir(parents=True, exist_ok=True); p.write_bytes(content)
        CONN.execute("INSERT INTO sequence_files (id, genetic_test_id, file_format, storage_object_key, original_filename, file_size_bytes, sha256_checksum, upload_status) "
                     "VALUES (%s,%s,%s,%s,'x',%s,%s,'VALIDATING')", (fid, tid, fmt, key, len(content), sha_override or hashlib.sha256(content).hexdigest()))
        CONN.execute("INSERT INTO analysis_jobs (id, job_type, input_refs, pipeline_name, pipeline_version, status) VALUES (%s,'FILE_VALIDATE',%s,'file-validation','0.1.0','QUEUED')",
                     (jid, json.dumps({"fileId": str(fid)})))
        made["files"].append(fid); made["tests"].append(tid); made["jobs"].append(jid)
        return fid, jid, tid, key

    yield storage, add
    CONN.execute("DELETE FROM analysis_jobs WHERE id = ANY(%s)", (made["jobs"],))
    CONN.execute("DELETE FROM sequence_files WHERE id = ANY(%s)", (made["files"],))
    CONN.execute("DELETE FROM genetic_tests WHERE id = ANY(%s)", (made["tests"],))
    CONN.execute("DELETE FROM participants WHERE id = %s", (part,))
    CONN.execute("DELETE FROM data_sources WHERE id = %s", (ds,))


def state(fid, jid, tid):
    f = CONN.execute("SELECT * FROM sequence_files WHERE id=%s", (fid,)).fetchone()
    j = CONN.execute("SELECT * FROM analysis_jobs WHERE id=%s", (jid,)).fetchone()
    t = CONN.execute("SELECT * FROM genetic_tests WHERE id=%s", (tid,)).fetchone()
    r = CONN.execute("SELECT * FROM analysis_results WHERE job_id=%s", (jid,)).fetchone()
    return f, j, t, r


def drain(storage):
    while jobs.process_one(CONN, storage):
        pass


def test_valid_vcf_is_validated_and_moved_out_of_quarantine(env):
    storage, add = env
    fid, jid, tid, key = add(vcf_text("GRCh38", GOOD).encode(), "VCF")
    drain(storage)
    f, j, t, r = state(fid, jid, tid)
    assert j["status"] == "SUCCEEDED" and f["upload_status"] == "VALIDATED" and f["storage_object_key"] == f"validated/{fid}"
    assert not storage.resolve(key).exists() and storage.resolve(f["storage_object_key"]).exists()
    res = r["result"]
    # pipeline output contract fields
    for k in ["input_checksum_sha256", "input_format", "reference_genome_inferred", "pipeline", "tools", "qc", "interpretable", "limitations", "processed_at", "participant_code", "genetic_test_id"]:
        assert k in res, k
    assert res["qc"]["status"] in ("PASSED", "LIMITED") and res["pipeline"]["name"] == "file-validation"
    assert t["quality_status"] in ("PASSED", "LIMITED")
    assert j["reference_data_versions"]["kb_sources"]


def test_build_mismatch_rejects_file_but_job_succeeds(env):
    storage, add = env
    fid, jid, tid, _ = add(vcf_text("GRCh37", GOOD).encode(), "VCF", declared_build="GRCh38")
    drain(storage)
    f, j, t, r = state(fid, jid, tid)
    assert f["upload_status"] == "REJECTED" and f["storage_object_key"] == f"rejected/{fid}"
    assert j["status"] == "SUCCEEDED" and t["quality_status"] == "FAILED"
    assert any(e["code"] == "BUILD_MISMATCH" for e in r["result"]["qc"]["errors"]) and r["result"]["interpretable"] is False


def test_tampered_file_fails_integrity_check(env):
    storage, add = env
    fid, jid, tid, _ = add(vcf_text("GRCh38", GOOD).encode(), "VCF", sha_override="0" * 64)
    drain(storage)
    f, j, t, r = state(fid, jid, tid)
    assert f["upload_status"] == "REJECTED"
    assert r["result"]["qc"]["errors"][0]["code"] == "CHECKSUM_MISMATCH"


def test_fastq_is_validated_but_never_marked_interpretable(env):
    storage, add = env
    fid, jid, tid, _ = add(b"@r1\nACGT\n+\nIIII\n", "FASTQ", declared_build=None)
    drain(storage)
    f, j, t, r = state(fid, jid, tid)
    assert f["upload_status"] == "VALIDATED" and r["result"]["interpretable"] is False
    assert r["result"]["qc"]["metrics"]["n_reads"] == 1


def test_missing_object_fails_job_with_safe_message(env):
    storage, add = env
    fid, jid, tid, key = add(b"x", "FASTA")
    storage.resolve(key).unlink()
    drain(storage)
    _, j, _, _ = state(fid, jid, tid)
    assert j["status"] == "FAILED" and j["error_code"] == "OBJECT_MISSING" and str(storage.root) not in (j["error_summary"] or "")


def test_storage_blocks_path_traversal(tmp_path):
    with pytest.raises(ValueError):
        Storage(str(tmp_path)).resolve("../../etc/passwd")
