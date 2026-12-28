import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, qs } from "../api";
import { useAuth } from "../auth";
import { ErrorBox, Icon, Loading, PageBand, Pager, Pill, fmtDate } from "../ui";

const STATUSES = ["", "PENDING", "DUPLICATE_REVIEW", "VALIDATION_FAILED", "APPROVED", "REJECTED"];
type Row = { id: string; reference: string; status: string; studyCode?: string; participantCode?: string; errors: number; warnings: number; createdAt: string };
type BulkItem = { id: string; reference?: string; class: "valid" | "invalid" | "duplicate" | "not_eligible"; reasons: string[] };
type Preview = { committed: boolean; counts: Record<string, number>; items: BulkItem[]; approvedCount?: number };

export function Review() {
  const qc = useQueryClient();
  const [status, setStatus] = useState("PENDING"); const [page, setPage] = useState(1);
  const [sel, setSel] = useState<Set<string>>(new Set()); const [preview, setPreview] = useState<Preview | null>(null);
  const list = useQuery({ queryKey: ["subs", status, page], queryFn: () => api<{ data: Row[]; page: number; pageSize: number; total: number; counts: Record<string, number> }>("GET", `/admin/submissions${qs({ status, page })}`) });
  const bulk = useMutation({
    mutationFn: (confirm: boolean) => api<Preview>("POST", "/admin/submissions/bulk-approve", { ids: [...sel], confirm }),
    onSuccess: (r) => { setPreview(r); if (r.committed) { setSel(new Set()); void qc.invalidateQueries({ queryKey: ["subs"] }); } },
  });
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const d = list.data;
  return (
    <>
      <PageBand title="Review queue" sub="Approve or reject each record. Nothing joins the research dataset until a reviewer approves it." />
      <div className="grid">
        {Object.entries(d?.counts ?? {}).map(([k, v]) => <div className="card stat" key={k}><b>{v}</b><span>{k.replace(/_/g, " ").toLowerCase()}</span></div>)}
      </div>
      <div className="toolbar">
        <label>Status <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); setSel(new Set()); setPreview(null); }}>{STATUSES.map((s) => <option key={s} value={s}>{s ? s.replace(/_/g, " ").toLowerCase() : "all"}</option>)}</select></label>
        <button className="btn" disabled={sel.size === 0 || bulk.isPending} onClick={() => bulk.mutate(false)}>Check {sel.size} selected for bulk approval</button>
      </div>
      <ErrorBox error={list.error ?? bulk.error} />
      {list.isLoading ? <Loading /> : (
        <div className="tablewrap"><table>
          <thead><tr><th><span className="sr">Select</span></th><th>Reference</th><th>Participant</th><th>Status</th><th>Issues</th><th>Received</th></tr></thead>
          <tbody>{d!.data.map((r) => (
            <tr key={r.id}>
              <td>{r.status === "PENDING" ? <input type="checkbox" aria-label={`Select ${r.reference}`} checked={sel.has(r.id)} onChange={() => toggle(r.id)} /> : null}</td>
              <td><Link to={`/admin/submissions/${r.id}`}>{r.reference}</Link></td><td>{r.studyCode} / {r.participantCode}</td><td><Pill value={r.status} /></td>
              <td>{r.errors} errors, {r.warnings} warnings</td><td>{fmtDate(r.createdAt)}</td>
            </tr>))}
            {d!.data.length === 0 && <tr><td colSpan={6} style={{ textAlign: "center", padding: "2.2rem 1rem" }}><Icon name="circle-check" /> <strong>Nothing waiting in this view.</strong><br /><span className="muted">New submissions appear here as soon as a collector sends them.</span></td></tr>}
          </tbody></table></div>
      )}
      {d && <Pager page={d.page} pageSize={d.pageSize} total={d.total} onPage={setPage} />}
      {preview && (
        <div className="card" aria-label="Bulk approval check">
          <h2>{preview.committed ? "Bulk approval done" : "Bulk approval check"}</h2>
          <p>{Object.entries(preview.counts).map(([k, v]) => `${v} ${k.replace("_", " ")}`).join(" · ")}</p>
          {preview.committed ? <div className="ok">{preview.approvedCount} approved in one step.</div> : (
            <>
              <p className="muted">Everything is checked again on the server when you confirm. Approval is all or nothing: if any selected record fails, none are approved.</p>
              <button className="btn primary" disabled={bulk.isPending || preview.counts.valid !== preview.items.length} onClick={() => bulk.mutate(true)}>Approve all {preview.items.length}</button>
              {preview.counts.valid !== preview.items.length && <span className="muted"> Only a selection where every record is valid can be approved in bulk. Deselect the others.</span>}
            </>
          )}
          <ul>{preview.items.filter((i) => i.class !== "valid").map((i) => <li key={i.id}><strong>{i.reference ?? i.id}</strong> <Pill value={i.class} /> {i.reasons.join("; ")}</li>)}</ul>
        </div>
      )}
    </>
  );
}

const SECTIONS: [string, string][] = [["participant", "A. Participant"], ["diagnosis", "B. Diagnosis"], ["treatment", "C. Treatment"], ["response", "D. Response"], ["genetics", "E. Genetic test"], ["consent", "F. Consent"]];

export function SubmissionDetail() {
  const { id } = useParams(); const qc = useQueryClient(); const { can } = useAuth();
  const [reason, setReason] = useState(""); const [confirmReject, setConfirmReject] = useState(false);
  const q = useQuery({ queryKey: ["sub", id], queryFn: () => api<any>("GET", `/admin/submissions/${id}`) });
  const done = () => { void qc.invalidateQueries({ queryKey: ["sub", id] }); void qc.invalidateQueries({ queryKey: ["subs"] }); };
  const approve = useMutation({ mutationFn: () => api("POST", `/admin/submissions/${id}/approve`), onSuccess: done });
  const reject = useMutation({ mutationFn: () => api("POST", `/admin/submissions/${id}/reject`, { reason }), onSuccess: () => { setConfirmReject(false); done(); } });
  if (q.isLoading) return <Loading />;
  if (q.error) return <ErrorBox error={q.error} />;
  const s = q.data; const open = ["PENDING", "DUPLICATE_REVIEW", "VALIDATION_FAILED"].includes(s.status);
  const vs = s.validationSummary ?? {};
  const redacted = s.status === "APPROVED";
  return (
    <>
      <PageBand title={s.reference} sub={`Status: ${String(s.status).replace(/_/g, " ").toLowerCase()}`} crumbs={[{ label: "Review queue", to: "/admin" }, { label: s.reference }]} />
      <p className="muted">Received {fmtDate(s.createdAt)}{s.reviewedAt ? ` · reviewed ${fmtDate(s.reviewedAt)}` : ""}{s.rejectionReason ? ` · reason: ${s.rejectionReason}` : ""}</p>
      {redacted && <div className="note">Approved. The staged copy has been redacted; the data now lives in the normalised tables.</div>}
      {(vs.errors?.length > 0 || vs.warnings?.length > 0 || vs.duplicate) && (
        <div className="card"><h2>Validation</h2>
          {vs.duplicate && <div className="note">Possible duplicate: {vs.duplicate.message}</div>}
          {vs.errors?.length > 0 && <><h3>Errors (block approval)</h3><ul>{vs.errors.map((e: any, i: number) => <li key={i}><code>{e.code}</code> {e.message}</li>)}</ul></>}
          {vs.warnings?.length > 0 && <><h3>Warnings (limit later analyses)</h3><ul>{vs.warnings.map((e: any, i: number) => <li key={i}><code>{e.code}</code> {e.message}</li>)}</ul></>}
        </div>
      )}
      {!redacted && s.payload && SECTIONS.map(([k, label]) => s.payload[k] ? (
        <div className="card" key={k}><h2>{label}</h2><dl className="kv">{Object.entries(s.payload[k]).map(([f, v]) => <><dt key={`t${f}`}>{f}</dt><dd key={`d${f}`}>{v === null ? "unknown" : typeof v === "object" ? JSON.stringify(v) : String(v)}</dd></>)}</dl></div>
      ) : null)}
      <ErrorBox error={approve.error ?? reject.error} />
      {open && can("submissions.review") && (
        <div className="card"><h2>Decision</h2>
          <div className="toolbar">
            <button className="btn primary" disabled={approve.isPending || (vs.errors?.length ?? 0) > 0} onClick={() => approve.mutate()}>Approve</button>
            {(vs.errors?.length ?? 0) > 0 && <span className="muted">Resolve the errors first (or add the missing vocabulary term) and the record will re-validate on approval.</span>}
          </div>
          <div className="field"><label htmlFor="reason">Rejection reason</label><textarea id="reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} /></div>
          {!confirmReject ? <button className="btn danger" disabled={reason.trim().length < 3} onClick={() => setConfirmReject(true)}>Reject…</button>
            : <><span>Reject this submission?</span> <button className="btn danger" disabled={reject.isPending} onClick={() => reject.mutate()}>Yes, reject</button> <button className="btn" onClick={() => setConfirmReject(false)}>Cancel</button></>}
        </div>
      )}
    </>
  );
}
