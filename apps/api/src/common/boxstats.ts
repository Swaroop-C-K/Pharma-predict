// Five-number summary with Tukey fences, for box plots. Quantiles use linear interpolation (the common "type 7" definition).
export interface BoxSummary { n: number; min: number; q1: number; median: number; q3: number; max: number; whiskerLow: number; whiskerHigh: number; outliers: number[]; }

export function quantile(sorted: number[], p: number): number {
  if (sorted.length === 0) throw new Error("empty sample");
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx), hi = Math.ceil(idx);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

/** Whiskers reach the most extreme observations within 1.5 x IQR of the box; anything beyond is an outlier point. */
export function boxSummary(values: number[], maxOutliers = 200): BoxSummary {
  const v = values.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (v.length === 0) throw new Error("empty sample");
  const q1 = quantile(v, 0.25), median = quantile(v, 0.5), q3 = quantile(v, 0.75);
  const iqr = q3 - q1, lowFence = q1 - 1.5 * iqr, highFence = q3 + 1.5 * iqr;
  const inside = v.filter((x) => x >= lowFence && x <= highFence);
  return {
    n: v.length, min: v[0], q1, median, q3, max: v[v.length - 1],
    whiskerLow: inside[0], whiskerHigh: inside[inside.length - 1],
    outliers: v.filter((x) => x < lowFence || x > highFence).slice(0, maxOutliers),
  };
}
