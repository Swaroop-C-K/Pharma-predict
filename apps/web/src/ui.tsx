import { useState, type ReactNode } from "react";
import { Link, NavLink, Navigate, Outlet, useLocation } from "react-router-dom";
import { ApiError, DEMO } from "./api";
import { useAuth } from "./auth";
import { applyTheme, readTheme, type ThemeChoice } from "./theme";

export const RESEARCH_NOTICE = "Research use only. Not for diagnosis, treatment or dosing decisions. Synthetic data only until ethics approval is recorded.";

// Lucide outline icons fetched with the tastemaker script; stroke is currentColor so they follow text colour in both themes.
const iconFiles = import.meta.glob("./assets/icons/*.svg", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
const icons: Record<string, string> = Object.fromEntries(
  Object.entries(iconFiles).map(([p, s]) => [p.split("/").pop()!.replace(".svg", ""), s.replace(/ width="48" height="48"/, "")]),
);
export type IconName = "house" | "user" | "log-in" | "shield-check" | "dna" | "chart-column" | "clipboard-check" | "users" | "file-up" | "file-text" | "lock" | "stethoscope" | "circle-check" | "chevron-right" | "flask-conical" | "circle-alert" | "upload" | "sun" | "moon" | "monitor";

export function Icon({ name, label }: { name: IconName; label?: string }) {
  return <span className="icon" role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true} dangerouslySetInnerHTML={{ __html: icons[name] ?? "" }} />;
}

/** Two interlocking rings: the two alleles of a genotype. Constructed from primitives, not a letter in a box. */
export function Logo({ size = 36 }: { size?: number }) {
  return (
    <svg viewBox="0 0 44 44" width={size} height={size} aria-hidden="true" focusable="false">
      <defs><clipPath id="pp-cap"><rect x="3" y="14.5" width="38" height="15" rx="7.5" /></clipPath></defs>
      <g transform="rotate(-40 22 22)">
        <g clipPath="url(#pp-cap)">
          <rect x="3" y="14" width="19" height="16" fill="var(--primary)" />
          <rect x="22" y="14" width="19" height="16" fill="var(--accent)" />
        </g>
        <path d="M7 22 C12 12.5 17 12.5 22 22 S32 31.5 37 22" fill="none" stroke="#ffffff" strokeWidth="2.4" strokeLinecap="round" />
      </g>
    </svg>
  );
}

const THEME_OPTIONS: { value: ThemeChoice; label: string; icon: IconName }[] = [
  { value: "system", label: "Match my device", icon: "monitor" },
  { value: "light", label: "Light theme", icon: "sun" },
  { value: "dark", label: "Dark theme", icon: "moon" },
];

/** Three-way theme switch. The choice is remembered on this device; "system" follows the operating system. */
export function ThemeToggle() {
  const [choice, setChoice] = useState<ThemeChoice>(readTheme);
  const pick = (v: ThemeChoice) => { setChoice(v); applyTheme(v); };
  return (
    <div className="theme" role="radiogroup" aria-label="Colour theme">
      {THEME_OPTIONS.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={choice === o.value} aria-label={o.label} title={o.label} onClick={() => pick(o.value)}><Icon name={o.icon} /></button>
      ))}
    </div>
  );
}

export function Banner() {
  return <div className="banner" role="note"><strong>Research only.</strong> {RESEARCH_NOTICE.replace("Research use only. ", "")}</div>;
}

export function ErrorBox({ error }: { error: unknown }) {
  if (!error) return null;
  const e = error instanceof ApiError ? error : null;
  const details = Array.isArray(e?.details) ? (e!.details as { path: string; message: string }[]) : [];
  return (
    <div className="error" role="alert">
      <strong>{e ? e.message : "Something went wrong."}</strong>
      {details.length > 0 && <ul>{details.slice(0, 12).map((d, i) => <li key={i}>{d.path ? <code>{d.path}</code> : null} {d.message}</li>)}</ul>}
      {e?.correlationId && <small>Reference: {e.correlationId}</small>}
    </div>
  );
}

/** Skeleton card while data loads (replaces a bare "Loading" line). */
export function Loading({ what = "Loading" }: { what?: string }) {
  return (
    <div className="card" role="status" aria-live="polite">
      <span className="sr">{what}…</span>
      <span className="skel" style={{ width: "38%", height: "1.4rem" }} /><span className="skel" /><span className="skel" style={{ width: "72%" }} />
    </div>
  );
}

export function Pager({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <div className="pager">
      <button className="btn sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</button>
      <span>Page {page} of {pages} · {total} total</span>
      <button className="btn sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</button>
    </div>
  );
}

export function Pill({ value }: { value: string }) {
  const tone = /APPROVED|SUCCEEDED|HIGH|OK|PASSED|VALIDATED|GIVEN|SUCCESS/.test(value) ? "good" : /FAILED|REJECTED|DENIED|FAILURE|UNRESOLVED/.test(value) ? "bad" : /LIMITED|DUPLICATE|WARN|PENDING|QUEUED|RUNNING|NOT_ANALYSABLE/.test(value) ? "warn" : "neutral";
  return <span className={`pill ${tone}`}>{value.replace(/_/g, " ").toLowerCase()}</span>;
}

export function Field({ label, hint, error, children, id }: { label: string; hint?: string; error?: string; children: ReactNode; id: string }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children}
      {hint && <small className="muted">{hint}</small>}
      {error && <small className="field-error" role="alert">{error}</small>}
    </div>
  );
}

/** Page header band: breadcrumb, serif title, one-line subtitle, optional aside (circular jump buttons etc.). */
export function PageBand({ title, sub, crumbs, aside, children }: { title: string; sub?: string; crumbs?: { label: string; to?: string }[]; aside?: ReactNode; children?: ReactNode }) {
  const trail = crumbs ?? [{ label: title }];
  return (
    <section className="band">
      <div className={`band-inner${aside ? "" : " solo"}`}>
        <nav className="crumbs" aria-label="Breadcrumb">
          <Link to="/">Home</Link>
          {trail.map((c, i) => (
            <span key={i} style={{ display: "contents" }}><Icon name="chevron-right" />{c.to ? <Link to={c.to}>{c.label}</Link> : <span aria-current="page">{c.label}</span>}</span>
          ))}
        </nav>
        <div>
          <h1>{title}</h1>
          {sub && <p className="sub">{sub}</p>}
          {children}
        </div>
        {aside && <div className="band-aside">{aside}</div>}
      </div>
    </section>
  );
}

/** Route guard. UX only: the API enforces every permission again. */
export function RequirePerm({ perm, children }: { perm?: string; children?: ReactNode }) {
  const { me, loading, can } = useAuth();
  const loc = useLocation();
  if (loading) return <Loading what="Checking your session" />;
  if (!me) return <Navigate to="/login" replace state={{ from: loc.pathname }} />;
  if (perm && !can(perm)) return <><PageBand title="Not available for your role" crumbs={[{ label: "Restricted" }]} sub="Your role does not include access to this page." /></>;
  return <>{children ?? <Outlet />}</>;
}

export function Shell() {
  const { me, can, logout } = useAuth();
  return (
    <>
      <Banner />
      {DEMO && <div className="demo-note" role="note">Public demo: a read-only view of a synthetic cohort plus open 1000 Genomes and gnomAD aggregates. Submission, review and sign-in need the full stack, which runs locally with Docker.</div>}
      <header className="topbar">
        <Link to="/" className="brand"><Logo /><span>Pharma Predict<small>CYP2C19 · CYP2D6</small></span></Link>
        <nav aria-label="Main">
          {!DEMO && <NavLink to="/submit">Submit data</NavLink>}
          {can("analytics.read") && <NavLink to="/analytics">Analytics</NavLink>}
          {can("submissions.review") && <NavLink to="/admin">Review</NavLink>}
          {can("participants.read") && <NavLink to="/participants">Participants</NavLink>}
          {can("audit.read") && <NavLink to="/audit">Audit log</NavLink>}
          {can("users.manage") && <NavLink to="/users">Staff</NavLink>}
        </nav>
        <div className="who">
          <ThemeToggle />
          {me ? <><span title={me.user.email}><Icon name="user" /> {me.user.displayName} · {me.user.role.replace("_", " ").toLowerCase()}</span>{!DEMO && <button className="btn sm" onClick={() => void logout()}>Sign out</button>}</>
            : DEMO ? null : <NavLink to="/login" className="signin"><Icon name="user" /> Staff sign in</NavLink>}
        </div>
      </header>
      <main><Outlet /></main>
      <footer className="foot">
        <span>Associations only; no causal or clinical claims. Every result lists its sample size, method and limitations.</span>
        <span>Reference data: CPIC / PharmVar, gnomAD, 1000 Genomes</span>
      </footer>
    </>
  );
}

export const fmtDate = (s?: string | null) => (s ? new Date(s).toLocaleString() : "none");
