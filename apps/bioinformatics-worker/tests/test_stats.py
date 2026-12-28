"""Statistics tests against values worked out independently (by hand or from published examples), plus planted-data cohort tests."""
import datetime as dt
import math

import pytest

from pgx_worker.stats import cohort as sc, engine as se, methods as m


# ---------- methods: known values ----------
def test_wilson_matches_hand_calculation():
    lo, hi = m.wilson(5, 10)  # centre 0.5, z=1.959964: published value 0.2366-0.7634
    assert lo == pytest.approx(0.2366, abs=5e-4) and hi == pytest.approx(0.7634, abs=5e-4)
    lo0, hi0 = m.wilson(0, 20)
    assert lo0 == 0.0 and hi0 == pytest.approx(0.1611, abs=5e-4)


def test_fisher_tea_tasting_example():
    f = m.odds_ratio_fisher(3, 1, 1, 3)  # Fisher's lady tasting tea: two-sided p = 0.4857
    assert f["p_value"] == pytest.approx(0.4857, abs=1e-4) and f["odds_ratio"] == pytest.approx(9.0) and not f["or_zero_cell_correction"]


def test_woolf_ci_by_hand():
    f = m.odds_ratio_fisher(10, 20, 5, 40)  # OR = 4, se = sqrt(.1+.05+.2+.025)
    se_ = math.sqrt(0.375)
    assert f["odds_ratio"] == pytest.approx(4.0)
    assert f["or_ci_low"] == pytest.approx(math.exp(math.log(4) - 1.959964 * se_), rel=1e-4)
    assert f["or_ci_high"] == pytest.approx(math.exp(math.log(4) + 1.959964 * se_), rel=1e-4)


def test_zero_cell_uses_haldane_correction_and_says_so():
    f = m.odds_ratio_fisher(8, 0, 2, 6)
    assert f["or_zero_cell_correction"] and math.isfinite(f["odds_ratio"]) and f["or_ci_low"] > 0


def test_newcombe_risk_difference_properties():
    d, lo, hi = m.newcombe_rd(30, 40, 20, 40)  # 0.75 vs 0.5
    assert d == pytest.approx(0.25) and lo < d < hi and -1 <= lo and hi <= 1
    assert lo == pytest.approx(0.0379, abs=1e-3) and hi == pytest.approx(0.4333, abs=1e-3)  # hand-computed from Wilson bounds (.598,.858) and (.352,.648)


def test_benjamini_hochberg_hand_example():
    assert m.benjamini_hochberg([0.01, 0.04, 0.03, 0.005]) == pytest.approx([0.02, 0.04, 0.04, 0.02])
    assert m.benjamini_hochberg([0.5]) == [0.5]


def test_chi2_omnibus_known_table_and_validity_rule():
    r = m.chi2_omnibus([[20, 20], [30, 10]])  # chi2 = 5.333, df 1, p = 0.0209
    assert r["statistic"] == pytest.approx(5.3333, abs=1e-3) and r["p_value"] == pytest.approx(0.0209, abs=5e-4) and r["valid"]
    small = m.chi2_omnibus([[1, 5], [5, 1]])
    assert small["valid"] is False and small["p_value"] is None


def test_kruskal_and_mann_whitney_known_cases():
    k = m.kruskal([[1, 2, 3, 4, 5], [6, 7, 8, 9, 10]])
    assert k["p_value"] == pytest.approx(0.0090, abs=1e-3)
    mw = m.mann_whitney_median_diff([6, 7, 8, 9, 10], [1, 2, 3, 4, 5])
    assert mw["median_difference"] == 5 and mw["p_value"] == pytest.approx(0.0079, abs=1e-3) and mw["diff_ci_low"] <= 5 <= mw["diff_ci_high"]
    assert mw == m.mann_whitney_median_diff([6, 7, 8, 9, 10], [1, 2, 3, 4, 5])  # seeded: reproducible


def test_logistic_refuses_when_events_per_parameter_too_low():
    y = [1] * 6 + [0] * 24
    r = m.logistic_adjusted(y, ["A"] * 15 + ["B"] * 15, "A", {})
    assert r["fitted"] is False and "events per parameter" in r["reason"]


def test_logistic_recovers_planted_odds_ratio():
    import random
    rng = random.Random(7)
    g, y = [], []
    for grp, p in (("REF", 0.30), ("ALT", 0.60)):
        for _ in range(400):
            g.append(grp); y.append(1 if rng.random() < p else 0)
    r = m.logistic_adjusted(y, g, "REF", {})
    assert r["fitted"]
    t = r["terms"][0]
    assert t["or_ci_low"] < (0.6 / 0.4) / (0.3 / 0.7) < t["or_ci_high"]  # true OR 3.5 lies inside the 95% CI


# ---------- cohort + engine on planted data ----------
def make(n_by_group, events_by_group, gene="G", status="HIGH", start=0):
    treatments, responses, interps, consents = [], {}, [], {}
    i = start
    for grp, n in n_by_group.items():
        for j in range(n):
            pid, tid, test = f"p{i}", f"t{i}", f"x{i}"
            treatments.append({"treatment_id": tid, "participant_id": pid, "start_date": dt.date(2025, 1, 1), "dose_value": 10 + (i % 7), "adherence_measure": 0.5 + (i % 5) / 10,
                               "age_at_collection": 30 + (i % 40), "sex_recorded": "F", "is_synthetic": True})
            responses[tid] = {"response_category": "IMPROVED" if j < events_by_group[grp] else "UNCHANGED", "baseline_measure": 20, "followup_measure": 10 + j % 5, "scale_name": "s", "adverse_effects": [] if j % 4 else [{"term": "x"}]}
            interps.append({"participant_id": pid, "genetic_test_id": test, "confidence_status": status, "phenotype": grp, "knowledge_base_version": "kb1", "interpretation_method": "SYNTHETIC_ASSIGNED (x)", "created_at": dt.datetime(2026, 1, 1)})
            consents[pid] = "GIVEN"
            i += 1
    return treatments, responses, interps, consents


P = dict(gene="G", medication="d", endpoint="RESPONSE_IMPROVED")
REF = "G Normal Metabolizer"


def test_planted_effect_is_found_with_correct_counts_and_exclusion_log():
    t, r, i, c = make({REF: 60, "G Poor Metabolizer": 40}, {REF: 30, "G Poor Metabolizer": 10})
    coh = sc.build(sc.Params(**P), t, r, i, c)
    res = se.analyse(sc.Params(**P), coh)
    assert res["status"] == "OK" and res["n_analysed"] == 100 and coh.steps[0]["n_remaining"] == 100
    g = {x["group"]: x for x in res["groups"]}
    assert g[REF]["events"] == 30 and g[REF]["proportion"] == 0.5 and g["G Poor Metabolizer"]["proportion"] == 0.25
    ct = res["contrasts"][0]
    assert ct["odds_ratio"] == pytest.approx((10 * 30) / (30 * 30) , rel=1e-6) or ct["odds_ratio"] == pytest.approx(0.333, abs=1e-3)
    assert ct["p_adjusted_bh"] == pytest.approx(ct["p_value"]) and 0 < ct["p_value"] < 0.05
    assert res["multiplicity"]["family_size"] == 1
    for k in ["n", "missingness", "method", "limitations", "provenance", "exclusions", "groups"]:
        assert k in res
    assert any("Associations only" in x for x in res["limitations"]) and any("Synthetic data" in x for x in res["limitations"]) and any("assigned by the data generator" in x for x in res["limitations"])
    assert res["provenance"]["cohort_fingerprint_sha256"] and res["provenance"]["pipeline"]["name"] == "stats-analysis"


def test_waterfall_counts_each_exclusion_reason():
    t, r, i, c = make({REF: 30, "G Poor Metabolizer": 30}, {REF: 15, "G Poor Metabolizer": 15})
    c["p0"] = "WITHDRAWN"                                   # consent
    i = [x for x in i if x["participant_id"] != "p1"]       # no genotype
    for x in i:
        if x["participant_id"] == "p2": x["confidence_status"], x["phenotype"] = "UNRESOLVED", None
    dup = dict(t[3]); dup["treatment_id"] = "dup"; dup["start_date"] = dt.date(2020, 1, 1); t.append(dup); r["dup"] = r["t3"]   # older repeat -> dropped
    r["t4"]["response_category"] = "UNKNOWN"                # outcome unavailable
    del r["t5"]                                             # no response at all
    coh = sc.build(sc.Params(**P), t, r, i, c)
    s = {x["step"]: x for x in coh.steps}
    assert s["START"]["n_remaining"] == 61
    assert s["REPEAT_TREATMENT"]["n_excluded"] == 1 and s["CONSENT_NOT_GIVEN"]["n_excluded"] == 1 and s["NO_GENOTYPE_RESULT"]["n_excluded"] == 1
    assert s["GENOTYPE_NOT_RESOLVED"]["n_excluded"] == 1 and s["OUTCOME_NOT_AVAILABLE"]["n_excluded"] == 2
    assert len(coh.rows) == 60 - 1 - 1 - 1 - 2 and "dup" not in {x["treatment_id"] for x in coh.rows}


def test_conflicting_genotype_tests_are_excluded():
    t, r, i, c = make({REF: 30, "G Poor Metabolizer": 30}, {REF: 15, "G Poor Metabolizer": 15})
    i.append({**i[0], "genetic_test_id": "other", "phenotype": "G Poor Metabolizer"})
    coh = sc.build(sc.Params(**P), t, r, i, c)
    assert {x["step"]: x for x in coh.steps}["CONFLICTING_GENOTYPE_RESULTS"]["n_excluded"] == 1


def test_limited_genotypes_only_when_requested():
    t, r, i, c = make({REF: 30, "G Poor Metabolizer": 30}, {REF: 15, "G Poor Metabolizer": 15}, status="LIMITED")
    assert sc.build(sc.Params(**P), t, r, i, c).rows == []
    assert len(sc.build(sc.Params(**P, include_limited=True), t, r, i, c).rows) == 60


def test_small_groups_are_suppressed_and_not_revealed():
    t, r, i, c = make({REF: 50, "G Poor Metabolizer": 3}, {REF: 25, "G Poor Metabolizer": 1})
    coh = sc.build(sc.Params(**P), t, r, i, c)
    step = coh.steps[-1]
    assert step["step"] == "SMALL_GROUP_SUPPRESSED" and step["n_excluded"] == "<5" and coh.steps[-2]["n_remaining"] is None
    res = se.analyse(sc.Params(**P), coh)
    assert [g["group"] for g in res["groups"]] == [REF] or res["status"] == "NOT_ANALYSABLE"
    assert "Poor" not in str(res["groups"])


def test_cell_counts_below_threshold_are_masked_in_display():
    t, r, i, c = make({REF: 40, "G Poor Metabolizer": 40}, {REF: 20, "G Poor Metabolizer": 2})
    res = se.analyse(sc.Params(**P), sc.build(sc.Params(**P), t, r, i, c))
    g = {x["group"]: x for x in res["groups"]}["G Poor Metabolizer"]
    assert g["events"] == "<5" and g["proportion"] is None and g["ci95"] is None and g["cell_masked"]


def test_min_cell_cannot_be_lowered_below_five():
    with pytest.raises(ValueError):
        sc.Params(**P, min_cell=3).validate()


def test_tiny_cohort_is_reported_as_not_analysable_not_forced():
    t, r, i, c = make({REF: 6, "G Poor Metabolizer": 4}, {REF: 3, "G Poor Metabolizer": 2})
    res = se.analyse(sc.Params(**P), sc.build(sc.Params(**P), t, r, i, c))
    assert res["status"] == "NOT_ANALYSABLE" and res["contrasts"] == [] and res["warnings"]


def test_continuous_endpoint_uses_rank_tests():
    t, r, i, c = make({REF: 30, "G Poor Metabolizer": 30}, {REF: 15, "G Poor Metabolizer": 15})
    for tid, resp in r.items():
        poor = int(tid[1:]) >= 30
        resp["followup_measure"] = 20 - (10 if poor else 2) - (int(tid[1:]) % 3)
    p = sc.Params(gene="G", medication="d", endpoint="CHANGE_SCORE")
    res = se.analyse(p, sc.build(p, t, r, i, c))
    assert res["omnibus"]["test"].startswith("Kruskal") and res["contrasts"][0]["test"].startswith("Mann-Whitney")
    assert res["contrasts"][0]["median_difference"] < 0 and res["contrasts"][0]["p_value"] < 0.001 and res["model"]["fitted"] is False


def test_model_is_fitted_only_with_enough_events():
    t, r, i, c = make({REF: 200, "G Poor Metabolizer": 200}, {REF: 100, "G Poor Metabolizer": 60})
    res = se.analyse(sc.Params(**P), sc.build(sc.Params(**P), t, r, i, c))
    assert res["model"]["fitted"] is True and res["model"]["n_model"] == 400
    t, r, i, c = make({REF: 30, "G Poor Metabolizer": 30}, {REF: 15, "G Poor Metabolizer": 8})
    assert se.analyse(sc.Params(**P), sc.build(sc.Params(**P), t, r, i, c))["model"]["fitted"] is False
