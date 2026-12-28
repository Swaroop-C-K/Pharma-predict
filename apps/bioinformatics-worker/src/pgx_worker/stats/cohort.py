"""Builds the analysis cohort from raw rows and logs every exclusion in order (a waterfall). Pure: no database access."""
from __future__ import annotations

from dataclasses import dataclass, field

ENDPOINTS = ("RESPONSE_IMPROVED", "ADVERSE_EFFECT", "CHANGE_SCORE")
BINARY = ("RESPONSE_IMPROVED", "ADVERSE_EFFECT")


@dataclass
class Params:
    gene: str
    medication: str
    endpoint: str
    min_cell: int = 5
    include_limited: bool = False
    reference_group: str | None = None   # default "<GENE> Normal Metabolizer"

    def validate(self):
        if self.endpoint not in ENDPOINTS:
            raise ValueError(f"unknown endpoint {self.endpoint}")
        if self.min_cell < 5:
            raise ValueError("minCell may not be lowered below 5")


@dataclass
class Cohort:
    rows: list[dict] = field(default_factory=list)
    steps: list[dict] = field(default_factory=list)
    scale: str | None = None
    methods: set = field(default_factory=set)
    kb_versions: set = field(default_factory=set)
    suppressed_groups: int = 0


def _step(c: Cohort, code: str, text: str, before: int, after: int, mask: bool = False):
    c.steps.append({"step": code, "description": text, "n_excluded": ("<5" if mask and 0 < before - after else before - after), "n_remaining": after})


def build(p: Params, treatments: list[dict], responses: dict, interps: list[dict], consents: dict) -> Cohort:
    """treatments: rows for the medication. responses: treatment_id -> latest response row. interps: all interpretations of the gene for
    those participants. consents: participant_id -> latest consent status."""
    p.validate()
    c = Cohort()
    n0 = len(treatments)
    c.steps.append({"step": "START", "description": f"Treatment records for {p.medication}", "n_excluded": 0, "n_remaining": n0})

    # one treatment per participant (latest start date; ties broken by id) so observations are independent
    latest: dict = {}
    for t in treatments:
        k = t["participant_id"]
        key = (t["start_date"] is not None, t["start_date"] or 0, str(t["treatment_id"]))
        if k not in latest or key > latest[k][0]:
            latest[k] = (key, t)
    rows = [v[1] for v in latest.values()]
    _step(c, "REPEAT_TREATMENT", "Participants with more than one record for this medication: only the latest is kept", n0, len(rows))

    keep = [r for r in rows if consents.get(r["participant_id"]) == "GIVEN"]
    _step(c, "CONSENT_NOT_GIVEN", "Latest consent is missing or withdrawn", len(rows), len(keep)); rows = keep

    # latest interpretation per test, then per participant
    per_test: dict = {}
    for i in interps:
        k = (i["participant_id"], i["genetic_test_id"])
        if k not in per_test or i["created_at"] > per_test[k]["created_at"]:
            per_test[k] = i
    by_part: dict = {}
    for (pid, _t), i in per_test.items():
        by_part.setdefault(pid, []).append(i)
    keep = [r for r in rows if r["participant_id"] in by_part]
    _step(c, "NO_GENOTYPE_RESULT", f"No {p.gene} interpretation on file", len(rows), len(keep)); rows = keep

    keep = []
    for r in rows:
        distinct = {(i["confidence_status"], i["phenotype"]) for i in by_part[r["participant_id"]]}
        if len(distinct) == 1:
            keep.append(r)
    _step(c, "CONFLICTING_GENOTYPE_RESULTS", "Different tests for the same participant gave different results", len(rows), len(keep)); rows = keep

    ok = {"HIGH"} | ({"LIMITED"} if p.include_limited else set())
    keep = []
    for r in rows:
        i = by_part[r["participant_id"]][0]
        if i["confidence_status"] in ok and i["phenotype"]:
            r["group"] = i["phenotype"]
            c.methods.add(i["interpretation_method"].split(" ")[0].split(":")[0].split("/")[0])
            c.kb_versions.add(i["knowledge_base_version"])
            keep.append(r)
    _step(c, "GENOTYPE_NOT_RESOLVED", "Genotype result unresolved (or LIMITED and not requested): no phenotype group", len(rows), len(keep)); rows = keep

    # outcome
    out = []
    for r in rows:
        resp = responses.get(r["treatment_id"])
        r["_resp"] = resp
        if not resp:
            continue
        if p.endpoint == "RESPONSE_IMPROVED":
            if resp["response_category"] == "UNKNOWN":
                continue
            r["y"] = 1 if resp["response_category"] == "IMPROVED" else 0
        elif p.endpoint == "ADVERSE_EFFECT":
            ae = resp["adverse_effects"]
            if ae is None:
                continue
            r["y"] = 1 if len(ae) > 0 else 0
        else:
            if resp["baseline_measure"] is None or resp["followup_measure"] is None:
                continue
            r["value"] = float(resp["followup_measure"]) - float(resp["baseline_measure"])
        out.append(r)
    _step(c, "OUTCOME_NOT_AVAILABLE", {"RESPONSE_IMPROVED": "No follow-up response, or response UNKNOWN", "ADVERSE_EFFECT": "Adverse effects not assessed (null)",
                                      "CHANGE_SCORE": "Baseline or follow-up measure missing"}[p.endpoint], len(rows), len(out)); rows = out

    if p.endpoint == "CHANGE_SCORE":  # scores on different scales cannot be pooled
        from collections import Counter
        counts = Counter(r["_resp"]["scale_name"] for r in rows)
        if counts:
            c.scale = counts.most_common(1)[0][0]
        keep = [r for r in rows if r["_resp"]["scale_name"] == c.scale]
        _step(c, "NOT_PRIMARY_SCALE", f"Measured on a scale other than the most common one ({c.scale})", len(rows), len(keep)); rows = keep

    # small-cell suppression: groups under the threshold are dropped and not reported individually
    sizes: dict = {}
    for r in rows:
        sizes[r["group"]] = sizes.get(r["group"], 0) + 1
    small = {g for g, n in sizes.items() if n < p.min_cell}
    keep = [r for r in rows if r["group"] not in small]
    c.suppressed_groups = len(small)
    _step(c, "SMALL_GROUP_SUPPRESSED", f"Phenotype groups with fewer than {p.min_cell} participants are not analysed or shown", len(rows), len(keep), mask=True)
    if small:  # do not let the preceding remaining count reveal the suppressed total by subtraction
        c.steps[-2]["n_remaining"] = None
    c.rows = keep
    return c
