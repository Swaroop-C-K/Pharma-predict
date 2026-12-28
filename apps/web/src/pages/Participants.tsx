import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, putBinary, qs, sha256Hex } from "../api";
import { useAuth } from "../auth";
import { ErrorBox, Loading, PageBand, Pager, Pill, fmtDate } from "../ui";

export function Participants() {
  const [page, setPage] = useState(1);
  const q = useQuery({ queryKey: ["parts", page], queryFn: () => api<any>("GET", `/participants${qs({ page })}`) });
  if (q.isLoading) return <Loading />;
  if (q.error) return <ErrorBox error={q.error} />;
  const d = q.data;
  return (
    <>
      <PageBand title="Participants" sub="Pseudonymous codes only. No names or identifiers are stored." />
      <div className="tablewrap"><table>
        <thead><tr><th>Study</th><th>Code</th><th>Age</th><th>Data</th><th>Genetic tests</th><th>Treatments</th></tr></thead>
        <tbody>{d.data.map((p: any) => (
          <tr key={p.id}><td>{p.studyCode}</td><td><Link to={`/participants/${p.id}`}>{p.participantCode}</Link></td><td>{p.ageAtCollection ?? "none"}</td>
            <td>{p.isSynthetic ? <Pill value="SYNTHETIC" /> : <Pill value="REAL" />}</td><td>{p.counts.geneticTests}</td><td>{p.counts.treatments}</td></tr>))}</tbody>
      </table></div>
      <Pager page={d.page} pageSize={d.pageSize} total={d.total} onPage={setPage} />
    </>
  );
}

function JobStatus({ jobId }: { jobId: string }) {
  const q = useQuery({ queryKey: ["job", jobId], queryFn: () => api<any>("GET", `/genetics/analysis-jobs/${jobId}`),
    refetchInterval: (query) => (["SUCCEEDED", "FAILED"].includes(query.state.data?.status) ? false : 2000) });
  if (!q.data) return <span className="muted">checking…</span>;
  return <span><Pill value={q.data.status} /> {q.data.errorSummary ? <small>{q.data.errorSummary}</small> : null}</span>;
}

function Upload({ testId, onDone }: { testId: string; onDone: (jobId: string) => void }) {
  const [file, setFile] = useState<File | null>(null);
  const m = useMutation({
    mutationFn: async () => {
      const f = file!;
      const fmt = /\.vcf(\.gz)?$/i.test(f.name) ? "VCF" : /\.(fastq|fq)(\.gz)?$/i.test(f.name) ? "FASTQ" : /\.(fa|fasta)(\.gz)?$/i.test(f.name) ? "FASTA" : "REPORT";
      const init = await api<{ fileId: string }>("POST", "/files/upload-init", { geneticTestId: testId, fileFormat: fmt, originalFilename: f.name, fileSizeBytes: f.size, sha256: await sha256Hex(f) });
      await putBinary(`/files/${init.fileId}/content`, f);
      return api<{ jobId: string }>("POST", "/files/upload-complete", { fileId: init.fileId });
    },
    onSuccess: (r) => { setFile(null); onDone(r.jobId); },
  });
  return (
    <div className="toolbar">
      <input aria-label="File to upload" type="file" accept=".vcf,.gz,.fastq,.fq,.fa,.fasta,.pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} style={{ width: "auto" }} />
      <button className="btn" disabled={!file || m.isPending} onClick={() => m.mutate()}>{m.isPending ? "Uploading…" : "Upload and validate"}</button>
      <ErrorBox error={m.error} />
    </div>
  );
}

export function ParticipantDetail() {
  const { id } = useParams(); const qc = useQueryClient(); const { can } = useAuth();
  const [jobs, setJobs] = useState<string[]>([]); const [policy, setPolicy] = useState("UNKNOWN");
  const q = useQuery({ queryKey: ["geno", id], queryFn: () => api<any>("GET", `/genetics/participants/${id}`) });
  const refresh = () => void qc.invalidateQueries({ queryKey: ["geno", id] });
  const newTest = useMutation({ mutationFn: () => api("POST", "/genetic-tests", { participantId: id, testType: "VCF", referenceGenome: "GRCh38" }), onSuccess: refresh });
  const interpret = useMutation({
    mutationFn: (fileId: string) => api<{ jobId: string }>("POST", "/genetics/analysis-jobs", { fileId, jobType: "VCF_INTERPRET", missingSitePolicy: policy }),
    onSuccess: (r) => setJobs((j) => [r.jobId, ...j]),
  });
  if (q.isLoading) return <Loading />;
  if (q.error) return <ErrorBox error={q.error} />;
  const p = q.data;
  return (
    <>
      <PageBand title={`${p.studyCode} / ${p.participantCode}`} sub={p.isSynthetic ? "Synthetic participant" : "Real participant from an open public source"} crumbs={[{ label: "Participants", to: "/participants" }, { label: p.participantCode }]} />
      <ErrorBox error={newTest.error ?? interpret.error} />
      {can("participants.write") && <button className="btn" onClick={() => newTest.mutate()} disabled={newTest.isPending}>Add a VCF genetic test (GRCh38)</button>}
      {p.geneticTests.length === 0 && <p className="muted">No genetic tests yet.</p>}
      {p.geneticTests.map((t: any) => (
        <div className="card" key={t.id}>
          <h2>{t.testType} test <Pill value={t.qualityStatus} /> <small className="muted">{t.referenceGenome ?? "build not stated"}</small></h2>
          <h3>Files</h3>
          {t.files.length === 0 ? <p className="muted">No files.</p> : <ul>{t.files.map((f: any) => (
            <li key={f.id}>{f.originalFilename} ({f.fileFormat}, {Number(f.fileSizeBytes).toLocaleString()} bytes) <Pill value={f.uploadStatus} /> <small className="muted">malware scan: {f.malwareScanStatus.toLowerCase().replace(/_/g, " ")}</small>
              {can("jobs.trigger") && f.fileFormat === "VCF" && f.uploadStatus === "VALIDATED" && <> <button className="btn" disabled={interpret.isPending} onClick={() => interpret.mutate(f.id)}>Interpret</button></>}
            </li>))}</ul>}
          {can("participants.write") && <Upload testId={t.id} onDone={(j) => { setJobs((x) => [j, ...x]); refresh(); }} />}
          {can("jobs.trigger") && (
            <div className="field" style={{ maxWidth: 420 }}><label htmlFor={`policy-${t.id}`}>If a CPIC site has no record in the VCF</label>
              <select id={`policy-${t.id}`} value={policy} onChange={(e) => setPolicy(e.target.value)}>
                <option value="UNKNOWN">Treat as unknown (default, safest)</option>
                <option value="REFERENCE_FOR_MISSING">Treat as reference (only if the file lists every assessed site)</option></select></div>)}
          <h3>Interpretations</h3>
          {t.interpretations.length === 0 ? <p className="muted">None yet.</p> : (
            <div className="tablewrap"><table><thead><tr><th>Gene</th><th>Diplotype</th><th>Phenotype</th><th>Confidence</th><th>Method / KB</th><th>Recorded</th></tr></thead>
              <tbody>{t.interpretations.map((i: any) => (
                <tr key={i.id}><td>{i.gene.symbol}</td><td>{i.diplotype ?? "none"}</td><td>{i.phenotype ?? "unresolved"}</td><td><Pill value={i.confidenceStatus} /></td>
                  <td><small>{String(i.interpretationMethod).split(" ")[0]}<br />{String(i.knowledgeBaseVersion).slice(0, 48)}</small></td><td>{fmtDate(i.createdAt)}</td></tr>))}</tbody></table>
              <details><summary>Reasons and limitations</summary>{t.interpretations.slice(0, 2).map((i: any) => <div key={i.id}><strong>{i.gene.symbol}</strong><pre style={{ whiteSpace: "pre-wrap" }}>{i.limitations}</pre></div>)}</details></div>)}
        </div>
      ))}
      {jobs.length > 0 && <div className="card"><h2>Jobs started here</h2><ul>{jobs.map((j) => <li key={j}><code>{j.slice(0, 8)}</code> <JobStatus jobId={j} /></li>)}</ul><button className="btn" onClick={refresh}>Refresh results</button></div>}
    </>
  );
}
