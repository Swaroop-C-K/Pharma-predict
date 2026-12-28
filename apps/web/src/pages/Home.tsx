import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../auth";
import { ErrorBox, Icon, PageBand, type IconName } from "../ui";
import helix from "../assets/photos/dna-helix.jpg";

/* Code-native tile visuals built from what each screen really shows (form, queue, genotype, chart). */
const Ink = "#14202e";
function ArtSubmit() {
  return (
    <svg viewBox="0 0 220 170" role="img" aria-label="A form with sections A to F">
      <rect x="40" y="14" width="140" height="142" rx="14" fill="#fff" />
      {[0, 1, 2].map((i) => <g key={i}><rect x="56" y={34 + i * 30} width="40" height="7" rx="3.5" fill={Ink} opacity=".75" /><rect x="56" y={46 + i * 30} width="108" height="12" rx="6" fill="#e3e7ed" /></g>)}
      <g>{["A", "B", "C", "D", "E", "F"].map((l, i) => <g key={l}><circle cx={64 + i * 18.5} cy="132" r="7.5" fill={i < 4 ? "#0a5ec7" : "#cfd6df"} /><text x={64 + i * 18.5} y="135" fontSize="8" fontWeight="700" textAnchor="middle" fill={i < 4 ? "#fff" : Ink}>{l}</text></g>)}</g>
    </svg>
  );
}
function ArtReview() {
  return (
    <svg viewBox="0 0 220 170" role="img" aria-label="A stack of records with approve marks">
      {[0, 1, 2].map((i) => (
        <g key={i} transform={`translate(${30 + i * 6} ${18 + i * 38})`}>
          <rect width="160" height="44" rx="12" fill="#fff" opacity={1 - i * 0.12} />
          <rect x="14" y="12" width="70" height="7" rx="3.5" fill={Ink} opacity=".7" /><rect x="14" y="26" width="46" height="6" rx="3" fill="#cfd6df" />
          <circle cx="136" cy="22" r="12" fill={i === 1 ? "#8a2d57" : "#1f7a45"} />
          <path d={i === 1 ? "M131 17l10 10M141 17l-10 10" : "M130 22l5 5 9-10"} stroke="#fff" strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      ))}
    </svg>
  );
}
function ArtGenetics() {
  return (
    <svg viewBox="0 0 220 170" role="img" aria-label="Two haplotypes forming a diplotype">
      <rect x="22" y="26" width="176" height="118" rx="16" fill="#fff" />
      {[0, 1].map((r) => (
        <g key={r}>
          <line x1="44" x2="176" y1={64 + r * 38} y2={64 + r * 38} stroke="#cfd6df" strokeWidth="5" strokeLinecap="round" />
          {[0, 1, 2, 3, 4].map((i) => <circle key={i} cx={52 + i * 29} cy={64 + r * 38} r="8" fill={(i + r * 2) % 3 === 0 ? "#8a2d57" : (i + r) % 2 ? "#0a5ec7" : "#8a7cc7"} />)}
        </g>
      ))}
      <text x="110" y="132" fontSize="15" fontWeight="700" textAnchor="middle" fill={Ink} fontFamily="Source Serif 4 Variable, Georgia, serif">*1 / *2</text>
    </svg>
  );
}
function ArtAnalytics() {
  const bars = [0.62, 0.78, 0.44, 0.7];
  return (
    <svg viewBox="0 0 220 170" role="img" aria-label="Bars with confidence intervals">
      <rect x="22" y="18" width="176" height="134" rx="16" fill="#fff" />
      {bars.map((v, i) => {
        const x = 46 + i * 40, h = v * 96, y = 132 - h;
        return (
          <g key={i}>
            <rect x={x} y={y} width="24" height={h} rx="5" fill={["#0a5ec7", "#8a7cc7", "#8a2d57", "#4f9a76"][i]} />
            <line x1={x + 12} x2={x + 12} y1={y - 9} y2={y + 9} stroke={Ink} strokeWidth="2" /><line x1={x + 6} x2={x + 18} y1={y - 9} y2={y - 9} stroke={Ink} strokeWidth="2" /><line x1={x + 6} x2={x + 18} y1={y + 9} y2={y + 9} stroke={Ink} strokeWidth="2" />
          </g>
        );
      })}
      <text x="110" y="146" fontSize="9" textAnchor="middle" fill="#566274">n shown under every bar</text>
    </svg>
  );
}

type TileDef = { key: string; tone: "lav" | "sky" | "rose" | "sage"; title: string; text: string; to: string; perm?: string; art: JSX.Element; dots: string[] };
const TILES: TileDef[] = [
  { key: "submit", tone: "sage", title: "Submit data", text: "Collectors enter a pseudonymous, consented record in six short sections.", to: "/submit", art: <ArtSubmit />, dots: ["#0a5ec7", "#4f9a76", "#8a7cc7", "#cfd6df"] },
  { key: "review", tone: "rose", title: "Review queue", text: "Approve or reject one record, or check a bulk first. Nothing joins the dataset unreviewed.", to: "/admin", perm: "submissions.review", art: <ArtReview />, dots: ["#1f7a45", "#8a5a00", "#8a2d57"] },
  { key: "genetics", tone: "lav", title: "Genotypes", text: "Upload a VCF, validate it, and read the star alleles with every reason and limit.", to: "/participants", perm: "participants.read", art: <ArtGenetics />, dots: ["#8a2d57", "#8a7cc7", "#0a5ec7", "#4f9a76", "#1c8c86"] },
  { key: "analytics", tone: "sky", title: "Analytics", text: "Cohort frequencies against gnomAD and association tests with sample sizes and intervals.", to: "/analytics", perm: "analytics.read", art: <ArtAnalytics />, dots: ["#0a5ec7", "#b0446b", "#4f9a76", "#8a7cc7", "#8a93a3"] },
];

const FLOW: { icon: IconName; title: string; text: string }[] = [
  { icon: "file-text", title: "Submit", text: "A collector enters the record. Identity fields are refused." },
  { icon: "clipboard-check", title: "Review", text: "A reviewer checks, approves or rejects. Bulk approval is all or nothing." },
  { icon: "file-up", title: "Validate", text: "Uploaded files are quarantined, hashed and checked before use." },
  { icon: "dna", title: "Interpret", text: "Star alleles come from CPIC tables. Gaps give unresolved, never a guess." },
  { icon: "chart-column", title: "Analyse", text: "Associations with n, method, intervals and limits. Cells under 5 are masked." },
];

export function Home() {
  const { me, can } = useAuth();
  const root = useRef<HTMLDivElement>(null);

  // Motion: one hero timeline plus a gentle rise on tiles and steps. Nothing is hidden at rest (opacity never starts at 0),
  // and everything is skipped when the user prefers reduced motion or when GSAP cannot start.
  useEffect(() => {
    let cleanup: (() => void) | undefined;
    let cancelled = false;
    (async () => {
      try {
        const [{ gsap }, { ScrollTrigger }] = await Promise.all([import("gsap"), import("gsap/ScrollTrigger")]);
        if (cancelled || !root.current || typeof window.matchMedia !== "function") return;
        gsap.registerPlugin(ScrollTrigger);
        const mm = gsap.matchMedia(root.current);
        mm.add("(prefers-reduced-motion: no-preference)", () => {
          gsap.from(".hero-in", { y: 18, opacity: 0.2, duration: 0.6, ease: "power3.out", stagger: 0.08, clearProps: "all" });
          gsap.from(".tile", { y: 28, opacity: 0.35, duration: 0.6, ease: "power3.out", stagger: 0.08, clearProps: "all", scrollTrigger: { trigger: ".tiles", start: "top 88%" } });
          gsap.from(".flow-step", { y: 18, opacity: 0.35, duration: 0.5, ease: "power3.out", stagger: 0.07, clearProps: "all", scrollTrigger: { trigger: ".flow", start: "top 90%" } });
        });
        cleanup = () => mm.revert();
      } catch { /* motion is optional */ }
    })();
    return () => { cancelled = true; cleanup?.(); };
  }, []);

  return (
    <div ref={root} className="bleed">
      <section className="band" style={{ paddingBlock: "3.5rem 4.5rem", marginBottom: 0 }}>
        <div className="band-inner">
          <div>
            <h1 className="hero-in">Every genotype call shows what it could not see.</h1>
            <p className="sub hero-in">A research database for CYP2C19 and CYP2D6. It reports associations with their sample size, method and limits, and never gives treatment advice.</p>
            <div className="actions hero-in" style={{ marginTop: "1.6rem" }}>
              <Link className="btn light" to="/submit">Open the submission form</Link>
              {!me && <Link className="btn ghost-light" to="/login">Staff sign in</Link>}
              {can("analytics.read") && <Link className="btn ghost-light" to="/analytics">Open analytics</Link>}
            </div>
          </div>
          <div className="band-aside hero-in">
            <h2>Explore by gene</h2>
            <div className="letters">
              <Link className="letter wide" to="/analytics?gene=CYP2C19">CYP2C19</Link>
              <Link className="letter wide" to="/analytics?gene=CYP2D6">CYP2D6</Link>
            </div>
            <p style={{ color: "var(--on-band-muted)", margin: ".9rem 0 0", fontSize: ".95rem" }}>Frequencies in an open South Asian cohort, compared with gnomAD. Staff sign-in needed to view.</p>
          </div>
        </div>
      </section>

      <section className="section tint bleed" aria-labelledby="explore">
        <div className="wrap">
          <div className="section-head">
            <h2 className="section-title" id="explore" style={{ marginTop: 0 }}>Explore the platform.</h2>
            <a className="link-chev" href="#rules">Read the ground rules <Icon name="chevron-right" /></a>
          </div>
          <div className="tiles">
            {TILES.map((t) => {
              const allowed = !t.perm || can(t.perm);
              return (
                <article className={`tile ${t.tone}`} key={t.key}>
                  <div className="tile-art">{t.art}</div>
                  <div className="dots" aria-hidden="true">{t.dots.map((c, i) => <span className="dot" key={i} style={{ background: c }} />)}</div>
                  <h3>{t.title}</h3>
                  <p>{t.text}</p>
                  <div className="tile-actions">
                    <Link className="btn primary" to={allowed ? t.to : "/login"} state={allowed ? undefined : { from: t.to }}>{allowed ? "Open" : "Sign in"}</Link>
                    <a className="link-chev" href="#how">How it works <Icon name="chevron-right" /></a>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      <section className="section white bleed" id="how" aria-labelledby="how-title">
        <div className="wrap">
          <h2 className="section-title" id="how-title" style={{ marginTop: 0 }}>How a record is handled.</h2>
          <div className="flow">
            {FLOW.map((s, i) => (
              <div className="flow-step" key={s.title}>
                <span className="step-no" aria-hidden="true">{i + 1}</span>
                <Icon name={s.icon} />
                <h3>{s.title}</h3>
                <p>{s.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="section tint bleed" id="rules" aria-labelledby="rules-title">
        <div className="wrap" style={{ display: "grid", gap: "1.2rem", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))" }}>
          <div className="card" style={{ margin: 0 }}>
            <h2 id="rules-title" style={{ marginTop: 0 }}>Ground rules</h2>
            <ul className="rules">
              <li><Icon name="shield-check" /><span>Only synthetic data and two open public sources, 1000 Genomes and gnomAD, are loaded. Other real data stays blocked until ethics approval is recorded.</span></li>
              <li><Icon name="lock" /><span>No names, birth dates, addresses or ID numbers are stored. People have pseudonymous codes.</span></li>
              <li><Icon name="circle-alert" /><span>An unresolved genotype stays unresolved. CYP2D6 needs copy-number evidence that a plain VCF cannot give.</span></li>
              <li><Icon name="circle-check" /><span>Counts of 1 to 4 are masked, and every chart states its sample size.</span></li>
            </ul>
          </div>
          <div className="photo-card" style={{ margin: 0 }}>
            <div className="copy">
              <Icon name="stethoscope" />
              <h2 style={{ margin: 0 }}>Built on public reference tables</h2>
              <p style={{ margin: 0 }}>Star alleles come from the CPIC allele tables. The open cohort is checked against gnomAD at every CPIC site.</p>
              <Link className="link-chev" to={can("analytics.read") ? "/analytics" : "/login"}>See the comparison <Icon name="chevron-right" /></Link>
            </div>
            {/* Photo: "Dna Helix" by Bango Renders (stocksnap, CC0). See assets/photos/CREDITS.html.txt. Credit stays in source, not on the page. */}
            <div className="photo" role="img" aria-label="A rendered DNA double helix against a dark blurred background" style={{ backgroundImage: `url(${helix})` }} />
          </div>
        </div>
      </section>

      <section className="cta-band bleed">
        <h2>Contribute a consented record.</h2>
        <p>Collectors need an access code from the project team. Every record is reviewed before it reaches the dataset.</p>
        <Link className="btn light" to="/submit">Open the submission form</Link>
      </section>
    </div>
  );
}

export function Login() {
  const { login, me } = useAuth();
  const nav = useNavigate();
  const loc = useLocation() as { state?: { from?: string } };
  const [email, setEmail] = useState(""); const [password, setPassword] = useState("");
  const [err, setErr] = useState<unknown>(null); const [busy, setBusy] = useState(false);
  if (me) return <><PageBand title="You are signed in" sub={`Signed in as ${me.user.displayName}.`} /><div className="card"><Link className="btn primary" to="/">Continue</Link></div></>;
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setErr(null);
    try { await login(email, password); nav(loc.state?.from ?? "/", { replace: true }); } catch (x) { setErr(x); } finally { setBusy(false); }
  };
  return (
    <>
      <PageBand title="Staff sign in" sub="For reviewers, researchers and administrators." />
      <form className="card" onSubmit={submit} style={{ maxWidth: 460 }} aria-label="Staff sign in">
        <div className="field"><label htmlFor="email">Email</label><input id="email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></div>
        <div className="field"><label htmlFor="password">Password</label><input id="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></div>
        <ErrorBox error={err} />
        <button className="btn primary" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
        <p className="muted" style={{ marginBottom: 0 }}>Too many failed attempts lock sign-in for a while. All sign-ins are recorded.</p>
      </form>
    </>
  );
}
