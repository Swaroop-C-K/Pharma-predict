"""Statistical building blocks. Pure functions on counts/arrays. All intervals are two-sided 95% unless stated.
Every function documents the exact method so the result record can name it."""
from __future__ import annotations

import math

import numpy as np
from scipy import stats as st

Z95 = st.norm.ppf(0.975)


def wilson(k: int, n: int, z: float = Z95) -> tuple[float, float]:
    """Wilson score interval for a binomial proportion."""
    if n <= 0:
        raise ValueError("n must be positive")
    p = k / n
    d = 1 + z * z / n
    centre = (p + z * z / (2 * n)) / d
    half = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return max(0.0, centre - half), min(1.0, centre + half)


def newcombe_rd(k1: int, n1: int, k2: int, n2: int) -> tuple[float, float, float]:
    """Risk difference p1-p2 with Newcombe's hybrid-score interval (method 10 in Newcombe 1998)."""
    p1, p2 = k1 / n1, k2 / n2
    l1, u1 = wilson(k1, n1)
    l2, u2 = wilson(k2, n2)
    d = p1 - p2
    lo = d - math.sqrt((p1 - l1) ** 2 + (u2 - p2) ** 2)
    hi = d + math.sqrt((u1 - p1) ** 2 + (p2 - l2) ** 2)
    return d, max(-1.0, lo), min(1.0, hi)


def odds_ratio_fisher(a: int, b: int, c: int, d: int) -> dict:
    """2x2 table [[a,b],[c,d]] = [[events, non-events] group; [events, non-events] reference].
    p: Fisher exact two-sided. OR: sample odds ratio with the Haldane-Anscombe 0.5 correction if any cell is 0. CI: Woolf (log) interval."""
    p = float(st.fisher_exact([[a, b], [c, d]], alternative="two-sided").pvalue)
    corrected = 0 in (a, b, c, d)
    aa, bb, cc, dd = (x + 0.5 for x in (a, b, c, d)) if corrected else (a, b, c, d)
    orr = (aa * dd) / (bb * cc)
    se = math.sqrt(1 / aa + 1 / bb + 1 / cc + 1 / dd)
    return {"p_value": p, "odds_ratio": orr, "or_ci_low": math.exp(math.log(orr) - Z95 * se), "or_ci_high": math.exp(math.log(orr) + Z95 * se),
            "or_zero_cell_correction": corrected}


def chi2_omnibus(table: list[list[int]]) -> dict:
    """Pearson chi-square test of independence for a k x 2 table. Reported as valid only if every expected count is >= 5."""
    t = np.array(table, dtype=float)
    if t.shape[0] < 2 or (t.sum(axis=0) == 0).any():
        return {"test": "chi-square", "valid": False, "reason": "needs at least two groups and both outcomes present", "p_value": None}
    chi2, p, dof, exp = st.chi2_contingency(t, correction=False)
    ok = bool((exp >= 5).all())
    return {"test": "Pearson chi-square (no continuity correction)", "statistic": float(chi2), "df": int(dof), "min_expected_count": float(exp.min()),
            "valid": ok, "p_value": float(p) if ok else None, **({} if ok else {"reason": "an expected count is below 5; the approximation is not trusted"})}


def benjamini_hochberg(p: list[float]) -> list[float]:
    """Benjamini-Hochberg adjusted p-values (FDR), returned in input order."""
    m = len(p)
    order = sorted(range(m), key=lambda i: p[i])
    adj = [0.0] * m
    prev = 1.0
    for rank in range(m, 0, -1):
        i = order[rank - 1]
        prev = min(prev, p[i] * m / rank)
        adj[i] = prev
    return adj


def kruskal(groups: list[list[float]]) -> dict:
    if len(groups) < 2:
        return {"test": "Kruskal-Wallis", "valid": False, "reason": "needs at least two groups", "p_value": None}
    try:
        h, p = st.kruskal(*groups)
    except ValueError as e:  # all values identical
        return {"test": "Kruskal-Wallis", "valid": False, "reason": str(e), "p_value": None}
    return {"test": "Kruskal-Wallis H", "statistic": float(h), "df": len(groups) - 1, "valid": True, "p_value": float(p)}


def mann_whitney_median_diff(x: list[float], ref: list[float], seed: int = 20260101, reps: int = 2000) -> dict:
    """Mann-Whitney U (two-sided) plus the difference in medians (x - ref) with a percentile bootstrap 95% CI (fixed seed, recorded)."""
    u = st.mannwhitneyu(x, ref, alternative="two-sided")
    xa, ra = np.array(x, float), np.array(ref, float)
    rng = np.random.default_rng(seed)
    diffs = np.array([np.median(rng.choice(xa, len(xa))) - np.median(rng.choice(ra, len(ra))) for _ in range(reps)])
    lo, hi = np.percentile(diffs, [2.5, 97.5])
    return {"p_value": float(u.pvalue), "u": float(u.statistic), "median_difference": float(np.median(xa) - np.median(ra)),
            "diff_ci_low": float(lo), "diff_ci_high": float(hi), "bootstrap": {"method": "percentile", "reps": reps, "seed": seed}}


def five_number(x: list[float]) -> dict:
    a = np.array(x, float)
    q1, med, q3 = np.percentile(a, [25, 50, 75])
    return {"median": float(med), "q1": float(q1), "q3": float(q3), "min": float(a.min()), "max": float(a.max())}


def logistic_adjusted(y: list[int], groups: list[str], reference: str, covariates: dict[str, list[float]]) -> dict:
    """Logistic regression y ~ group (vs reference) + standardised covariates. Fitted only if events and non-events both
    reach 10 per estimated parameter; refuses on separation or non-convergence. Exploratory."""
    import statsmodels.api as sm
    from statsmodels.tools.sm_exceptions import PerfectSeparationError

    levels = sorted({g for g in groups if g != reference})
    n = len(y)
    n_params = len(levels) + len(covariates)
    events = int(sum(y))
    need = 10 * n_params
    if min(events, n - events) < need:
        return {"fitted": False, "reason": f"events per parameter too low: smaller outcome class has {min(events, n - events)}, needs at least {need} for {n_params} parameters",
                "n_model": n, "n_parameters": n_params}
    cols, names = [], []
    for lv in levels:
        cols.append([1.0 if g == lv else 0.0 for g in groups]); names.append(lv)
    for name, v in covariates.items():
        a = np.array(v, float)
        sd = a.std(ddof=1)
        if sd == 0:
            return {"fitted": False, "reason": f"covariate {name} has no variation", "n_model": n, "n_parameters": n_params}
        cols.append(list((a - a.mean()) / sd)); names.append(f"{name} (per SD)")
    X = sm.add_constant(np.column_stack(cols))
    try:
        res = sm.Logit(np.array(y, float), X).fit(disp=0, maxiter=200)
    except (PerfectSeparationError, np.linalg.LinAlgError) as e:
        return {"fitted": False, "reason": f"model could not be fitted ({type(e).__name__})", "n_model": n, "n_parameters": n_params}
    if not res.mle_retvals.get("converged", False) or (res.bse > 10).any():
        return {"fitted": False, "reason": "model did not converge or shows separation", "n_model": n, "n_parameters": n_params}
    ci = res.conf_int()
    terms = [{"term": nm, "odds_ratio": float(math.exp(res.params[i + 1])), "or_ci_low": float(math.exp(ci[i + 1][0])), "or_ci_high": float(math.exp(ci[i + 1][1])),
              "p_value": float(res.pvalues[i + 1])} for i, nm in enumerate(names)]
    return {"fitted": True, "n_model": n, "n_events": events, "n_parameters": n_params, "reference": reference, "terms": terms,
            "method": "logistic regression (statsmodels Logit, maximum likelihood); Wald 95% CI; exploratory, p-values not multiplicity-adjusted"}
