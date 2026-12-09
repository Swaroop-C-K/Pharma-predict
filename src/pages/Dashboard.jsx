import { useMemo, useState } from 'react';
import {
  Bar, BarChart, CartesianGrid, Cell, Legend, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, LabelList,
} from 'recharts';
import { Card, StatCard, Segmented, ChartTip } from '../components/ui.jsx';
import { useData } from '../context/DataContext.jsx';
import { summarize, fmt, groupBy } from '../utils/stats.js';
import { medColor, CHART } from '../utils/colors.js';
import { navigate } from '../utils/nav.js';

const METRICS = {
  duration: { label: 'Perceived benefit duration', unit: ' h', get: (s) => s.duration.mean, digits: 1 },
  onset: { label: 'Reported onset time', unit: ' min', get: (s) => s.onset.mean, digits: 0 },
  improvement: { label: 'Symptom improvement', unit: ' pts', get: (s) => s.improvement.mean, digits: 1 },
  variability: { label: 'Variability (CV of duration)', unit: '%', get: (s) => s.duration.cv, digits: 0 },
};

const axis = { fontSize: 12, fill: CHART.axis };

export default function Dashboard() {
  const { records, medications } = useData();
  const [metric, setMetric] = useState('duration');
  const [hidden, setHidden] = useState([]);

  const overall = useMemo(() => summarize(records), [records]);
  const perMed = useMemo(
    () => medications.map((m) => ({ medication: m, s: summarize(records.filter((r) => r.medication === m)) })),
    [records, medications]
  );

  const M = METRICS[metric];
  const medData = perMed.map(({ medication, s }) => ({ name: medication, value: +M.get(s).toFixed(2), n: s.n }));

  const hist = useMemo(() => {
    const bins = Array.from({ length: 12 }, (_, i) => ({ range: `${i * 2}-${i * 2 + 2}`, count: 0 }));
    records.forEach((r) => { bins[Math.min(11, Math.floor(r.durationHr / 2))].count += 1; });
    return bins;
  }, [records]);

  const scores = perMed.map(({ medication, s }) => ({
    name: medication, Baseline: +s.baseline.toFixed(2), 'After relief': +s.after.toFixed(2),
  }));

  const sideEffects = useMemo(() => {
    const c = new Map();
    records.forEach((r) => r.sideEffects.forEach((e) => c.set(e, (c.get(e) || 0) + 1)));
    const rows = [...c].map(([name, count]) => ({ name, pct: +((count / records.length) * 100).toFixed(1), count }));
    rows.sort((a, b) => b.pct - a.pct);
    const none = records.filter((r) => !r.sideEffects.length).length;
    return [{ name: 'None reported', pct: +((none / records.length) * 100).toFixed(1), count: none, none: true }, ...rows];
  }, [records]);

  const byAge = useMemo(
    () => [...groupBy(records, (r) => r.ageGroup)].sort((a, b) => a[0].localeCompare(b[0])).map(([g, rows]) => ({ name: g, Responses: rows.length })),
    [records]
  );

  const toggle = (e) => {
    const k = e.value;
    setHidden((h) => (h.includes(k) ? h.filter((x) => x !== k) : [...h, k]));
  };

  const variability = [
    { label: 'Time to relief (onset)', v: overall.onset.cv },
    { label: 'Perceived benefit duration', v: overall.duration.cv },
    { label: 'Symptom improvement', v: overall.improvement.cv },
  ];

  const mostVar = [...perMed].filter((p) => p.s.n >= 4).sort((a, b) => b.s.duration.cv - a.s.duration.cv)[0];

  return (
    <div className="stack">
      <div className="kpis">
        <StatCard accent label="Total sample responses" value={overall.n} sub={`${medications.length} medications | ${new Set(records.map((r) => r.indication)).size} indications`} />
        <StatCard label="Avg reported onset time" value={fmt(overall.onset.mean, 0)} unit="min" sub={`Median ${fmt(overall.onset.median, 0)} min | SD ${fmt(overall.onset.sd, 0)}`} />
        <StatCard label="Avg perceived benefit duration" value={fmt(overall.duration.mean)} unit="h" sub={`Median ${fmt(overall.duration.median)} h | SD ${fmt(overall.duration.sd)}`} />
        <StatCard label="Avg symptom improvement" value={fmt(overall.improvement.mean)} unit="/ 10 pts" sub={`${fmt(overall.improvementPct, 0)}% mean reduction from baseline`} />
        <StatCard label="Patient response variability" value={fmt(overall.duration.cv, 0)} unit="% CV" sub="Coefficient of variation, benefit duration" />
      </div>

      <div className="grid-2">
        <Card
          title="Medication comparison"
          subtitle={`${M.label} by medication. Click a bar to open it in Drug Comparison.`}
          actions={<Segmented label="Metric" value={metric} onChange={setMetric} options={[
            { value: 'duration', label: 'Duration' }, { value: 'onset', label: 'Onset' },
            { value: 'improvement', label: 'Improvement' }, { value: 'variability', label: 'Variability' },
          ]} />}
        >
          <div className="chart">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={medData} margin={{ top: 22, right: 8, left: -8, bottom: 0 }}>
                <CartesianGrid stroke={CHART.grid} vertical={false} />
                <XAxis dataKey="name" tick={{ ...axis, fontSize: 11 }} tickLine={false} interval={0} axisLine={{ stroke: CHART.grid }} />
                <YAxis tick={axis} tickLine={false} axisLine={false} domain={[0, (m) => Math.ceil(m * 1.15)]} />
                <Tooltip cursor={{ fill: 'rgba(15,163,163,.08)' }} content={<ChartTip unit={M.unit} digits={M.digits} extra={(d) => `n = ${d.n} responses`} />} />
                <Bar dataKey="value" name={M.label} radius={[6, 6, 0, 0]} cursor="pointer" onClick={(d) => navigate(`/compare?med=${encodeURIComponent(d.name)}`)}>
                  {medData.map((d) => <Cell key={d.name} fill={medColor(d.name, medications)} />)}
                  <LabelList dataKey="value" position="top" fill={CHART.axis} fontSize={11} formatter={(v) => fmt(v, M.digits)} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card title="Onset vs perceived duration" subtitle="Each point is one response. Click a legend item to show or hide a medication.">
          <div className="chart">
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart margin={{ top: 4, right: 12, left: -4, bottom: 22 }}>
                <CartesianGrid stroke={CHART.grid} />
                <XAxis type="number" dataKey="x" name="Onset" unit=" min" tick={axis} tickLine={false} label={{ value: 'Reported onset (min)', position: 'insideBottom', offset: -10, fontSize: 12, fill: CHART.axis }} />
                <YAxis type="number" dataKey="y" name="Duration" unit=" h" tick={axis} tickLine={false} axisLine={false} />
                <Tooltip cursor={{ strokeDasharray: '3 3' }} content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const d = payload[0].payload;
                  return <div className="tip"><div className="tip-title">{d.id}</div><div className="tip-row"><span className="dot" style={{ background: d.color }} />{d.med}</div><div className="tip-row">Onset <b>{d.x} min</b></div><div className="tip-row">Duration <b>{d.y} h</b></div></div>;
                }} />
                <Legend onClick={toggle} verticalAlign="top" height={30} wrapperStyle={{ fontSize: 12, cursor: 'pointer' }} />
                {medications.map((m) => (
                  <Scatter
                    key={m} name={m} hide={hidden.includes(m)} fill={medColor(m, medications)}
                    data={records.filter((r) => r.medication === m).map((r) => ({ id: r.id, med: m, color: medColor(m, medications), x: r.onsetMin, y: r.durationHr }))}
                  />
                ))}
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      <div className="grid-3">
        <Card title="Response variability" subtitle="Spread of reported values across all responses">
          <div className="varlist">
            {variability.map((v) => (
              <div key={v.label} className="varrow">
                <div className="varhead"><span>{v.label}</span><b>{fmt(v.v, 0)}% CV</b></div>
                <div className="bar"><div className="bar-fill" style={{ width: `${Math.min(100, v.v)}%` }} /></div>
              </div>
            ))}
          </div>
          <p className="muted small mt">
            CV = SD / mean. It describes spread in self-reported values, not drug quality.
            {mostVar && ` Within-medication duration spread is widest for ${mostVar.medication} (CV ${fmt(mostVar.s.duration.cv, 0)}%).`}
          </p>
        </Card>

        <Card title="Duration distribution" subtitle="Responses by perceived benefit duration (hours)">
          <div className="chart chart-sm">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={hist} margin={{ top: 8, right: 4, left: -22, bottom: 0 }}>
                <CartesianGrid stroke={CHART.grid} vertical={false} />
                <XAxis dataKey="range" tick={{ ...axis, fontSize: 10 }} tickLine={false} interval={0} />
                <YAxis tick={axis} tickLine={false} axisLine={false} allowDecimals={false} />
                <Tooltip cursor={{ fill: 'rgba(15,163,163,.08)' }} content={<ChartTip digits={0} unit=" responses" />} />
                <Bar dataKey="count" name="Responses" fill={CHART.teal} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card title="Symptom score: baseline vs after relief" subtitle="Mean 0-10 score by medication">
          <div className="chart chart-sm">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={scores} margin={{ top: 8, right: 4, left: -22, bottom: 0 }}>
                <CartesianGrid stroke={CHART.grid} vertical={false} />
                <XAxis dataKey="name" tick={{ ...axis, fontSize: 10 }} tickLine={false} interval={0} angle={-30} textAnchor="end" height={52} />
                <YAxis domain={[0, 10]} tick={axis} tickLine={false} axisLine={false} />
                <Tooltip cursor={{ fill: 'rgba(15,163,163,.08)' }} content={<ChartTip digits={1} />} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="Baseline" fill={CHART.slate} radius={[4, 4, 0, 0]} />
                <Bar dataKey="After relief" fill={CHART.teal} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      <div className="grid-2">
        <Card title="Reported side effects" subtitle="Share of responses listing each effect (self-reported)">
          <div className="chart chart-tall">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={sideEffects} layout="vertical" margin={{ top: 0, right: 30, left: 24, bottom: 0 }}>
                <CartesianGrid stroke={CHART.grid} horizontal={false} />
                <XAxis type="number" tick={axis} tickLine={false} axisLine={false} unit="%" />
                <YAxis type="category" dataKey="name" tick={axis} tickLine={false} axisLine={false} width={110} interval={0} />
                <Tooltip cursor={{ fill: 'rgba(15,163,163,.08)' }} content={<ChartTip unit="%" digits={1} extra={(d) => `${d.count} of ${records.length} responses`} />} />
                <Bar dataKey="pct" name="Share of responses" radius={[0, 6, 6, 0]}>
                  {sideEffects.map((d) => <Cell key={d.name} fill={d.none ? CHART.slate : CHART.navy} />)}
                  <LabelList dataKey="pct" position="right" fill={CHART.axis} fontSize={11} formatter={(v) => `${v}%`} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card title="Responses by age group" subtitle="Sample composition (adults only)">
          <div className="chart chart-sm">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={byAge} margin={{ top: 14, right: 8, left: -22, bottom: 0 }}>
                <CartesianGrid stroke={CHART.grid} vertical={false} />
                <XAxis dataKey="name" tick={axis} tickLine={false} />
                <YAxis tick={axis} tickLine={false} axisLine={false} allowDecimals={false} />
                <Tooltip cursor={{ fill: 'rgba(15,163,163,.08)' }} content={<ChartTip digits={0} />} />
                <Bar dataKey="Responses" fill={CHART.navy} radius={[6, 6, 0, 0]}>
                  <LabelList dataKey="Responses" position="top" fill={CHART.axis} fontSize={11} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>
    </div>
  );
}
