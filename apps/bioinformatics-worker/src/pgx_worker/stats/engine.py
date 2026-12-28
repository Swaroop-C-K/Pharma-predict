"""Runs the association analysis on a built cohort and assembles the result record (n, missingness, method, CIs, limitations, provenance)."""
from __future__ import annotations

import hashlib
import platform

import numpy as np
import scipy
import statsmodels

from . import STATS_NAME, STATS_VERSION
from .cohort import BINARY, Cohort, Params
from . import methods as m


def _mask(n: int, thr: int):
    return n if n >= thr else f"<{thr}"


def _limitations(p: Params, c: Cohort, origin: str, assigned: bool) -> list[str]:
    lim = [
        "Associations only. This analysis cannot show that a genotype causes a response; confounding, indication and reverse causation are not excluded.",
        "Research use only. Nothing here is a diagnosis, a dosing recommendation or prescribing advice.",
        "Observational data: no randomisation. Adjustment is limited to the listed covariates, and only when the model is fitted.",
        "One treatment record per participant is analysed (the latest start date) so observations are independent.",
        "Groups are the table phenotypes reported by the interpretation step; participants with unresolved or conflicting genotype results are excluded, which can bias results if resolution depends on the outcome.",
        f"Multiple testing: Benjamini-Hochberg adjustment covers the contrasts within this analysis only, not other analyses run on the same data (family size is stated).",
        f"Small-cell rule: groups with fewer than {p.min_cell} participants are not analysed or shown; displayed event counts below {p.min_cell} are masked. P-values, odds ratios and intervals use exact counts, so results must pass a disclosure review before being shared.",
    ]
    if p.endpoint == "RESPONSE_IMPROVED":
        lim.append("Endpoint coded as improved (response category IMPROVED) versus not improved (UNCHANGED or WORSENED); UNKNOWN responses are excluded. The endpoint definition is a placeholder pending owner approval.")
    if p.endpoint == "ADVERSE_EFFECT":
        lim.append("Endpoint: any recorded adverse effect versus an assessed record with none; participants whose adverse effects were not assessed are excluded.")
    if p.endpoint == "CHANGE_SCORE":
        lim.append(f"Endpoint: follow-up minus baseline on one scale ({c.scale}); rank-based tests are used. The meaning of the scale and its direction of benefit is not interpreted here.")
    if origin != "REAL":
        lim.append("Synthetic data: the cohort was generated with an artificial, documented effect built in. Results demonstrate the pipeline and must not be read as biology.")
    if assigned:
        lim.append("Genotype results for this cohort were assigned by the data generator (SYNTHETIC_ASSIGNED), not called from sequence data.")
    return lim


def analyse(p: Params, c: Cohort, extra_prov: dict | None = None, n_available_start: int | None = None) -> dict:
    rows = c.rows
    n = len(rows)
    ref_default = f"{p.gene} Normal Metabolizer"
    reference = p.reference_group or ref_default
    groups = sorted({r["group"] for r in rows}, key=lambda g: (g != reference, g))
    origin = "SYNTHETIC" if all(r["is_synthetic"] for r in rows) and rows else ("MIXED" if any(r["is_synthetic"] for r in rows) else "REAL")
    assigned = "SYNTHETIC_ASSIGNED" in c.methods
    warnings: list[str] = []
    res: dict = {"analysis": {"gene": p.gene, "medication": p.medication, "endpoint": p.endpoint, "reference_group": reference, "min_cell": p.min_cell, "include_limited_genotypes": p.include_limited},
                 "data_origin": origin, "n_analysed": n, "exclusions": c.steps, "groups": [], "contrasts": [], "omnibus": None, "model": None, "missingness": {}}

    thr = p.min_cell
    if n < 2 * thr or len(groups) < 2:
        res["status"] = "NOT_ANALYSABLE"
        warnings.append("Too few participants or fewer than two phenotype groups remain after exclusions; no tests were run.")
    else:
        res["status"] = "OK"
        if reference not in groups:
            warnings.append(f"Reference group '{reference}' is absent or suppressed; only the omnibus test is reported.")
        if p.endpoint in BINARY:
            tab = {}
            for g in groups:
                ys = [r["y"] for r in rows if r["group"] == g]
                k, ng = sum(ys), len(ys)
                lo, hi = m.wilson(k, ng)
                masked = 0 < k < thr or 0 < ng - k < thr
                tab[g] = (k, ng)
                res["groups"].append({"group": g, "n": ng, "events": (f"<{thr}" if 0 < k < thr else k), "proportion": None if masked else round(k / ng, 4),
                                      "ci95": None if masked else [round(lo, 4), round(hi, 4)], "ci_method": "Wilson score", "cell_masked": masked})
            res["omnibus"] = m.chi2_omnibus([[k, ng - k] for k, ng in tab.values()])
            if reference in tab:
                kr, nr = tab[reference]
                pvals = []
                for g in groups:
                    if g == reference:
                        continue
                    k, ng = tab[g]
                    f = m.odds_ratio_fisher(k, ng - k, kr, nr - kr)
                    d, dlo, dhi = m.newcombe_rd(k, ng, kr, nr)
                    res["contrasts"].append({"group": g, "versus": reference, "cell_masked": any(x["cell_masked"] for x in res["groups"] if x["group"] in (g, reference)), "n_group": ng, "n_reference": nr, "risk_difference": round(d, 4), "rd_ci95": [round(dlo, 4), round(dhi, 4)],
                                             "rd_ci_method": "Newcombe hybrid score", "odds_ratio": round(f["odds_ratio"], 3), "or_ci95": [round(f["or_ci_low"], 3), round(f["or_ci_high"], 3)],
                                             "or_ci_method": "Woolf (log) interval" + ("; 0.5 added to each cell (zero cell)" if f["or_zero_cell_correction"] else ""),
                                             "p_value": f["p_value"], "test": "Fisher exact, two-sided"})
                    pvals.append(f["p_value"])
                for ct, q in zip(res["contrasts"], m.benjamini_hochberg(pvals)):
                    ct["p_adjusted_bh"] = q
                res["multiplicity"] = {"method": "Benjamini-Hochberg FDR", "family_size": len(pvals)}
            # adjusted model
            cov_names = {"age": "age_at_collection", "adherence": "adherence_measure", "dose": "dose_value"}
            miss = {k: sum(1 for r in rows if r.get(col) is None) for k, col in cov_names.items()}
            res["missingness"] = {k: {"n_missing": v, "pct": round(100 * v / n, 1)} for k, v in miss.items()}
            usable = {k: col for k, col in cov_names.items() if miss[k] < n}
            cc = [r for r in rows if all(r.get(col) is not None for col in usable.values())]
            if reference in groups and cc:
                res["model"] = m.logistic_adjusted([r["y"] for r in cc], [r["group"] for r in cc], reference, {k: [float(r[col]) for r in cc] for k, col in usable.items()})
                res["model"]["complete_cases_dropped"] = n - len(cc)
            else:
                res["model"] = {"fitted": False, "reason": "no reference group or no complete cases"}
        else:
            vals = {g: [r["value"] for r in rows if r["group"] == g] for g in groups}
            for g in groups:
                res["groups"].append({"group": g, "n": len(vals[g]), **m.five_number(vals[g]), "summary": "median, quartiles, range of (follow-up - baseline)"})
            res["omnibus"] = m.kruskal(list(vals.values()))
            if reference in vals:
                pv = []
                for g in groups:
                    if g == reference:
                        continue
                    mw = m.mann_whitney_median_diff(vals[g], vals[reference])
                    res["contrasts"].append({"group": g, "versus": reference, "n_group": len(vals[g]), "n_reference": len(vals[reference]), **mw, "test": "Mann-Whitney U, two-sided",
                                             "diff_ci_method": "bootstrap percentile of median difference"})
                    pv.append(mw["p_value"])
                for ct, q in zip(res["contrasts"], m.benjamini_hochberg(pv)):
                    ct["p_adjusted_bh"] = q
                res["multiplicity"] = {"method": "Benjamini-Hochberg FDR", "family_size": len(pv)}
            res["model"] = {"fitted": False, "reason": "regression is only offered for binary endpoints"}
        res["missingness"]["note"] = "Covariate missingness among analysed participants. Outcome and genotype missingness are shown as exclusions."

    n_start = c.steps[0]["n_remaining"] if c.steps else 0
    res["n"] = {"records_for_medication": n_start, "analysed": n}
    res["method"] = ("Cohort built with logged exclusions; Wilson CIs per group; Fisher exact contrasts against the reference group with Woolf OR CIs and Newcombe risk-difference CIs; "
                     "Pearson chi-square omnibus when valid; Benjamini-Hochberg across contrasts; optional logistic regression when events per parameter allow." if p.endpoint in BINARY else
                     "Cohort built with logged exclusions; Kruskal-Wallis omnibus; Mann-Whitney U contrasts against the reference group with bootstrap CIs for the median difference; Benjamini-Hochberg across contrasts.")
    res["limitations"] = _limitations(p, c, origin, assigned)
    res["warnings"] = warnings
    fp = hashlib.sha256(",".join(sorted(str(r["treatment_id"]) for r in rows)).encode()).hexdigest()
    res["provenance"] = {"pipeline": {"name": STATS_NAME, "version": STATS_VERSION},
                         "libraries": {"python": platform.python_version(), "numpy": np.__version__, "scipy": scipy.__version__, "statsmodels": statsmodels.__version__},
                         "genotype_methods": sorted(c.methods), "knowledge_base_versions": sorted(c.kb_versions), "cohort_fingerprint_sha256": fp, **(extra_prov or {})}
    return res
