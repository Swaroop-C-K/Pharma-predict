import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, qs } from "../api";
import { useAuth } from "../auth";
import { ErrorBox, Loading, PageBand, Pager, Pill, fmtDate } from "../ui";

export function Audit() {
  const [page, setPage] = useState(1); const [outcome, setOutcome] = useState(""); const [action, setAction] = useState("");
  const q = useQuery({ queryKey: ["audit", page, outcome, action], queryFn: () => api<any>("GET", `/admin/audit-logs${qs({ page, outcome, action: action || undefined })}`) });
  return (
    <>
      <PageBand title="Audit log" sub="Who did what and when. Passwords, tokens and sequence data are never recorded here." />
      <div className="toolbar">
        <label>Outcome <select value={outcome} onChange={(e) => { setOutcome(e.target.value); setPage(1); }}><option value="">all</option><option>SUCCESS</option><option>FAILURE</option><option>DENIED</option></select></label>
        <label>Action <input value={action} onChange={(e) => { setAction(e.target.value.toUpperCase()); setPage(1); }} placeholder="e.g. LOGIN" style={{ width: 180 }} /></label>
      </div>
      <ErrorBox error={q.error} />
      {q.isLoading ? <Loading /> : q.data && (
        <>
          <div className="tablewrap"><table><thead><tr><th>When</th><th>Action</th><th>Outcome</th><th>Resource</th><th>Detail</th></tr></thead>
            <tbody>{q.data.data.map((r: any) => <tr key={r.id}><td>{fmtDate(r.createdAt)}</td><td>{r.action}</td><td><Pill value={r.outcome} /></td><td>{r.resourceType ? `${r.resourceType} ${String(r.resourceId ?? "").slice(0, 8)}` : "none"}</td><td><small>{r.metadata ? JSON.stringify(r.metadata) : ""}</small></td></tr>)}</tbody></table></div>
          <Pager page={q.data.page} pageSize={q.data.pageSize} total={q.data.total} onPage={setPage} />
        </>
      )}
    </>
  );
}

export function Users() {
  const qc = useQueryClient(); const { me } = useAuth();
  const [page, setPage] = useState(1);
  const q = useQuery({ queryKey: ["users", page], queryFn: () => api<any>("GET", `/admin/users${qs({ page })}`) });
  const health = useQuery({ queryKey: ["health"], queryFn: () => api<any>("GET", "/admin/system/health") });
  const [form, setForm] = useState({ email: "", displayName: "", role: "RESEARCHER", password: "" });
  const create = useMutation({ mutationFn: () => api("POST", "/admin/users", form), onSuccess: () => { setForm({ email: "", displayName: "", role: "RESEARCHER", password: "" }); void qc.invalidateQueries({ queryKey: ["users"] }); } });
  const patch = useMutation({ mutationFn: (a: { id: string; body: object }) => api("PATCH", `/admin/users/${a.id}`, a.body), onSuccess: () => void qc.invalidateQueries({ queryKey: ["users"] }) });
  const submit = (e: FormEvent) => { e.preventDefault(); create.mutate(); };
  return (
    <>
      <PageBand title="Staff accounts" sub="Roles are enforced by the server on every request." />
      {health.data && <div className="grid"><div className="card stat"><b>{health.data.database}</b><span>database</span></div><div className="card stat"><b>{health.data.jobs.queued}</b><span>jobs queued</span></div><div className="card stat"><b>{health.data.jobs.failed}</b><span>jobs failed</span></div></div>}
      <ErrorBox error={q.error ?? patch.error} />
      {q.isLoading ? <Loading /> : q.data && (
        <>
          <div className="tablewrap"><table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Active</th><th></th></tr></thead>
            <tbody>{q.data.data.map((u: any) => (
              <tr key={u.id}><td>{u.displayName}</td><td>{u.email}</td>
                <td><select aria-label={`Role for ${u.email}`} value={u.role} disabled={u.id === me?.user.id} onChange={(e) => patch.mutate({ id: u.id, body: { role: e.target.value } })}><option>SUPER_ADMIN</option><option>ADMIN</option><option>RESEARCHER</option></select></td>
                <td>{u.isActive ? "yes" : "no"}</td>
                <td><button className="btn" disabled={u.id === me?.user.id} onClick={() => patch.mutate({ id: u.id, body: { isActive: !u.isActive } })}>{u.isActive ? "Deactivate" : "Reactivate"}</button></td></tr>))}</tbody></table></div>
          <Pager page={q.data.page} pageSize={q.data.pageSize} total={q.data.total} onPage={setPage} />
        </>
      )}
      <form className="card" onSubmit={submit} aria-label="Add staff member" style={{ maxWidth: 520 }}>
        <h2>Add a staff member</h2>
        <div className="field"><label htmlFor="n">Display name</label><input id="n" required value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} /></div>
        <div className="field"><label htmlFor="e">Email</label><input id="e" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
        <div className="field"><label htmlFor="r">Role</label><select id="r" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}><option>RESEARCHER</option><option>ADMIN</option><option>SUPER_ADMIN</option></select></div>
        <div className="field"><label htmlFor="p">Initial password</label><input id="p" type="password" autoComplete="new-password" required minLength={12} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /><small className="muted">At least 12 characters with upper-case, lower-case and a digit. Share it through a separate secure channel.</small></div>
        <ErrorBox error={create.error} />
        <button className="btn primary" disabled={create.isPending}>Create account</button>
      </form>
    </>
  );
}
