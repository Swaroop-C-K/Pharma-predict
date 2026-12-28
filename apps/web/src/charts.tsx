import { Bar, BarChart, Cell, CartesianGrid, ErrorBar, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

const axis = { fill: "var(--muted)", fontSize: 12 } as const;
const COLORS = ["var(--c1)", "var(--c2)", "var(--c3)", "var(--c4)", "var(--c5)"];
/** One colour per metabolizer phenotype, used by every chart and legend so the same group is the same colour everywhere. */
export const PHENOTYPES: { key: string; match: RegExp; label: string; color: string }[] = [
  { key: "ultra", match: /ultrarapid/i, label: "Ultrarapid", color: "var(--ph-ultra)" },
  { key: "rapid", match: /rapid/i, label: "Rapid", color: "var(--ph-rapid)" },
  { key: "normal", match: /normal/i, label: "Normal", color: "var(--ph-normal)" },
  { key: "inter", match: /intermediate/i, label: "Intermediate", color: "var(--ph-inter)" },
  { key: "poor", match: /poor/i, label: "Poor", color: "var(--ph-poor)" },
];
export const phenotypeColor = (name: string) => PHENOTYPES.find((p) => p.match.test(name))?.color ?? "var(--ph-unres)";
export function PhenotypeLegend() {
  return <div className="legend" aria-label="Phenotype colours">{[...PHENOTYPES, { key: "u", label: "Other", color: "var(--ph-unres)" }].map((p) => <span key={p.key}><i className="dot" style={{ background: p.color }} aria-hidden="true" />{p.label}</span>)}</div>;
}
const shortLabel = (s: string) => s.replace(/^CYP\w+\s/, "").replace(" Metabolizer", "");

/** Masked counts ("<5") are drawn as zero-height bars; the table beside every chart shows the masked text. */
const val = (n: number | string) => (typeof n === "number" ? n : 0);

export function CountBars({ data, label }: { data: { name: string; n: number | string }[]; label: string }) {
  const d = data.map((x) => ({ name: shortLabel(x.name), n: val(x.n) }));
  return (
    <div className="chart" role="img" aria-label={label}>
      <ResponsiveContainer><BarChart data={d} margin={{ top: 8, right: 8, bottom: 8, left: 0 }}>
        <CartesianGrid stroke="var(--line)" vertical={false} />
        <XAxis dataKey="name" tick={axis} interval={0} /><YAxis allowDecimals={false} tick={axis} />
        <Tooltip contentStyle={{ background: "var(--surface)", border: "1px solid var(--line)", color: "var(--ink)" }} />
        <Bar dataKey="n" name="Participants" radius={[6, 6, 0, 0]}>{d.map((_x, i) => <Cell key={i} fill={phenotypeColor(data[i].name)} />)}</Bar>
      </BarChart></ResponsiveContainer>
    </div>
  );
}

export function StackedByCategory({ rows, categories, label }: { rows: { name: string; [k: string]: number | string }[]; categories: string[]; label: string }) {
  const d = rows.map((r) => ({ ...r, ...Object.fromEntries(categories.map((c) => [c, val(r[c] as number | string)])) }));
  return (
    <div className="chart" role="img" aria-label={label}>
      <ResponsiveContainer><BarChart data={d} margin={{ top: 8, right: 8, bottom: 8, left: 0 }}>
        <CartesianGrid stroke="var(--line)" vertical={false} />
        <XAxis dataKey="name" tick={axis} /><YAxis allowDecimals={false} tick={axis} />
        <Tooltip contentStyle={{ background: "var(--surface)", border: "1px solid var(--line)", color: "var(--ink)" }} /><Legend wrapperStyle={{ color: "var(--muted)", fontSize: 12 }} />
        {categories.map((c, i) => <Bar key={c} dataKey={c} stackId="a" fill={COLORS[i % COLORS.length]} />)}
      </BarChart></ResponsiveContainer>
    </div>
  );
}

/** Proportions with their Wilson intervals. Groups whose cells were masked have no bar. */
export function ProportionBars({ groups, label }: { groups: { group: string; n: number; proportion: number | null; ci95: [number, number] | null }[]; label: string }) {
  const d = groups.filter((g) => g.proportion !== null && g.ci95).map((g) => ({ name: `${shortLabel(g.group)} (n=${g.n})`, p: g.proportion as number, err: [(g.proportion as number) - g.ci95![0], g.ci95![1] - (g.proportion as number)] }));
  if (d.length === 0) return <p className="muted">No group has enough data to chart.</p>;
  return (
    <div className="chart" role="img" aria-label={label}>
      <ResponsiveContainer><BarChart data={d} margin={{ top: 8, right: 8, bottom: 8, left: 0 }}>
        <CartesianGrid stroke="var(--line)" vertical={false} />
        <XAxis dataKey="name" tick={axis} interval={0} /><YAxis domain={[0, 1]} tick={axis} tickFormatter={(v) => `${Math.round(v * 100)}%`} />
        <Tooltip formatter={(v: number) => `${(v * 100).toFixed(1)}%`} contentStyle={{ background: "var(--surface)", border: "1px solid var(--line)", color: "var(--ink)" }} />
        <Bar dataKey="p" name="Proportion with outcome" fill="var(--c1)" radius={[6, 6, 0, 0]}><ErrorBar dataKey="err" width={6} stroke="var(--ink)" /></Bar>
      </BarChart></ResponsiveContainer>
    </div>
  );
}

/** Two frequencies per site side by side (this cohort vs gnomAD). */
export function CompareBars({ rows, label }: { rows: { name: string; a: number; b: number }[]; label: string }) {
  return (
    <div className="chart" role="img" aria-label={label}>
      <ResponsiveContainer><BarChart data={rows} margin={{ top: 8, right: 8, bottom: 8, left: 0 }}>
        <CartesianGrid stroke="var(--line)" vertical={false} />
        <XAxis dataKey="name" tick={axis} interval={0} /><YAxis domain={[0, 1]} tick={axis} tickFormatter={(v) => `${Math.round(v * 100)}%`} />
        <Tooltip formatter={(v: number) => `${(v * 100).toFixed(1)}%`} contentStyle={{ background: "var(--surface)", border: "1px solid var(--line)", color: "var(--ink)" }} /><Legend wrapperStyle={{ color: "var(--muted)", fontSize: 12 }} />
        <Bar dataKey="a" name="Imported cohort (1000 Genomes South Asian)" fill="var(--c1)" /><Bar dataKey="b" name="gnomAD South Asian" fill="var(--c2)" />
      </BarChart></ResponsiveContainer>
    </div>
  );
}


/* ---------- box plot ---------- */
export type BoxGroup = { group: string; n: number; min: number; q1: number; median: number; q3: number; max: number; whiskerLow: number; whiskerHigh: number; outliers: number[] };

/** Round tick values: 1, 2, 2.5 or 5 times a power of ten. */
export function niceTicks(lo: number, hi: number, target = 6): number[] {
  if (!(hi > lo)) { const d = Math.abs(lo) || 1; lo -= d / 2; hi += d / 2; }
  const raw = (hi - lo) / target, pow = 10 ** Math.floor(Math.log10(raw)), f = raw / pow;
  const step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * pow;
  const out: number[] = [];
  for (let k = Math.ceil(lo / step - 1e-9); k <= Math.floor(hi / step + 1e-9); k++) out.push(+(k * step).toPrecision(12)); // integer multiples avoid 0.6000000000000001
  return out;
}

const fmt = (v: number) => new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(v);

/** Coloured box plot: box = Q1 to Q3, line = median, whiskers with caps, dashed stems to outlier dots. One colour per phenotype. */
export function BoxPlot({ groups, yLabel, xLabel = "Phenotype", label }: { groups: BoxGroup[]; yLabel: string; xLabel?: string; label: string }) {
  if (groups.length === 0) return <p className="muted">No group has enough people to draw (groups under 5 are never shown).</p>;
  const W = 900, H = 440, m = { t: 22, r: 24, b: 78, l: 78 };
  const pw = W - m.l - m.r, ph = H - m.t - m.b;
  const vals = groups.flatMap((g) => [g.whiskerLow, g.whiskerHigh, ...g.outliers]);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  const pad = (hi - lo || Math.abs(hi) || 1) * 0.06; lo -= pad; hi += pad;
  const ticks = niceTicks(lo, hi); lo = Math.min(lo, ticks[0]); hi = Math.max(hi, ticks[ticks.length - 1]);
  const y = (v: number) => m.t + ph - ((v - lo) / (hi - lo)) * ph;
  const band = pw / groups.length, bw = Math.min(band * 0.56, 120);
  return (
    <figure style={{ margin: 0 }}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="boxplot" style={{ width: "100%", height: "auto", maxHeight: 460 }}>
        {ticks.map((t) => <g key={t}><line x1={m.l} x2={W - m.r} y1={y(t)} y2={y(t)} className="bp-grid" /><text x={m.l - 10} y={y(t) + 4} textAnchor="end" className="bp-tick">{fmt(t)}</text></g>)}
        <line x1={m.l} x2={m.l} y1={m.t} y2={m.t + ph} className="bp-axis" />
        <text transform={`translate(18 ${m.t + ph / 2}) rotate(-90)`} textAnchor="middle" className="bp-title">{yLabel}</text>
        <text x={m.l + pw / 2} y={H - 10} textAnchor="middle" className="bp-title">{xLabel}</text>
        {groups.map((g, i) => {
          const cx = m.l + band * i + band / 2, x0 = cx - bw / 2, color = phenotypeColor(g.group), cap = bw * 0.28;
          const tip = `${shortLabel(g.group)}: n=${g.n}, median ${fmt(g.median)}, Q1 ${fmt(g.q1)}, Q3 ${fmt(g.q3)}, whiskers ${fmt(g.whiskerLow)} to ${fmt(g.whiskerHigh)}, ${g.outliers.length} outlier${g.outliers.length === 1 ? "" : "s"}`;
          const above = g.outliers.filter((o) => o > g.whiskerHigh), below = g.outliers.filter((o) => o < g.whiskerLow);
          return (
            <g key={g.group} className="bp-group" style={{ ["--c" as string]: color }} tabIndex={0} aria-label={tip}>
              <title>{tip}</title>
              <line x1={cx} x2={cx} y1={y(g.whiskerHigh)} y2={y(g.q3)} className="bp-line" /><line x1={cx} x2={cx} y1={y(g.q1)} y2={y(g.whiskerLow)} className="bp-line" />
              <line x1={cx - cap} x2={cx + cap} y1={y(g.whiskerHigh)} y2={y(g.whiskerHigh)} className="bp-line" /><line x1={cx - cap} x2={cx + cap} y1={y(g.whiskerLow)} y2={y(g.whiskerLow)} className="bp-line" />
              {above.length > 0 && <line x1={cx} x2={cx} y1={y(g.whiskerHigh)} y2={y(Math.max(...above))} className="bp-line bp-dash" />}
              {below.length > 0 && <line x1={cx} x2={cx} y1={y(g.whiskerLow)} y2={y(Math.min(...below))} className="bp-line bp-dash" />}
              <rect x={x0} y={y(g.q3)} width={bw} height={Math.max(2, y(g.q1) - y(g.q3))} rx="3" className="bp-box" />
              <line x1={x0} x2={x0 + bw} y1={y(g.median)} y2={y(g.median)} className="bp-median" />
              {g.outliers.map((o, k) => <circle key={k} cx={cx} cy={y(o)} r="5.5" className="bp-outlier"><title>{`Outlier: ${fmt(o)}`}</title></circle>)}
              <text x={cx} y={m.t + ph + 24} textAnchor="middle" className="bp-cat">{shortLabel(g.group)}</text>
              <text x={cx} y={m.t + ph + 42} textAnchor="middle" className="bp-n">n = {g.n}</text>
            </g>
          );
        })}
      </svg>
    </figure>
  );
}
