"""Checks on the imported 1000 Genomes South Asian cohort. Skipped when it has not been imported."""
import pytest

pytest.importorskip("psycopg")
from pgx_worker import jobs

try:
    CONN = jobs.connect()
except Exception:  # pragma: no cover
    pytest.skip("database not reachable", allow_module_level=True)

n = CONN.execute("SELECT count(*) AS n FROM participants WHERE study_code='1KG-SAS'").fetchone()["n"]
pytestmark = pytest.mark.skipif(n == 0, reason="1000 Genomes cohort not imported")


def test_people_are_labelled_real_public_source_and_consent_is_the_open_release():
    r = CONN.execute("SELECT count(*) AS n, count(*) FILTER (WHERE is_synthetic) AS syn, count(DISTINCT data_source_id) AS ds FROM participants WHERE study_code='1KG-SAS'").fetchone()
    assert r["n"] == 489 and r["syn"] == 0 and r["ds"] == 1
    ds = CONN.execute("SELECT * FROM data_sources WHERE accession_or_study_id LIKE '1000G_2504%%'").fetchone()
    assert not ds["is_synthetic"] and ds["licence_or_access_conditions"] and ds["source_url"].startswith("https://ftp.1000genomes") and ds["access_date"]
    c = CONN.execute("SELECT consent_version, consent_status, consent_method FROM consent_records c JOIN participants p ON p.id=c.participant_id WHERE p.study_code='1KG-SAS' GROUP BY 1,2,3").fetchall()
    assert len(c) == 1 and c[0]["consent_status"] == "GIVEN" and "not obtained by this project" in c[0]["consent_method"]


def test_every_file_went_through_the_real_validation_and_no_call_overstates_confidence():
    r = CONN.execute("SELECT f.upload_status, count(*) AS n FROM sequence_files f JOIN genetic_tests t ON t.id=f.genetic_test_id JOIN participants p ON p.id=t.participant_id WHERE p.study_code='1KG-SAS' GROUP BY 1").fetchall()
    assert {x["upload_status"]: x["n"] for x in r} == {"VALIDATED": 489}
    rows = CONN.execute("SELECT g.symbol, i.confidence_status, i.phenotype, i.limitations FROM genetic_interpretations i JOIN genetic_tests t ON t.id=i.genetic_test_id JOIN participants p ON p.id=t.participant_id JOIN genes g ON g.id=i.gene_id WHERE p.study_code='1KG-SAS'").fetchall()
    assert len(rows) == 978
    assert not [x for x in rows if x["confidence_status"] == "HIGH"]  # assumed-reference sites and statistical phasing always cap at LIMITED
    assert all(x["phenotype"] is None for x in rows if x["symbol"] == "CYP2D6")  # never called without copy-number evidence
    assert all("MISSING_SITES_ASSUMED_REFERENCE" in x["limitations"] for x in rows if x["symbol"] == "CYP2C19" and x["confidence_status"] == "LIMITED")
    assert all(x["phenotype"] is None for x in rows if x["confidence_status"] == "UNRESOLVED")


def test_only_cpic_positions_were_kept():
    r = CONN.execute("SELECT count(DISTINCT v.position) AS n FROM genetic_variants v JOIN genetic_tests t ON t.id=v.genetic_test_id JOIN participants p ON p.id=t.participant_id WHERE p.study_code='1KG-SAS'").fetchone()
    kb = CONN.execute("SELECT count(*) AS n FROM kb_variant_sites WHERE grch38_position ~ '^g\\.\\d+[ACGT]>[ACGT]$'").fetchone()
    assert 0 < r["n"] <= kb["n"]


def test_gnomad_reference_rows_carry_provenance_and_valid_counts():
    r = CONN.execute("SELECT count(*) AS n, min(allele_number) AS min_an, bool_and(allele_count <= allele_number) AS ok FROM reference_variant_frequencies f JOIN kb_sources s ON s.id=f.source_id WHERE s.name='gnomAD'").fetchone()
    assert r["n"] > 1000 and r["min_an"] > 0 and r["ok"]
    s = CONN.execute("SELECT version, licence_note, date_accessed FROM kb_sources WHERE name='gnomAD'").fetchone()
    assert s["version"].startswith("v4.1") and "confirmed by the owner" in s["licence_note"]
