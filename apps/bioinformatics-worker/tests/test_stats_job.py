"""STATS_ANALYSIS job against the dev database (read-only on cohort data; creates and removes its own job rows)."""
import json
import uuid

import pytest

pytest.importorskip("psycopg")
from pgx_worker import jobs
from pgx_worker.config import FILE_STORAGE_DIR
from pgx_worker.storage import Storage

try:
    CONN = jobs.connect()
except Exception:  # pragma: no cover
    pytest.skip("database not reachable", allow_module_level=True)


def run(refs):
    jid = uuid.uuid4()
    CONN.execute("INSERT INTO analysis_jobs (id, job_type, input_refs, pipeline_name, pipeline_version, status) VALUES (%s,'STATS_ANALYSIS',%s,'stats-analysis','0.1.0','QUEUED')", (jid, json.dumps(refs)))
    try:
        while jobs.process_one(CONN, Storage(FILE_STORAGE_DIR)):
            pass
        job = CONN.execute("SELECT * FROM analysis_jobs WHERE id=%s", (jid,)).fetchone()
        res = CONN.execute("SELECT result FROM analysis_results WHERE job_id=%s", (jid,)).fetchone()
        return job, res and res["result"]
    finally:
        CONN.execute("DELETE FROM analysis_jobs WHERE id=%s", (jid,))


@pytest.mark.parametrize("refs,code", [
    ({"gene": "CYP2C19", "medication": "clopidogrel", "endpoint": "NOPE"}, "BAD_PARAMETERS"),
    ({"gene": "CYP2C19", "medication": "clopidogrel", "endpoint": "RESPONSE_IMPROVED", "minCell": 2}, "BAD_PARAMETERS"),
    ({"gene": "CYP3A4", "medication": "clopidogrel", "endpoint": "RESPONSE_IMPROVED"}, "UNKNOWN_GENE"),
    ({"gene": "CYP2C19", "medication": "not-a-drug", "endpoint": "RESPONSE_IMPROVED"}, "UNKNOWN_MEDICATION"),
    ({"medication": "clopidogrel"}, "BAD_PARAMETERS"),
])
def test_bad_parameters_fail_safely(refs, code):
    job, res = run(refs)
    assert job["status"] == "FAILED" and job["error_code"] == code and res is None


def test_seeded_cohort_waterfall_is_internally_consistent_and_deterministic():
    refs = {"gene": "CYP2C19", "medication": "clopidogrel", "endpoint": "ADVERSE_EFFECT"}
    j1, r1 = run(refs); j2, r2 = run(refs)
    assert j1["status"] == "SUCCEEDED"
    steps = r1["exclusions"]
    prev = steps[0]["n_remaining"]
    for s in steps[1:]:
        if isinstance(s["n_excluded"], int) and s["n_remaining"] is not None:
            assert prev - s["n_excluded"] == s["n_remaining"], s
        if s["n_remaining"] is not None:
            prev = s["n_remaining"]
    assert r1["provenance"]["cohort_fingerprint_sha256"] == r2["provenance"]["cohort_fingerprint_sha256"]
    assert r1["contrasts"] == r2["contrasts"] and r1["groups"] == r2["groups"]
    n_db = CONN.execute("SELECT count(*) AS n FROM treatment_records t JOIN medications m ON m.id=t.medication_id WHERE m.drug_name='clopidogrel'").fetchone()["n"]
    assert r1["n"]["records_for_medication"] == n_db
