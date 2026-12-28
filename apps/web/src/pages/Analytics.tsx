import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api";
import { useAuth } from "../auth";
import { BoxPlot, CompareBars, CountBars, PhenotypeLegend, ProportionBars, StackedByCategory } from "../charts";
import { ErrorBox, Loading, PageBand, Pill, fmtDate } from "../ui";

const fmtP = (p: number | null | undefined) => (p === null || p === undefined ? "none" : p < 0.001 ? "<0.001" : p.toFixed(3));
/** One bar per phenotype: HIGH and LIMITED rows are summed. A masked ("<5") cell only stays masked if nothing else adds to it. */
export function mergeByPhenotype(rows: { phenotype: string; n: number | string }[]) {
  const m = new Map<string, { n: number; masked: boolean }>();
  for (const r of rows) {
    const cur = m.get(r.phenotype) ?? { n: 0, masked: false };
    if (typeof r.n === "number") cur.n += r.n; else cur.masked = true;
    m.set(r.phenotype, cur);
  }
  return [...m.entries()].map(([name, v]) => ({ name, n: (v.masked && v.n === 0 ? "<5" : v.n) as number | string }));
}
const pct = (x: number | null | undefined) => (x === null || x === undefined ? "none" : `${(x * 100).toFixed(1)}%`);
const ENDPOINT_LABEL: Record<string, string> = { RESPONSE_IMPROVED: "Improved vs not improved", ADVERSE_EFFECT: "Any adverse effect", CHANGE_SCORE: "Change in score (follow-up − baseline)" };

function Overview() {
  const q = useQuery({ queryKey: ["overview"], queryFn: () => api<any>("GET", "/analysis/overview") });
  if (q.isLoading) return <Loading what="Loading cohort overview" />;
  if (q.error) return <ErrorBox error={q.error} />;
  const o = q.data; const p = o.participants;
  const cats = ["IMPROVED", "UNCHANGED", "WORSENED", "UNKNOWN", "NO_RESPONSE_RECORDED"];
  return (
    <>
      {p.synthetic > 0 && <div className="note">{p.synthetic} of {p.total} participants are <strong>synthetic</strong>. The demo cohort was generated with an artificial built-in effect, so any pattern shown demonstrates the software only.</div>}
      <div className="grid">
        <div className="card stat"><b>{p.total}</b><span>participants ({p.synthetic} synthetic, {p.real} real)</span></div>
        <div className="card stat"><b>{p.withGeneticTest}</b><span>with a genetic test (of {p.total})</span></div>
        <div className="card stat"><b>{p.missing.age.n}</b><span>missing age (of {p.missing.age.of})</span></div>
        <div className="card stat"><b>{p.missing.sex.n}</b><span>sex unknown or missing (of {p.missing.sex.of})</span></div>
      </div>
      <h2>Genotype-derived phenotype</h2>
      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))" }}>
        {Object.entries<any>(o.genes).map(([gene, g], gi) => (
          <div className={`gene-tile${gi % 2 ? " b" : ""}`} key={gene}>
            <h3>{gene}</h3>
            <div className="card-inner"><CountBars label={`${gene} phenotype counts, n=${g.denominator}`} data={mergeByPhenotype(g.resolved)} /></div>
            <PhenotypeLegend />
            <p className="figcap">n = {g.denominator} participants with a {gene} result. Unresolved (no phenotype assigned, never imputed): {String(g.unresolved)}. Result source: {g.methods.join(", ")}. Counts of 1 to 4 are masked as &lt;{o.minCell}.</p>
            <details><summary>Table</summary><table><thead><tr><th>Phenotype</th><th>Confidence</th><th>n</th></tr></thead><tbody>{g.resolved.map((r: any, i: number) => <tr key={i}><td>{r.phenotype}</td><td>{r.status.toLowerCase()}</td><td>{String(r.n)}</td></tr>)}<tr><td>Unresolved</td><td></td><td>{String(g.unresolved)}</td></tr></tbody></table></details>
          </div>))}
      </div>
      <h2>Recorded response by medication</h2>
      <div className="card">
        <StackedByCategory label="Response categories by medication" categories={cats}
          rows={Object.entries<any>(o.medications).map(([m, v]) => ({ name: `${m} (n=${v.denominator})`, ...Object.fromEntries(v.responses.map((r: any) => [r.category, r.n])) }))} />
        <p className="figcap">Each bar is one medication; n is the number of treatment records, from the most recent response per record. UNKNOWN and "no response recorded" are shown, not dropped. This chart is descriptive and makes no comparison between genotypes.</p>
      </div>
      <h2>Data quality and provenance</h2>
      <div className="card">
        <dl className="kv">
          <dt>Data sources</dt><dd>{o.dataSources.map((s: any) => `${s.sourceName}${s.isSynthetic ? " (synthetic)" : ""}`).join("; ") || "none"}</dd>
          <dt>Knowledge bases</dt><dd>{o.knowledgeBase.map((k: any) => `${k.name}: ${String(k.version).slice(0, 60)}`).join("; ")}</dd>
          <dt>Jobs</dt><dd>{o.jobs.map((j: any) => `${j.job_type} ${j.status.toLowerCase()} ×${j.n}`).join(" · ") || "none"}</dd>
        </dl>
        <ul className="limits">{o.notes.map((n: string, i: number) => <li key={i}>{n}</li>)}</ul>
      </div>
    </>
  );
}

const MEASURES: [string, string][] = [["change", "Change in score (follow-up minus baseline)"], ["baseline", "Baseline score"], ["age", "Age"], ["dose", "Dose"], ["adherence", "Adherence"]];

function Distribution() {
  const opts = useQuery({ queryKey: ["opts"], queryFn: () => api<any>("GET", "/analysis/options") });
  const [f, setF] = useState({ gene: "CYP2C19", medication: "clopidogrel", measure: "change" });
  const q = useQuery({ queryKey: ["dist", f], queryFn: () => api<any>("GET", `/analysis/distribution?gene=${f.gene}&medication=${f.medication}&measure=${f.measure}`) });
  const d = q.data;
  return (
    <div className="card">
      <div className="dist-controls">
        <label>Gene<select value={f.gene} onChange={(e) => setF({ ...f, gene: e.target.value })}>{(opts.data?.genes ?? ["CYP2C19", "CYP2D6"]).map((g: string) => <option key={g}>{g}</option>)}</select></label>
        <label>Medication<select value={f.medication} onChange={(e) => setF({ ...f, medication: e.target.value })}>{(opts.data?.medications ?? ["clopidogrel"]).map((g: string) => <option key={g}>{g}</option>)}</select></label>
        <label>Measure<select value={f.measure} onChange={(e) => setF({ ...f, measure: e.target.value })}>{MEASURES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      </div>
      <ErrorBox error={q.error} />
      {q.isLoading ? <Loading /> : d && (
        <>
          <BoxPlot groups={d.groups} yLabel={d.unit ? `${d.label} (${d.unit})` : d.label} label={`Box plot of ${d.label} by ${f.gene} phenotype for ${f.medication}, n=${d.nWithValue}`} />
          <p className="figcap">{d.nWithValue} people with a {f.gene} result and a recorded value for {f.medication}. {d.suppressedGroups > 0 ? `${d.suppressedGroups} phenotype group${d.suppressedGroups === 1 ? "" : "s"} under 5 people not drawn. ` : ""}{d.notes[1]}</p>
          <details><summary>Table of values</summary>
            <div className="tablewrap"><table><thead><tr><th>Phenotype</th><th>n</th><th>Min</th><th>Q1</th><th>Median</th><th>Q3</th><th>Max</th><th>Outliers</th></tr></thead>
              <tbody>{d.groups.map((g: any) => <tr key={g.group}><td>{g.group}</td><td>{g.n}</td><td>{g.min}</td><td>{+g.q1.toFixed(2)}</td><td>{+g.median.toFixed(2)}</td><td>{+g.q3.toFixed(2)}</td><td>{g.max}</td><td>{g.outliers.length}</td></tr>)}</tbody></table></div></details>
          <p className="muted">{d.notes[0]} {d.notes[2]}</p>
        </>)}
    </div>
  );
}

function ReferenceFrequencies() {
  const [params] = useSearchParams();
  const [gene, setGene] = useState(params.get("gene") === "CYP2D6" ? "CYP2D6" : "CYP2C19");
  const q = useQuery({ queryKey: ["reffreq", gene], queryFn: () => api<any>("GET", `/analysis/reference-frequencies?gene=${gene}`) });
  if (q.isLoading) return <Loading what="Loading reference frequencies" />;
  if (q.error) return <ErrorBox error={q.error} />;
  const d = q.data;
  const both = d.sites.filter((s: any) => s.observed?.af != null && s.gnomad.sas && Math.max(s.observed.af, s.gnomad.sas.af) >= 0.05).sort((x: any, y: any) => y.observed.af - x.observed.af);
  const rows = d.sites.filter((s: any) => s.gnomad.sas && (s.gnomad.sas.af >= 0.01 || (s.observed?.af ?? 0) >= 0.01)).sort((x: any, y: any) => y.gnomad.sas.af - x.gnomad.sas.af).slice(0, 20);
  return (
    <div className="card">
      <div className="toolbar"><label>Gene <select value={gene} onChange={(e) => setGene(e.target.value)}><option>CYP2C19</option><option>CYP2D6</option></select></label></div>
      {d.cohort.people === 0 ? <p className="muted">No public-source cohort has been imported.</p> : (
        <>
          {both.length > 0 && <CompareBars label={`Allele frequency at common CPIC sites, imported cohort n=${d.cohort.people} people versus gnomAD South Asian`} rows={both.slice(0, 10).map((s: any) => ({ name: s.rsid ?? s.site, a: s.observed.af, b: s.gnomad.sas.af }))} />}
          <p className="figcap">Sites with a frequency of at least 5% in either source (up to 10 shown). Imported cohort: {d.cohort.people} people ({d.cohort.studyCode}), counted over the sites the source callset lists. gnomAD: South Asian group, joint exomes and genomes.</p>
          <details><summary>Table: sites with at least 1% in either source ({rows.length})</summary>
            <div className="tablewrap"><table><thead><tr><th>Variant</th><th>rsID</th><th>Cohort allele freq</th><th>gnomAD South Asian</th><th>gnomAD all</th></tr></thead>
              <tbody>{rows.map((s: any) => <tr key={s.position}><td>{s.site}</td><td>{s.rsid ?? "none"}</td><td>{s.observed ? (s.observed.af == null ? `masked (${s.observed.ac} of ${s.observed.an})` : `${pct(s.observed.af)} (${s.observed.ac} of ${s.observed.an})`) : "not listed in source"}</td>
                <td>{pct(s.gnomad.sas.af)} ({s.gnomad.sas.ac} of {s.gnomad.sas.an})</td><td>{s.gnomad.all ? pct(s.gnomad.all.af) : "none"}</td></tr>)}</tbody></table></div></details>
          <ul className="limits">{d.notes.map((n: string, i: number) => <li key={i}>{n}</li>)}</ul>
          <p className="muted">Reference source: {d.sources.map((x: any) => `${x.name} ${x.version}`).join("; ")}. Licence terms still to be confirmed by the owner.</p>
        </>)}
    </div>
  );
}

function RunAnalysis({ onStarted }: { onStarted: (jobId: string) => void }) {
  const opts = useQuery({ queryKey: ["opts"], queryFn: () => api<any>("GET", "/analysis/options") });
  const [f, setF] = useState({ gene: "CYP2C19", medication: "clopidogrel", endpoint: "RESPONSE_IMPROVED", includeLimited: false });
  const run = useMutation({ mutationFn: () => api<{ jobId: string }>("POST", "/analysis/stats-jobs", f), onSuccess: (r) => onStarted(r.jobId) });
  if (!opts.data) return <Loading />;
  return (
    <div className="card" aria-label="Run an association analysis">
      <h2>Run an association analysis</h2>
      <div className="row">
        <div className="field"><label htmlFor="g">Gene</label><select id="g" value={f.gene} onChange={(e) => setF({ ...f, gene: e.target.value })}>{opts.data.genes.map((g: string) => <option key={g}>{g}</option>)}</select></div>
        <div className="field"><label htmlFor="m">Medication</label><select id="m" value={f.medication} onChange={(e) => setF({ ...f, medication: e.target.value })}>{opts.data.medications.map((g: string) => <option key={g}>{g}</option>)}</select></div>
        <div className="field"><label htmlFor="e">Outcome</label><select id="e" value={f.endpoint} onChange={(e) => setF({ ...f, endpoint: e.target.value })}>{opts.data.endpoints.map((g: string) => <option key={g} value={g}>{ENDPOINT_LABEL[g] ?? g}</option>)}</select></div>
      </div>
      <label><input type="checkbox" checked={f.includeLimited} onChange={(e) => setF({ ...f, includeLimited: e.target.checked })} /> Also include genotype results with LIMITED confidence</label>
      <p className="muted">Groups under 5 participants are never shown. Results report associations only, with the sample size, exclusions, method and limitations.</p>
      <ErrorBox error={run.error} />
      <button className="btn primary" disabled={run.isPending} onClick={() => run.mutate()}>Run analysis</button>
    </div>
  );
}

export function Analytics() {
  const { can } = useAuth(); const qc = useQueryClient(); const [jobId, setJobId] = useState<string | null>(null);
  const results = useQuery({ queryKey: ["results"], queryFn: () => api<any>("GET", "/analysis/results") });
  const job = useQuery({ queryKey: ["job", jobId], enabled: !!jobId, queryFn: () => api<any>("GET", `/genetics/analysis-jobs/${jobId}`),
    refetchInterval: (query) => (["SUCCEEDED", "FAILED"].includes(query.state.data?.status) ? false : 2000) });
  if (job.data?.status === "SUCCEEDED") void qc.invalidateQueries({ queryKey: ["results"] });
  return (
    <>
      <PageBand title="Analytics" sub="Cohort overview and association analyses. Every figure shows its sample size." />
      <Overview />
      <h2>How measures vary by phenotype</h2>
      <Distribution />
      <h2>Cohort frequencies compared with gnomAD</h2>
      <ReferenceFrequencies />
      <h2>Association analyses</h2>
      {can("jobs.trigger") && <RunAnalysis onStarted={setJobId} />}
      {jobId && <div className="card" role="status">Analysis job <code>{jobId.slice(0, 8)}</code>: {job.data ? <Pill value={job.data.status} /> : "queued"} {job.data?.errorSummary}{!can("jobs.trigger") ? null : <span className="muted"> The worker picks jobs up within a few seconds.</span>}</div>}
      <div className="card"><h3>Saved results</h3>
        {results.isLoading ? <Loading /> : (results.data?.data.length ?? 0) === 0 ? <p className="muted">No analyses have been run yet.</p> : (
          <div className="tablewrap"><table><thead><tr><th>When</th><th>Analysis</th><th>Outcome</th><th>n analysed</th><th>Status</th><th>Data</th></tr></thead>
            <tbody>{results.data.data.map((r: any) => (
              <tr key={r.id}><td><Link to={`/analytics/results/${r.id}`}>{fmtDate(r.createdAt)}</Link></td><td>{r.analysis?.gene} · {r.analysis?.medication}</td><td>{ENDPOINT_LABEL[r.analysis?.endpoint] ?? r.analysis?.endpoint}</td>
                <td>{r.n?.analysed} of {r.n?.records_for_medication}</td><td><Pill value={r.status} /></td><td><Pill value={r.dataOrigin} /></td></tr>))}</tbody></table></div>)}
      </div>
    </>
  );
}

export function ResultDetail() {
  const { id } = useParams();
  const q = useQuery({ queryKey: ["result", id], queryFn: () => api<any>("GET", `/analysis/results/${id}`) });
  if (q.isLoading) return <Loading />;
  if (q.error) return <ErrorBox error={q.error} />;
  const r = q.data.result; const a = r.analysis; const binary = a.endpoint !== "CHANGE_SCORE";
  return (
    <>
      <PageBand title={`${a.gene} and ${a.medication}`} sub={`${ENDPOINT_LABEL[a.endpoint]}. Reference group: ${a.reference_group}.`} crumbs={[{ label: "Analytics", to: "/analytics" }, { label: "Result" }]} />
      <p><Pill value={r.status} /> <Pill value={r.data_origin} /></p>
      {r.data_origin !== "REAL" && <div className="note">Synthetic data with an artificial built-in effect. This shows how the analysis works, not biology.</div>}
      {r.warnings.map((w: string, i: number) => <div className="note" key={i}>{w}</div>)}
      <div className="card"><h2>Sample size and exclusions</h2>
        <p><strong>{r.n.analysed}</strong> participants analysed out of {r.n.records_for_medication} treatment records.</p>
        <div className="tablewrap"><table><thead><tr><th>Step</th><th>Rule</th><th>Excluded</th><th>Remaining</th></tr></thead>
          <tbody>{r.exclusions.map((s: any) => <tr key={s.step}><td><code>{s.step}</code></td><td>{s.description}</td><td>{String(s.n_excluded)}</td><td>{s.n_remaining ?? "withheld"}</td></tr>)}</tbody></table></div>
      </div>
      {r.groups.length > 0 && (
        <div className="card"><h2>Groups</h2>
          {binary && <><ProportionBars label={`Proportion with outcome by phenotype, n=${r.n.analysed}`} groups={r.groups} />
            <p className="figcap">Bars show the observed proportion in each phenotype group with its Wilson 95% interval; n = {r.n.analysed} in total. Groups with masked cells are not drawn.</p></>}
          <div className="tablewrap"><table>
            {binary ? <><thead><tr><th>Group</th><th>n</th><th>With outcome</th><th>Proportion</th><th>95% CI</th></tr></thead>
              <tbody>{r.groups.map((g: any) => <tr key={g.group}><td>{g.group}</td><td>{g.n}</td><td>{String(g.events)}</td><td>{pct(g.proportion)}</td><td>{g.ci95 ? `${pct(g.ci95[0])} to ${pct(g.ci95[1])}` : "masked"}</td></tr>)}</tbody></>
              : <><thead><tr><th>Group</th><th>n</th><th>Median</th><th>Q1 to Q3</th><th>Range</th></tr></thead>
              <tbody>{r.groups.map((g: any) => <tr key={g.group}><td>{g.group}</td><td>{g.n}</td><td>{g.median}</td><td>{g.q1} to {g.q3}</td><td>{g.min} to {g.max}</td></tr>)}</tbody></>}
          </table></div>
          {r.omnibus && <p>Overall test: {r.omnibus.test}{r.omnibus.valid ? `, p = ${fmtP(r.omnibus.p_value)}` : ` not reported (${r.omnibus.reason})`}.</p>}
        </div>)}
      {r.contrasts.length > 0 && (
        <div className="card"><h2>Comparison with {a.reference_group}</h2>
          <div className="tablewrap"><table>
            <thead><tr><th>Group</th><th>{binary ? "Odds ratio (95% CI)" : "Median difference (95% CI)"}</th>{binary && <th>Risk difference (95% CI)</th>}<th>p</th><th>p adjusted (BH)</th></tr></thead>
            <tbody>{r.contrasts.map((c: any) => (
              <tr key={c.group}><td>{c.group} <small className="muted">n={c.n_group} vs {c.n_reference}</small>{c.cell_masked && <small> (cells masked)</small>}</td>
                <td>{binary ? `${c.odds_ratio} (${c.or_ci95[0]} to ${c.or_ci95[1]})` : `${c.median_difference.toFixed(2)} (${c.diff_ci_low.toFixed(2)} to ${c.diff_ci_high.toFixed(2)})`}</td>
                {binary && <td>{pct(c.risk_difference)} ({pct(c.rd_ci95[0])} to {pct(c.rd_ci95[1])})</td>}
                <td>{fmtP(c.p_value)}</td><td>{fmtP(c.p_adjusted_bh)}</td></tr>))}</tbody></table></div>
          <p className="muted">{r.contrasts[0].test}. {r.multiplicity ? `${r.multiplicity.method} across ${r.multiplicity.family_size} comparisons.` : ""} {binary && r.contrasts[0].or_ci_method}.</p>
        </div>)}
      {r.model && <div className="card"><h2>Adjusted model</h2>{r.model.fitted ? (
        <><p>n = {r.model.n_model}, {r.model.n_events} with the outcome. Odds ratios versus {r.model.reference}; age, adherence and dose are per standard deviation. Exploratory.</p>
          <div className="tablewrap"><table><thead><tr><th>Term</th><th>Odds ratio (95% CI)</th><th>p</th></tr></thead><tbody>{r.model.terms.map((t: any) => <tr key={t.term}><td>{t.term}</td><td>{t.odds_ratio.toFixed(2)} ({t.or_ci_low.toFixed(2)} to {t.or_ci_high.toFixed(2)})</td><td>{fmtP(t.p_value)}</td></tr>)}</tbody></table></div></>
        ) : <p>Not fitted: {r.model.reason}.</p>}</div>}
      {r.missingness?.age && <div className="card"><h2>Missing covariates among analysed participants</h2>
        <ul>{["age", "adherence", "dose"].map((k) => <li key={k}>{k}: {r.missingness[k].n_missing} missing ({r.missingness[k].pct}%)</li>)}</ul></div>}
      <div className="card"><h2>Method and limitations</h2><p>{r.method}</p>
        <ul className="limits">{r.limitations.map((l: string, i: number) => <li key={i}>{l}</li>)}</ul></div>
      <div className="card"><h2>Provenance</h2><dl className="kv">
        <dt>Pipeline</dt><dd>{r.provenance.pipeline.name} {r.provenance.pipeline.version}</dd>
        <dt>Libraries</dt><dd>{Object.entries(r.provenance.libraries).map(([k, v]) => `${k} ${v}`).join(", ")}</dd>
        <dt>Genotype source</dt><dd>{r.provenance.genotype_methods.join(", ")}</dd>
        <dt>Knowledge base</dt><dd>{r.provenance.knowledge_base_versions.map((v: string) => v.slice(0, 70)).join("; ")}</dd>
        <dt>Cohort fingerprint</dt><dd><code>{r.provenance.cohort_fingerprint_sha256.slice(0, 16)}…</code></dd>
        <dt>Run</dt><dd>{fmtDate(r.provenance.run_at)}</dd></dl></div>
    </>
  );
}
