"""Fetches gnomAD allele counts at the CPIC single-nucleotide sites for CYP2C19 and CYP2D6 and stores them as reference data
(table reference_variant_frequencies, with a kb_sources provenance row). Aggregate counts only; no individual-level data.

  python -m pgx_worker.public_data.import_gnomad            (needs network; about 175 polite API calls)
"""
from __future__ import annotations

import datetime as dt
import json
import re
import time
import urllib.error
import urllib.request
import uuid

from .. import jobs

API = "https://gnomad.broadinstitute.org/api"
DATASET = "gnomad_r4"
QUERY = "query($id:String!){variant(variantId:$id,dataset:%s){variant_id rsids joint{ac an populations{id ac an}}}}" % DATASET
SOURCE_NAME, SOURCE_VERSION = "gnomAD", "v4.1 (API dataset gnomad_r4, joint exomes + genomes)"
# gnomAD v4 group ids without the sex-split rows ("sas_XX") are kept; "" is the whole database.
KEEP = {"", "afr", "ami", "amr", "asj", "eas", "fin", "mid", "nfe", "sas", "remaining"}


def fetch_variant(vid: str) -> dict | None:
    req = urllib.request.Request(API, data=json.dumps({"query": QUERY, "variables": {"id": vid}}).encode(),
                                 headers={"Content-Type": "application/json", "User-Agent": "pgx-research-platform (academic use)"})
    for attempt in range(8):
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                d = json.load(r)
            if d.get("errors") and not (d.get("data") or {}).get("variant") and "not found" not in json.dumps(d["errors"]).lower():
                raise RuntimeError(json.dumps(d["errors"])[:200])
            return (d.get("data") or {}).get("variant")
        except urllib.error.HTTPError as e:
            body = e.read().decode("utf-8", "replace")[:300]
            if "rate limit" in body.lower():  # never mistake a throttled call for "variant absent"
                print(f"  rate limited at {vid}; waiting 90 s")
                time.sleep(90)
                continue
            if e.code in (400, 404) and "not found" in body.lower():
                return None
            if e.code in (400, 404):
                raise RuntimeError(f"gnomAD rejected {vid}: {body[:160]}") from e
            if attempt >= 3:
                raise
            time.sleep(2 ** attempt * 2)
        except Exception:
            if attempt >= 3:
                raise
            time.sleep(2 ** attempt * 2)
    return None


def main() -> None:
    conn = jobs.connect()
    sites = conn.execute("SELECT g.id gid, g.symbol, s.name, s.rsid, s.grch38_position FROM kb_variant_sites s JOIN genes g ON g.id=s.gene_id "
                         "WHERE s.grch38_position ~ '^g\\.\\d+[ACGT]>[ACGT]$' ORDER BY g.symbol, s.col").fetchall()
    src = conn.execute("SELECT id FROM kb_sources WHERE name=%s AND version=%s", (SOURCE_NAME, SOURCE_VERSION)).fetchone()
    if not src:
        sid = uuid.uuid4()
        conn.execute("INSERT INTO kb_sources (id, name, url, version, date_accessed, licence_note, review_status) VALUES (%s,%s,%s,%s,%s,%s,'UNREVIEWED')",
                     (sid, SOURCE_NAME, "https://gnomad.broadinstitute.org/", SOURCE_VERSION, dt.date.today(),
                      "Aggregate public data, no application. Terms to be confirmed by the owner: third-party listings disagree (ODbL at UCSC; 'no restriction on use' in Broad's summary-data statement). Cite gnomAD."))
    else:
        sid = src["id"]
    found = missing = 0
    have = {(r["chromosome"], r["position"]) for r in conn.execute("SELECT DISTINCT chromosome, position FROM reference_variant_frequencies WHERE source_id=%s", (sid,))}
    for s in sites:
        m = re.match(r"g\.(\d+)([ACGT])>([ACGT])", s["grch38_position"])
        chrom = "10" if s["symbol"] == "CYP2C19" else "22"
        vid = f"{chrom}-{m[1]}-{m[2]}-{m[3]}"
        if (chrom, int(m[1])) in have:
            found += 1
            continue  # resume: already stored
        v = fetch_variant(vid)
        time.sleep(1.2)
        if not v or not v.get("joint"):
            missing += 1
            continue
        found += 1
        rows = [(None, v["joint"]["ac"], v["joint"]["an"], "")] + [(None, p["ac"], p["an"], p["id"]) for p in v["joint"]["populations"] if p["id"] in KEEP and p["id"] != ""]
        with conn.transaction():
            for _, ac, an, pop in rows:
                if not an:
                    continue
                conn.execute("INSERT INTO reference_variant_frequencies (id, gene_id, source_id, cpic_site_name, chromosome, position, ref_allele, alt_allele, rsid, population, allele_count, allele_number) "
                             "VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) ON CONFLICT DO NOTHING",
                             (uuid.uuid4(), s["gid"], sid, s["name"], chrom, int(m[1]), m[2], m[3], s["rsid"], pop, ac, an))
    print(f"gnomAD: {found} CPIC sites found, {missing} not present in gnomAD (absent is not the same as frequency zero)")


if __name__ == "__main__":
    main()
