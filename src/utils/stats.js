export const sum = (a) => a.reduce((x, y) => x + y, 0);
export const mean = (a) => (a.length ? sum(a) / a.length : NaN);

export function quantile(a, q) {
  if (!a.length) return NaN;
  const s = [...a].sort((x, y) => x - y);
  const pos = (s.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return s[lo] + (s[hi] - s[lo]) * (pos - lo);
}
export const median = (a) => quantile(a, 0.5);

export function sd(a) {
  if (a.length < 2) return NaN;
  const m = mean(a);
  return Math.sqrt(sum(a.map((x) => (x - m) ** 2)) / (a.length - 1));
}

/** Coefficient of variation in percent. */
export function cv(a) {
  const m = mean(a);
  const s = sd(a);
  return m ? (s / m) * 100 : NaN;
}

export function pearson(x, y) {
  const n = x.length;
  if (n < 3) return NaN;
  const mx = mean(x);
  const my = mean(y);
  let num = 0, dx = 0, dy = 0;
  for (let i = 0; i < n; i++) {
    num += (x[i] - mx) * (y[i] - my);
    dx += (x[i] - mx) ** 2;
    dy += (y[i] - my) ** 2;
  }
  return dx && dy ? num / Math.sqrt(dx * dy) : NaN;
}

export const fmt = (v, d = 1) => (Number.isFinite(v) ? v.toFixed(d) : '-');

export function groupBy(arr, fn) {
  const m = new Map();
  for (const x of arr) {
    const k = fn(x);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(x);
  }
  return m;
}

const col = (rows, key) => rows.map((r) => r[key]);
const block = (a) => ({
  mean: mean(a), median: median(a), sd: sd(a), cv: cv(a),
  min: a.length ? Math.min(...a) : NaN, max: a.length ? Math.max(...a) : NaN,
  q1: quantile(a, 0.25), q3: quantile(a, 0.75),
});

/** Summary statistics for a set of derived records. */
export function summarize(rows) {
  return {
    n: rows.length,
    onset: block(col(rows, 'onsetMin')),
    duration: block(col(rows, 'durationHr')),
    improvement: block(col(rows, 'improvement')),
    improvementPct: mean(col(rows, 'improvementPct')),
    baseline: mean(col(rows, 'baselineScore')),
    after: mean(col(rows, 'afterScore')),
    anySideEffect: rows.length ? rows.filter((r) => r.sideEffects.length).length / rows.length : NaN,
  };
}
