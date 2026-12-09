import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis, ComposedChart } from 'recharts';
import { Card, Button, StatCard, Select, ChartTip } from '../components/ui.jsx';
import { useData } from '../context/DataContext.jsx';
import { summarize, fmt } from '../utils/stats.js';
import { medColor, CHART } from '../utils/colors.js';
import { rowsToCSV, downloadText, stamp } from '../utils/csv.js';

const axis = { fontSize: 12, fill: CHART.axis };
const MAX = 4;

function MiniBar({ title, data, unit, digits = 1, sub }) {
  return (
    <Card title={title} subtitle={sub}>
      <div className="chart chart-sm">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 20, right: 6, left: -18, bottom: 0 }}>
            <CartesianGrid stroke={CHART.grid} vertical={false} />
            <XAxis dataKey="name" tick={{ ...axis, fontSize: 11 }} tickLine={false} interval={0} />
            <YAxis tick={axis} tickLine={false} axisLine={false} domain={[0, (m) => Math.ceil(m * 1.15)]} />
            <Tooltip cursor={{ fill: 'rgba(15,163,163,.08)' }} content={<ChartTip unit={unit} digits={digits} extra={(d) => `n = ${d.n}`} />} />
            <Bar dataKey="value" name={title} radius={[6, 6, 0, 0]}>
              {data.map((d) => <Cell key={d.name} fill={d.color} />)}
              <LabelList dataKey="value" position="top" fontSize={11} fill={CHART.axis} formatter={(v) => fmt(v, digits)} />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}

export default function Compare({ params }) {
  const { records, medications, indications, notify } = useData();
  const initial = params.get('med');
  const [selected, setSelected] = useState(() => {
    if (initial && medications.includes(initial)) {
      const others = medications.filter((m) => m !== initial).slice(0, 2);
      return [initial, ...others];
    }
    return medications.slice(0, 3);
  });
  const [indication, setIndication] = useState('All');

  const toggle = (m) => setSelected((cur) => {
    if (cur.includes(m)) return cur.length > 2 ? cur.filter((x) => x !== m) : cur;
    return cur.length >= MAX ? cur : [...cur, m];
  });

  const pool = useMemo(() => (indication === 'All' ? records : records.filter((r) => r.indication === indication)), [records, indication]);
  const stats = useMemo(
    () => selected.map((m) => ({ medication: m, color: medColor(m, medications), s: summarize(pool.filter((r) => r.medication === m)) })),
    [selected, pool, medications]
  );
  const usable = stats.filter((x) => x.s.n > 0);
  const make = (get) => usable.map((x) => ({ name: x.medication, value: +get(x.s).toFixed(2), n: x.s.n, color: x.color }));

  // Box-style distribution of perceived duration, built from stacked bars
  const dist = usable.map((x) => {
    const d = x.s.duration;
    return {
      name: x.medication, color: x.color, n: x.s.n, min: d.min, q1: d.q1, med: d.median, q3: d.q3, max: d.max,
      base: d.min, lowWhisk: d.q1 - d.min, lowBox: d.median - d.q1, highBox: d.q3 - d.median, highWhisk: d.max - d.q3,
    };
  });

  const exportCsv = () => {
    const headers = ['medication', 'n', 'mean_onset_min', 'median_onset_min', 'mean_duration_h', 'median_duration_h', 'duration_sd_h', 'duration_cv_pct', 'mean_improvement_pts', 'mean_improvement_pct', 'share_any_side_effect_pct'];
    const rows = usable.map((x) => [x.medication, x.s.n, fmt(x.s.onset.mean, 1), fmt(x.s.onset.median, 1), fmt(x.s.duration.mean, 2), fmt(x.s.duration.median, 2), fmt(x.s.duration.sd, 2), fmt(x.s.duration.cv, 1), fmt(x.s.improvement.mean, 2), fmt(x.s.improvementPct, 1), fmt(x.s.anySideEffect * 100, 1)]);
    downloadText(`pharmapredict_comparison_${stamp()}.csv`, rowsToCSV(headers, rows));
    notify('Comparison summary exported to CSV');
  };

  return (
    <div className="stack">
      <Card title="Select medications" subtitle={`Choose 2 to ${MAX} medications to compare.`} actions={<Button icon="download" onClick={exportCsv} disabled={!usable.length}>Export comparison CSV</Button>}>
        <div className="picker">
          <div className="chips-pick" role="group" aria-label="Medications">
            {medications.map((m) => {
              const on = selected.includes(m);
              const disabled = !on && selected.length >= MAX;
              return (
                <button key={m} className={`pick ${on ? 'on' : ''}`} aria-pressed={on} disabled={disabled} onClick={() => toggle(m)}>
                  <span className="dot" style={{ background: medColor(m, medications) }} />{m}
                </button>
              );
            })}
          </div>
          <Select id="c-ind" label="Restrict to indication" value={indication} onChange={setIndication} options={['All', ...indications]} />
        </div>
        {indication === 'All' && (
          <p className="note mt"><b>Interpret with care:</b> medications in this dataset are used for different indications and doses. Restrict to a single indication to reduce (not remove) this confounding.</p>
        )}
      </Card>

      {!usable.length && <div className="empty">No responses for the selected medications under this indication. Try another combination.</div>}

      {usable.length > 0 && (
        <>
          <div className="compare-cards" style={{ '--cols': usable.length }}>
            {usable.map((x) => (
              <div key={x.medication} className="med-card" style={{ borderTopColor: x.color }}>
                <div className="med-card-head"><span className="dot" style={{ background: x.color }} /><h3>{x.medication}</h3><span className="muted small">n = {x.s.n}</span></div>
                <dl>
                  <div><dt>Onset (mean / median)</dt><dd>{fmt(x.s.onset.mean, 0)} / {fmt(x.s.onset.median, 0)} min</dd></div>
                  <div><dt>Benefit duration (mean / median)</dt><dd>{fmt(x.s.duration.mean)} / {fmt(x.s.duration.median)} h</dd></div>
                  <div><dt>Symptom improvement</dt><dd>{fmt(x.s.improvement.mean)} pts ({fmt(x.s.improvementPct, 0)}%)</dd></div>
                  <div><dt>Variability (CV of duration)</dt><dd>{fmt(x.s.duration.cv, 0)}%</dd></div>
                  <div><dt>Any side effect reported</dt><dd>{fmt(x.s.anySideEffect * 100, 0)}%</dd></div>
                </dl>
              </div>
            ))}
          </div>

          <div className="grid-2">
            <MiniBar title="Perceived benefit duration" sub="Mean hours" data={make((s) => s.duration.mean)} unit=" h" />
            <MiniBar title="Reported onset time" sub="Mean minutes until perceived relief" data={make((s) => s.onset.mean)} unit=" min" digits={0} />
            <MiniBar title="Reported symptom improvement" sub="Mean points on 0-10 scale (baseline minus after relief)" data={make((s) => s.improvement.mean)} unit=" pts" />
            <MiniBar title="Response variability" sub="Coefficient of variation of benefit duration (%)" data={make((s) => s.duration.cv)} unit="%" digits={0} />
          </div>

          <Card title="Spread of reported duration" subtitle="Min to max (light), interquartile range with median split (solid). Hours.">
            <div className="chart">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={dist} layout="vertical" margin={{ top: 8, right: 24, left: 20, bottom: 8 }}>
                  <CartesianGrid stroke={CHART.grid} horizontal={false} />
                  <XAxis type="number" tick={axis} tickLine={false} axisLine={false} unit=" h" />
                  <YAxis type="category" dataKey="name" tick={axis} tickLine={false} axisLine={false} width={90} />
                  <Tooltip cursor={{ fill: 'rgba(15,163,163,.06)' }} content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const d = payload[0].payload;
                    return (
                      <div className="tip">
                        <div className="tip-title">{d.name} (n = {d.n})</div>
                        <div className="tip-row">Min <b>{fmt(d.min)} h</b></div>
                        <div className="tip-row">Q1 <b>{fmt(d.q1)} h</b></div>
                        <div className="tip-row">Median <b>{fmt(d.med)} h</b></div>
                        <div className="tip-row">Q3 <b>{fmt(d.q3)} h</b></div>
                        <div className="tip-row">Max <b>{fmt(d.max)} h</b></div>
                      </div>
                    );
                  }} />
                  <Bar dataKey="base" stackId="a" fill="transparent" isAnimationActive={false} />
                  <Bar dataKey="lowWhisk" stackId="a" isAnimationActive={false}>{dist.map((d) => <Cell key={d.name} fill={d.color} fillOpacity={0.25} />)}</Bar>
                  <Bar dataKey="lowBox" stackId="a" isAnimationActive={false}>{dist.map((d) => <Cell key={d.name} fill={d.color} fillOpacity={0.75} />)}</Bar>
                  <Bar dataKey="highBox" stackId="a" isAnimationActive={false}>{dist.map((d) => <Cell key={d.name} fill={d.color} />)}</Bar>
                  <Bar dataKey="highWhisk" stackId="a" isAnimationActive={false}>{dist.map((d) => <Cell key={d.name} fill={d.color} fillOpacity={0.25} />)}</Bar>
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card title="Summary table" flush>
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Medication</th><th>n</th><th>Onset mean (min)</th><th>Onset SD</th><th>Duration mean (h)</th><th>Duration SD</th><th>Duration CV</th><th>Improvement (pts)</th><th>Improvement (%)</th></tr></thead>
                <tbody>
                  {usable.map((x) => (
                    <tr key={x.medication}>
                      <td><span className="dot" style={{ background: x.color }} /> {x.medication}</td>
                      <td className="num">{x.s.n}</td>
                      <td className="num">{fmt(x.s.onset.mean, 0)}</td>
                      <td className="num">{fmt(x.s.onset.sd, 0)}</td>
                      <td className="num">{fmt(x.s.duration.mean)}</td>
                      <td className="num">{fmt(x.s.duration.sd)}</td>
                      <td className="num">{fmt(x.s.duration.cv, 0)}%</td>
                      <td className="num">{fmt(x.s.improvement.mean)}</td>
                      <td className="num">{fmt(x.s.improvementPct, 0)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
          <p className="muted small">Descriptive summaries of self-reported values in the loaded dataset. Differences are not evidence that one medication is better or worse than another.</p>
        </>
      )}
    </div>
  );
}
