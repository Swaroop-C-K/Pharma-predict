"""Claims queued jobs from Postgres and runs them. Jobs never run inside an HTTP request; this process is isolated from the web API."""
from __future__ import annotations

import datetime as dt
import json
import platform
import re
import sys
import traceback
import uuid

import psycopg
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

from . import PIPELINE_NAME, PIPELINE_VERSION
from .config import DATABASE_URL, FILE_STORAGE_DIR, JOB_TIMEOUT_MINUTES
from .storage import Storage
from .validation.common import Outcome
from .validation.fasta import validate_fasta
from .validation.fastq import validate_fastq
from .validation.report import validate_report
from .validation.vcf import GENE_CHROM, validate_vcf
from .interpret import INTERPRETER_NAME, INTERPRETER_VERSION, METHOD
from .interpret import engine as ie, kb as ikb
from .interpret.reader import read_records
from .stats import cohort as scohort, engine as sengine

SUPPORTED = ("FILE_VALIDATE", "VCF_INTERPRET", "STATS_ANALYSIS")
_POS = re.compile(r"g\.(\d+)")


def connect() -> psycopg.Connection:
    if not DATABASE_URL:
        raise RuntimeError("DATABASE_URL is not set")
    return psycopg.connect(DATABASE_URL, row_factory=dict_row, autocommit=True)


def reap_stuck(conn) -> int:
    cur = conn.execute(
        "UPDATE analysis_jobs SET status='FAILED', finished_at=now(), error_code='TIMEOUT', error_summary='Job exceeded the time limit' "
        "WHERE status='RUNNING' AND started_at < now() - make_interval(mins => %s)", (JOB_TIMEOUT_MINUTES,))
    return cur.rowcount


def claim(conn) -> dict | None:
    return conn.execute(
        "UPDATE analysis_jobs SET status='RUNNING', started_at=now() WHERE id = ("
        " SELECT id FROM analysis_jobs WHERE status='QUEUED' AND job_type = ANY(%s) ORDER BY queued_at FOR UPDATE SKIP LOCKED LIMIT 1) RETURNING *",
        (list(SUPPORTED),)).fetchone()


def kb_sites(conn) -> tuple[dict[str, set[int]], list[str]]:
    rows = conn.execute(
        "SELECT g.symbol, s.grch38_position, ks.version FROM kb_variant_sites s JOIN genes g ON g.id = s.gene_id JOIN kb_sources ks ON ks.id = s.source_id "
        "WHERE s.grch38_position IS NOT NULL").fetchall()
    sites: dict[str, set[int]] = {}
    versions = set()
    for r in rows:
        m = _POS.match(r["grch38_position"])
        if m and r["symbol"] in GENE_CHROM:
            sites.setdefault(r["symbol"], set()).add(int(m.group(1)))
            versions.add(r["version"])
    return sites, sorted(versions)


def _finish(conn, job_id, status, code=None, summary=None):
    conn.execute("UPDATE analysis_jobs SET status=%s, finished_at=now(), error_code=%s, error_summary=%s WHERE id=%s", (status, code, summary, job_id))


def run_file_validation(conn, job: dict, storage: Storage) -> None:
    file_id = job["input_refs"]["fileId"]
    row = conn.execute(
        "SELECT f.*, t.reference_genome, t.id AS test_id, p.participant_code, p.study_code FROM sequence_files f "
        "JOIN genetic_tests t ON t.id=f.genetic_test_id JOIN participants p ON p.id=t.participant_id WHERE f.id=%s", (file_id,)).fetchone()
    if not row:
        return _finish(conn, job["id"], "FAILED", "FILE_NOT_FOUND", "Referenced file does not exist")

    old_key = row["storage_object_key"]
    path = storage.resolve(old_key)
    integrity_errors = []
    if not path.exists():
        return _finish(conn, job["id"], "FAILED", "OBJECT_MISSING", "Stored object is missing")
    actual_sha, actual_size = storage.sha256(path), storage.size(path)
    if actual_sha != row["sha256_checksum"]:
        integrity_errors.append({"code": "CHECKSUM_MISMATCH", "message": "Stored file does not match its recorded SHA-256"})
    if actual_size != row["file_size_bytes"]:
        integrity_errors.append({"code": "SIZE_MISMATCH", "message": "Stored file size does not match the recorded size"})

    sites, kb_versions = kb_sites(conn)
    fmt = row["file_format"]
    if integrity_errors:
        out = Outcome(fmt=fmt)
        out.errors.extend(integrity_errors)
    elif fmt == "VCF":
        out = validate_vcf(str(path), row["reference_genome"], sites)
    elif fmt == "FASTQ":
        out = validate_fastq(str(path))
    elif fmt == "FASTA":
        out = validate_fasta(str(path))
    elif fmt == "REPORT":
        out = validate_report(str(path))
    else:
        return _finish(conn, job["id"], "FAILED", "UNSUPPORTED_FORMAT", f"Format {fmt} is not supported")

    rejected = bool(out.errors)
    new_key = f"{'rejected' if rejected else 'validated'}/{row['id']}"
    storage.move(old_key, new_key)  # leave quarantine either way; rejected files are kept for review, never processed
    result = {
        "file_id": str(row["id"]), "genetic_test_id": str(row["test_id"]), "participant_code": row["participant_code"], "study_code": row["study_code"],
        "input_checksum_sha256": actual_sha, "input_format": fmt, "reference_genome_declared": row["reference_genome"],
        "reference_genome_inferred": out.inferred_build,
        "pipeline": {"name": PIPELINE_NAME, "version": PIPELINE_VERSION},
        "tools": {"python": platform.python_version(), "psycopg": psycopg.__version__, "external_tools": []},
        "qc": {"status": out.qc_status, "errors": out.errors, "warnings": out.warnings, "metrics": out.metrics},
        "interpretable": out.interpretable and not rejected, "limitations": out.limitations,
        "knowledge_base_versions": kb_versions if fmt == "VCF" else [],
        "malware_scan": "NOT_SCANNED (no scanner configured in this environment)",
        "processed_at": dt.datetime.now(dt.timezone.utc).isoformat(),
    }
    try:
        with conn.transaction():
            conn.execute("UPDATE sequence_files SET upload_status=%s, storage_object_key=%s, malware_scan_status='NOT_SCANNED' WHERE id=%s",
                         ("REJECTED" if rejected else "VALIDATED", new_key, row["id"]))
            conn.execute("UPDATE genetic_tests SET quality_status=%s WHERE id=%s",
                         ("FAILED" if rejected else "LIMITED" if out.qc_status == "LIMITED" else "PASSED", row["test_id"]))
            conn.execute("INSERT INTO analysis_results (id, job_id, result_type, result) VALUES (%s,%s,'FILE_VALIDATION',%s)",
                         (uuid.uuid4(), job["id"], Jsonb(json.loads(json.dumps(result, default=str)))))
            conn.execute("UPDATE analysis_jobs SET reference_data_versions=%s WHERE id=%s", (Jsonb({"kb_sources": kb_versions}), job["id"]))
            conn.execute("UPDATE analysis_jobs SET status='SUCCEEDED', finished_at=now() WHERE id=%s", (job["id"],))
    except Exception:
        storage.move(new_key, old_key)  # keep DB and filesystem consistent
        raise


def run_vcf_interpretation(conn, job: dict, storage: Storage) -> None:
    refs = job["input_refs"]
    file_id = refs.get("fileId")
    policy = refs.get("missingSitePolicy", ie.UNKNOWN)
    trust_phase = bool(refs.get("trustStatisticalPhasing", False))
    if policy not in ie.POLICIES:
        return _finish(conn, job["id"], "FAILED", "BAD_POLICY", "Unknown missing-site policy")
    row = conn.execute(
        "SELECT f.*, t.id AS test_id, p.id AS participant_id, p.participant_code, p.study_code FROM sequence_files f "
        "JOIN genetic_tests t ON t.id=f.genetic_test_id JOIN participants p ON p.id=t.participant_id WHERE f.id=%s", (file_id,)).fetchone()
    if not row:
        return _finish(conn, job["id"], "FAILED", "FILE_NOT_FOUND", "Referenced file does not exist")
    if row["file_format"] != "VCF" or row["upload_status"] != "VALIDATED":
        return _finish(conn, job["id"], "FAILED", "FILE_NOT_VALIDATED", "Only a validated VCF file can be interpreted")
    consent = conn.execute("SELECT consent_status FROM consent_records WHERE participant_id=%s ORDER BY consent_timestamp DESC LIMIT 1", (row["participant_id"],)).fetchone()
    if not consent or consent["consent_status"] != "GIVEN":
        return _finish(conn, job["id"], "FAILED", "CONSENT_NOT_GIVEN", "Consent is missing or withdrawn for this participant")
    val = conn.execute(
        "SELECT result FROM analysis_results WHERE result_type='FILE_VALIDATION' AND result->>'file_id'=%s ORDER BY created_at DESC LIMIT 1", (str(row["id"]),)).fetchone()
    if not val or not val["result"].get("interpretable") or val["result"].get("reference_genome_inferred") != "GRCh38":
        return _finish(conn, job["id"], "FAILED", "NOT_ELIGIBLE", "The validation result does not show a GRCh38 VCF verified from its contig lengths")
    path = storage.resolve(row["storage_object_key"])
    if not path.exists():
        return _finish(conn, job["id"], "FAILED", "OBJECT_MISSING", "Stored object is missing")
    sha = storage.sha256(path)
    if sha != row["sha256_checksum"]:
        return _finish(conn, job["id"], "FAILED", "CHECKSUM_MISMATCH", "Stored file does not match its recorded SHA-256")

    kbs = {g: ikb.from_db(conn, g, c) for g, c in GENE_CHROM.items()}
    wanted: dict[str, set[int]] = {}
    for g, k in kbs.items():
        wanted.setdefault(k.chrom, set()).update(s.position for s in k.sites.values())
    recs = read_records(str(path), wanted)
    qc = val["result"]["qc"]["status"]

    results = {
        "CYP2C19": ie.interpret(kbs["CYP2C19"], recs.get(kbs["CYP2C19"].chrom, {}), policy, qc, trust_phase),
        "CYP2D6": ie.interpret_cyp2d6_report_only(kbs["CYP2D6"], recs.get(kbs["CYP2D6"].chrom, {})),
    }
    method = f"{INTERPRETER_NAME}/{INTERPRETER_VERSION}: {METHOD}"
    kb_info = [{"gene": g, "version": k.source_version, "source_id": k.source_id} for g, k in kbs.items()]
    summary = {
        "file_id": str(row["id"]), "genetic_test_id": str(row["test_id"]), "participant_code": row["participant_code"], "study_code": row["study_code"],
        "input_checksum_sha256": sha, "reference_genome_inferred": val["result"]["reference_genome_inferred"], "missing_site_policy": policy, "trust_statistical_phasing": trust_phase,
        "file_qc_status": qc, "pipeline": {"name": INTERPRETER_NAME, "version": INTERPRETER_VERSION}, "method": method,
        "tools": {"python": platform.python_version(), "psycopg": psycopg.__version__, "external_tools": []}, "knowledge_base": kb_info,
        "genes": {g: {"status": r.status, "diplotype": r.diplotype, "phenotype": r.phenotype, "reasons": r.reasons, "limitations": r.limitations,
                      "n_candidate_pairs": r.n_candidates, "candidates_listed": r.candidates, "counts": r.counts} for g, r in results.items()},
        "processed_at": dt.datetime.now(dt.timezone.utc).isoformat(),
    }
    with conn.transaction():
        conn.execute("DELETE FROM genetic_variants WHERE genetic_test_id=%s", (row["test_id"],))
        conn.execute("DELETE FROM genetic_interpretations WHERE genetic_test_id=%s AND interpretation_method LIKE %s", (row["test_id"], INTERPRETER_NAME + "%"))
        for g, k in kbs.items():
            gid = conn.execute("SELECT id FROM genes WHERE symbol=%s", (g,)).fetchone()["id"]
            for site in k.sites.values():
                for r in recs.get(k.chrom, {}).get(site.position, []):
                    parts = re.split(r"[/|]", r.gt)
                    status = "NO_CALL" if "." in parts else "CALLED" if (r.filter in ("PASS", ".") and r.ref.upper() == site.ref) else "UNCERTAIN"
                    qual = float(r.qual) if re.fullmatch(r"\d+(\.\d+)?", r.qual or "") else None
                    conn.execute(
                        "INSERT INTO genetic_variants (id, genetic_test_id, gene_id, chromosome, position, reference_allele, alternate_allele, genome_build, rsid, genotype, variant_call_quality, call_status) "
                        "VALUES (%s,%s,%s,%s,%s,%s,%s,'GRCh38',%s,%s,%s,%s)",
                        (uuid.uuid4(), row["test_id"], gid, r.chrom, r.pos, r.ref, ",".join(r.alts) or ".", site.rsid, r.gt, qual, status))
            r = results[g]
            text = "\n".join([*(f"Reason: {x}" for x in r.reasons), *(f"Limitation: {x}" for x in r.limitations)])
            conn.execute(
                "INSERT INTO genetic_interpretations (id, genetic_test_id, gene_id, star_allele_1, star_allele_2, diplotype, phenotype, function_score, interpretation_method, "
                "knowledge_base_version, confidence_status, limitations, supporting_variants) VALUES (%s,%s,%s,%s,%s,%s,%s,NULL,%s,%s,%s,%s,%s)",
                (uuid.uuid4(), row["test_id"], gid, r.allele1, r.allele2, r.diplotype, r.phenotype, method, k.source_version, r.status, text,
                 Jsonb({"sites": r.supporting, "candidates_listed": r.candidates, "n_candidate_pairs": r.n_candidates})))
        conn.execute("INSERT INTO analysis_results (id, job_id, result_type, result) VALUES (%s,%s,'STAR_ALLELE_INTERPRETATION',%s)",
                     (uuid.uuid4(), job["id"], Jsonb(json.loads(json.dumps(summary, default=str)))))
        conn.execute("UPDATE analysis_jobs SET reference_data_versions=%s WHERE id=%s", (Jsonb({"kb_sources": kb_info}), job["id"]))
        conn.execute("UPDATE analysis_jobs SET status='SUCCEEDED', finished_at=now() WHERE id=%s", (job["id"],))


def run_stats(conn, job: dict, storage: Storage) -> None:
    refs = job["input_refs"]
    try:
        p = scohort.Params(gene=refs["gene"], medication=refs["medication"], endpoint=refs["endpoint"], min_cell=int(refs.get("minCell", 5)),
                           include_limited=bool(refs.get("includeLimited", False)), reference_group=refs.get("referenceGroup"))
        p.validate()
    except (KeyError, ValueError, TypeError) as e:
        return _finish(conn, job["id"], "FAILED", "BAD_PARAMETERS", f"Invalid analysis parameters: {e}"[:200])
    if not conn.execute("SELECT 1 FROM genes WHERE symbol=%s", (p.gene,)).fetchone():
        return _finish(conn, job["id"], "FAILED", "UNKNOWN_GENE", "Gene is not in the gene list")
    if not conn.execute("SELECT 1 FROM medications WHERE drug_name=%s", (p.medication,)).fetchone():
        return _finish(conn, job["id"], "FAILED", "UNKNOWN_MEDICATION", "Medication is not in the medication list")
    treatments = conn.execute(
        "SELECT t.id AS treatment_id, t.participant_id, t.dose_value, t.adherence_measure, t.start_date, pa.age_at_collection, pa.sex_recorded, pa.is_synthetic "
        "FROM treatment_records t JOIN medications m ON m.id=t.medication_id JOIN participants pa ON pa.id=t.participant_id WHERE m.drug_name=%s", (p.medication,)).fetchall()
    tids = [t["treatment_id"] for t in treatments]
    pids = list({t["participant_id"] for t in treatments})
    responses = {r["treatment_id"]: r for r in conn.execute(
        "SELECT DISTINCT ON (treatment_id) treatment_id, response_category, baseline_measure, followup_measure, scale_name, adverse_effects FROM therapeutic_responses "
        "WHERE treatment_id = ANY(%s) ORDER BY treatment_id, assessment_date DESC NULLS LAST, created_at DESC", (tids,))}
    interps = conn.execute(
        "SELECT t.participant_id, i.genetic_test_id, i.confidence_status, i.phenotype, i.knowledge_base_version, i.interpretation_method, i.created_at "
        "FROM genetic_interpretations i JOIN genetic_tests t ON t.id=i.genetic_test_id JOIN genes g ON g.id=i.gene_id WHERE g.symbol=%s AND t.participant_id = ANY(%s)", (p.gene, pids)).fetchall()
    consents = {r["participant_id"]: r["consent_status"] for r in conn.execute(
        "SELECT DISTINCT ON (participant_id) participant_id, consent_status FROM consent_records WHERE participant_id = ANY(%s) ORDER BY participant_id, consent_timestamp DESC", (pids,))}
    cohort = scohort.build(p, [dict(t) for t in treatments], responses, [dict(i) for i in interps], consents)
    result = sengine.analyse(p, cohort, {"job_id": str(job["id"]), "run_at": dt.datetime.now(dt.timezone.utc).isoformat()})
    with conn.transaction():
        conn.execute("INSERT INTO analysis_results (id, job_id, result_type, result) VALUES (%s,%s,'STATS_ASSOCIATION',%s)",
                     (uuid.uuid4(), job["id"], Jsonb(json.loads(json.dumps(result, default=str)))))
        conn.execute("UPDATE analysis_jobs SET reference_data_versions=%s WHERE id=%s", (Jsonb({"kb_versions": result["provenance"]["knowledge_base_versions"]}), job["id"]))
        conn.execute("UPDATE analysis_jobs SET status='SUCCEEDED', finished_at=now() WHERE id=%s", (job["id"],))


def process_one(conn, storage: Storage) -> bool:
    job = claim(conn)
    if not job:
        return False
    try:
        if job["job_type"] == "FILE_VALIDATE":
            run_file_validation(conn, job, storage)
        elif job["job_type"] == "VCF_INTERPRET":
            run_vcf_interpretation(conn, job, storage)
        elif job["job_type"] == "STATS_ANALYSIS":
            run_stats(conn, job, storage)
    except Exception as e:  # never leak paths/stack traces into the job row
        print(f"job {job['id']} failed: {type(e).__name__}", file=sys.stderr)
        traceback.print_exc(file=sys.stderr)
        _finish(conn, job["id"], "FAILED", "WORKER_ERROR", f"Unexpected {type(e).__name__}; see worker logs")
    return True


def run_forever_or_once(once: bool, poll_seconds: float) -> int:
    import time
    storage = Storage(FILE_STORAGE_DIR)
    done = 0
    with connect() as conn:
        while True:
            reap_stuck(conn)
            if process_one(conn, storage):
                done += 1
                continue
            if once:
                return done
            time.sleep(poll_seconds)
