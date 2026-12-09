import { Fragment, useEffect, useMemo, useState } from 'react';
import { Card, Button, StatCard } from '../components/ui.jsx';
import FilterBar from '../components/FilterBar.jsx';
import Icon from '../components/Icons.jsx';
import { useData } from '../context/DataContext.jsx';
import { applyFilters, DEFAULT_FILTERS, describeFilters } from '../utils/filters.js';
import { recordsToCSV, downloadText, stamp } from '../utils/csv.js';
import { summarize, fmt } from '../utils/stats.js';
import { medColor } from '../utils/colors.js';

const PAGE_SIZE = 10;

const COLUMNS = [
  { key: 'id', label: 'Sample ID', get: (r) => r.id },
  { key: 'medication', label: 'Medication', get: (r) => r.medication },
  { key: 'indication', label: 'Indication', get: (r) => r.indication },
  { key: 'ageGroup', label: 'Age group', get: (r) => r.ageGroup },
  { key: 'baselineScore', label: 'Severity, score', get: (r) => r.baselineScore },
  { key: 'onsetMin', label: 'Onset (min)', get: (r) => r.onsetMin },
  { key: 'fadeStartHr', label: 'Fades at (h)', get: (r) => r.fadeStartHr },
  { key: 'durationHr', label: 'Duration (h)', get: (r) => r.durationHr },
  { key: 'improvement', label: 'Improved (pts)', get: (r) => r.improvement },
  { key: 'sideEffects', label: 'Side effects', get: (r) => r.sideEffects.length },
];

export default function Analytics() {
  const { records, medications, notify } = useData();
  const [filters, setFilters] = useState({ ...DEFAULT_FILTERS });
  const [sort, setSort] = useState({ key: 'id', dir: 'asc' });
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState(null);

  const filtered = useMemo(() => applyFilters(records, filters), [records, filters]);
  const sorted = useMemo(() => {
    const col = COLUMNS.find((c) => c.key === sort.key);
    const dir = sort.dir === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      const x = col.get(a), y = col.get(b);
      return (typeof x === 'number' ? x - y : String(x).localeCompare(String(y))) * dir;
    });
  }, [filtered, sort]);

  const pages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  useEffect(() => { setPage(0); setOpen(null); }, [filters, sort]);
  const rows = sorted.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE);
  const s = useMemo(() => summarize(filtered), [filtered]);

  const exportCsv = () => {
    downloadText(`pharmapredict_filtered_${stamp()}.csv`, recordsToCSV(sorted));
    notify(`Exported ${sorted.length} filtered records to CSV`);
  };

  const th = (c) => (
    <th key={c.key} aria-sort={sort.key === c.key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button className="th-btn" onClick={() => setSort((p) => ({ key: c.key, dir: p.key === c.key && p.dir === 'asc' ? 'desc' : 'asc' }))}>
        {c.label}
        {sort.key === c.key && <Icon name={sort.dir === 'asc' ? 'sortUp' : 'sortDown'} size={14} />}
      </button>
    </th>
  );

  return (
    <div className="stack">
      <Card>
        <FilterBar filters={filters} setFilters={setFilters} medications={medications} />
      </Card>

      <div className="kpis kpis-4">
        <StatCard accent label="Matching responses" value={filtered.length} sub={`of ${records.length} in dataset`} />
        <StatCard label="Mean onset" value={fmt(s.onset.mean, 0)} unit="min" sub={`Median ${fmt(s.onset.median, 0)} min`} />
        <StatCard label="Mean benefit duration" value={fmt(s.duration.mean)} unit="h" sub={`Median ${fmt(s.duration.median)} h`} />
        <StatCard label="Mean improvement" value={fmt(s.improvement.mean)} unit="pts" sub={`${fmt(s.baseline)} > ${fmt(s.after)} mean score`} />
      </div>

      <Card
        title="Patient response records"
        subtitle={`Showing ${sorted.length ? page * PAGE_SIZE + 1 : 0}-${Math.min(sorted.length, (page + 1) * PAGE_SIZE)} of ${sorted.length}. Filters: ${describeFilters(filters)}.`}
        actions={<Button variant="primary" icon="download" onClick={exportCsv} disabled={!sorted.length}>Export CSV</Button>}
        flush
      >
        <div className="table-wrap">
          <table className="table">
            <thead><tr>{COLUMNS.map(th)}</tr></thead>
            <tbody>
              {rows.map((r) => (
                <Fragment key={r.id}>
                  <tr className={open === r.id ? 'row-open' : ''} onClick={() => setOpen(open === r.id ? null : r.id)} tabIndex={0}
                    onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), setOpen(open === r.id ? null : r.id))}>
                    <td className="mono">{r.id}{r.dataSource === 'submitted-demo' && <span className="tag tag-new">Submitted</span>}</td>
                    <td className="medcell"><div className="medname"><span className="dot" style={{ background: medColor(r.medication, medications) }} />{r.medication}</div><div className="muted small">{r.dose} | {r.formulation}</div></td>
                    <td>{r.indication}</td>
                    <td>{r.ageGroup}</td>
                    <td><span className={`pill pill-${r.severity.toLowerCase()}`}>{r.severity}</span> <span className="mono small">{r.baselineScore} &rarr; {r.afterScore}</span></td>
                    <td className="num">{r.onsetMin}</td>
                    <td className="num">{r.fadeStartHr}</td>
                    <td className="num">{r.durationHr}</td>
                    <td className="num">{r.improvement}</td>
                    <td>{r.sideEffects.length ? <div className="chips">{r.sideEffects.map((e) => <span key={e} className="chip">{e}</span>)}</div> : <span className="muted">None</span>}</td>
                  </tr>
                  {open === r.id && (
                    <tr className="detail-row">
                      <td colSpan={COLUMNS.length}>
                        <div className="detail">
                          <div><span>Dose as prescribed</span><b>{r.dose}</b></div>
                          <div><span>Formulation</span><b>{r.formulation}</b></div>
                          <div><span>Symptom reduction</span><b>{fmt(r.improvementPct, 0)}%</b></div>
                          <div><span>Fading begins at</span><b>{fmt((r.fadeStartHr / r.durationHr) * 100, 0)}% of duration</b></div>
                          <div><span>Reported on</span><b>{r.reportedOn}</b></div>
                          <div><span>Data source</span><b>{r.dataSource}</b></div>
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
              {!rows.length && (
                <tr><td colSpan={COLUMNS.length}><div className="empty">No records match these filters.</div></td></tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="pager">
          <span className="muted small">Page {page + 1} of {pages}. Click a row for details.</span>
          <div className="pager-btns">
            <Button icon="chevL" onClick={() => setPage((p) => Math.max(0, p - 1))} disabled={page === 0}>Previous</Button>
            <Button onClick={() => setPage((p) => Math.min(pages - 1, p + 1))} disabled={page >= pages - 1}>Next <Icon name="chevR" size={16} /></Button>
          </div>
        </div>
      </Card>
    </div>
  );
}
