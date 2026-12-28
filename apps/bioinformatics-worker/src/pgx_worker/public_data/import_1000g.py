"""Imports the 489 South Asian people of the 1000 Genomes 2,504-sample panel as clearly labelled NON-synthetic, public-source participants.
Each person becomes: participant, consent record (open-data release, not obtained by this project), genetic test, a single-sample VCF in
private storage, a FILE_VALIDATE job and then a VCF_INTERPRET job, so every result comes from the real pipeline.

  python -m pgx_worker.public_data.import_1000g --dir /data-public/1000g [--limit N] [--no-interpret]
"""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import pathlib
import re
import uuid

from psycopg.types.json import Jsonb

from .. import jobs
from ..config import FILE_STORAGE_DIR
from ..storage import Storage
from . import g1k

STUDY = "1KG-SAS"
ACCESSION = "1000G_2504_high_coverage / 20220422_3202_phased_SNV_INDEL_SV"
SOURCE_URL = "https://ftp.1000genomes.ebi.ac.uk/vol1/ftp/data_collections/1000G_2504_high_coverage/working/20220422_3202_phased_SNV_INDEL_SV/"
CONSENT_VERSION = "1000G-OPEN-DATA-RELEASE"
PROVENANCE = "1000 Genomes Project NYGC 30x high-coverage phased callset (GRCh38), regional slice; SHAPEIT4.2.2 statistical phasing"


def kb_wanted(conn) -> dict[tuple[str, int], str]:
    wanted = {}
    for r in conn.execute("SELECT g.symbol, s.grch38_position FROM kb_variant_sites s JOIN genes g ON g.id=s.gene_id WHERE s.grch38_position ~ '^g\\.\\d+[ACGT]>[ACGT]$'"):
        m = re.match(r"g\.(\d+)([ACGT])>", r["grch38_position"])
        wanted[("chr10" if r["symbol"] == "CYP2C19" else "chr22", int(m[1]))] = m[2]
    return wanted


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dir", required=True); ap.add_argument("--limit", type=int); ap.add_argument("--no-interpret", action="store_true")
    a = ap.parse_args()
    d = pathlib.Path(a.dir)
    conn = jobs.connect(); storage = Storage(FILE_STORAGE_DIR)
    wanted = kb_wanted(conn)
    s10 = g1k.read_slice(str(d / "chr10_sas_region.vcf.gz"), wanted)
    s22 = g1k.read_slice(str(d / "chr22_sas_region.vcf.gz"), wanted)
    assert s10.samples == s22.samples, "sample lists differ between slices"
    ped = {}
    for line in (d / "ped3202.txt").read_text().splitlines()[1:]:
        t = line.split()
        ped[t[1]] = {"sex": {"1": "M", "2": "F"}.get(t[4], "Unknown"), "pop": t[5]}
    panel = {l.split("\t")[0] for l in (d / "panel.txt").read_text().splitlines()[1:] if l.split("\t")[2] == "SAS"}
    assert set(s10.samples) == panel and len(panel) == 489, "slice does not match the 489-person SAS panel"

    sha = {p: hashlib.sha256((d / p).read_bytes()).hexdigest() for p in ("chr10_sas_region.vcf.gz", "chr22_sas_region.vcf.gz")}
    ds = conn.execute("SELECT id FROM data_sources WHERE accession_or_study_id=%s", (ACCESSION,)).fetchone()
    if ds:
        ds_id = ds["id"]
    else:
        ds_id = uuid.uuid4()
        conn.execute(
            "INSERT INTO data_sources (id, source_name, source_url, accession_or_study_id, source_version_or_release, access_date, licence_or_access_conditions, cohort_description, processing_notes, is_synthetic) "
            "VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,false)",
            (ds_id, "1000 Genomes Project (IGSR), South Asian group", SOURCE_URL, ACCESSION, "NYGC 30x phased panel, file date 2022-01-29", dt.date.today(),
             "Open access, no application. IGSR data-use statement applies (cite the project). Owner to confirm terms.",
             "489 unrelated people of the 2,504-sample panel with super-population SAS (BEB, GIH, ITU, PJL, STU). Individuals gave consent to open public release of their data. Real people; pseudonymous public sample IDs.",
             json.dumps({"slices_sha256": sha, "extraction": "scripts/public-data/fetch_1000g.sh", "kept": "records at CPIC SNV positions only", "stats_chr10": s10.stats, "stats_chr22": s22.stats,
                         "phasing": "statistical (SHAPEIT4.2.2); not from the individuals' own reads", "multiallelic": "split records merged into one",
                         "absent_sites": "a CPIC position with no record in the callset is treated as reference by the interpretation job (REFERENCE_FOR_MISSING); the callset lists every polymorphic site of the 3,202 samples"})))
    queued = []
    todo = list(enumerate(s10.samples))[: a.limit]
    for i, sample in todo:
        if conn.execute("SELECT 1 FROM participants WHERE study_code=%s AND participant_code=%s", (STUDY, sample)).fetchone():
            continue
        meta = ped.get(sample, {"sex": "Unknown", "pop": "?"})
        pid, tid, fid, jid, cid = (uuid.uuid4() for _ in range(5))
        # both slices list the same samples in the same order, so index i addresses the same person in each
        lines = g1k.sample_vcf(sample, [], 0, PROVENANCE).splitlines()
        body = []
        for m in sorted(s10.records + s22.records, key=lambda r: (r.chrom, r.pos)):
            body.append("\t".join([m.chrom, str(m.pos), ".", m.ref, ",".join(m.alts), ".", "PASS", ".", "GT", m.gts[i]]))
        content = ("\n".join(lines + body) + "\n").encode()
        key = f"quarantine/{fid}"
        path = storage.resolve(key); path.parent.mkdir(parents=True, exist_ok=True); path.write_bytes(content)
        with conn.transaction():
            conn.execute("INSERT INTO participants (id, study_code, participant_code, sex_recorded, region, is_synthetic, data_source_id) VALUES (%s,%s,%s,%s,%s,false,%s)",
                         (pid, STUDY, sample, meta["sex"], f"South Asian ({meta['pop']})", ds_id))
            conn.execute("INSERT INTO consent_records (id, participant_id, consent_version, consent_text_hash, consent_status, consent_timestamp, consent_method, person_obtaining_consent, permitted_purposes, proof_reference) "
                         "VALUES (%s,%s,%s,%s,'GIVEN',now(),%s,%s,%s,%s)",
                         (cid, pid, CONSENT_VERSION, hashlib.sha256(CONSENT_VERSION.encode()).hexdigest(), "Open public release by the 1000 Genomes Project (not obtained by this project)",
                          "1000 Genomes Project", Jsonb(["research", "population genetics"]), SOURCE_URL))
            conn.execute("INSERT INTO genetic_tests (id, participant_id, test_type, platform, reference_genome, laboratory_or_dataset, source_id, quality_status) VALUES (%s,%s,'VCF',%s,'GRCh38',%s,%s,'PENDING')",
                         (tid, pid, "Illumina NovaSeq 30x WGS", "NYGC 1000 Genomes high-coverage", ds_id))
            conn.execute("INSERT INTO sequence_files (id, genetic_test_id, file_format, storage_object_key, original_filename, file_size_bytes, sha256_checksum, upload_status) VALUES (%s,%s,'VCF',%s,%s,%s,%s,'VALIDATING')",
                         (fid, tid, key, f"{sample}.cpic_sites.vcf", len(content), hashlib.sha256(content).hexdigest()))
            conn.execute("INSERT INTO analysis_jobs (id, job_type, input_refs, pipeline_name, pipeline_version, status) VALUES (%s,'FILE_VALIDATE',%s,'file-validation','0.1.0','QUEUED')", (jid, Jsonb({"fileId": str(fid)})))
        queued.append(fid)
    print(f"imported {len(queued)} people; running validation")
    while jobs.process_one(conn, storage):
        pass
    if not a.no_interpret:
        for fid in queued:
            ok = conn.execute("SELECT upload_status FROM sequence_files WHERE id=%s", (fid,)).fetchone()["upload_status"] == "VALIDATED"
            if ok:
                conn.execute("INSERT INTO analysis_jobs (id, job_type, input_refs, pipeline_name, pipeline_version, status) VALUES (%s,'VCF_INTERPRET',%s,'vcf-star-allele-interpretation','0.1.0','QUEUED')",
                             (uuid.uuid4(), Jsonb({"fileId": str(fid), "missingSitePolicy": "REFERENCE_FOR_MISSING", "trustStatisticalPhasing": True})))
        while jobs.process_one(conn, storage):
            pass
    r = conn.execute("SELECT upload_status, count(*) n FROM sequence_files f JOIN genetic_tests t ON t.id=f.genetic_test_id JOIN participants p ON p.id=t.participant_id WHERE p.study_code=%s GROUP BY 1", (STUDY,)).fetchall()
    print("files:", {x["upload_status"]: x["n"] for x in r})
    r = conn.execute("SELECT g.symbol, i.confidence_status, coalesce(i.phenotype,'(none)') ph, count(*) n FROM genetic_interpretations i JOIN genetic_tests t ON t.id=i.genetic_test_id JOIN participants p ON p.id=t.participant_id "
                     "JOIN genes g ON g.id=i.gene_id WHERE p.study_code=%s GROUP BY 1,2,3 ORDER BY 1,2,4 DESC", (STUDY,)).fetchall()
    for x in r:
        print(f"  {x['symbol']:8} {x['confidence_status']:10} {x['ph']:36} {x['n']}")


if __name__ == "__main__":
    main()
