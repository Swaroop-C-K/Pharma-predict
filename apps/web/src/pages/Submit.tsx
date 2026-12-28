import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { ApiError, api } from "../api";
import { ErrorBox, Field, Loading, PageBand } from "../ui";

type Vocab = { diseases: string[]; medications: { drugName: string; drugClass: string | null }[]; consentVersions: string[] };
type AE = { term: string; severity: string };
const TURNSTILE_KEY = import.meta.env.VITE_TURNSTILE_SITEKEY as string | undefined;

// ---- payload building (pure, tested) ----
const num = (s: string | undefined) => (s === undefined || s.trim() === "" ? undefined : Number(s));
const str = (s: string | undefined) => (s === undefined || s.trim() === "" ? undefined : s.trim());
const tri = (s: string | undefined): boolean | null | undefined => (s === "yes" ? true : s === "no" ? false : s === "unknown" ? null : undefined);
const prune = <T extends Record<string, unknown>>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

export function buildPayload(f: Record<string, string>, ae: AE[], captchaToken: string) {
  const adverse = f["response.adverse"] === "present" ? ae.filter((a) => a.term.trim()).map((a) => prune({ term: a.term.trim(), severity: str(a.severity) })) : f["response.adverse"] === "none" ? [] : undefined;
  const genetics = f["genetics.testType"] ? prune({ testType: f["genetics.testType"], platform: str(f["genetics.platform"]), sampleType: str(f["genetics.sampleType"]), referenceGenome: str(f["genetics.referenceGenome"]),
    laboratoryOrDataset: str(f["genetics.laboratoryOrDataset"]), datasetAccession: str(f["genetics.datasetAccession"]) }) : undefined;
  return prune({
    collectorCode: str(f.collectorCode), captchaToken, dataOrigin: "SYNTHETIC",
    participant: prune({ studyCode: str(f["participant.studyCode"]), participantCode: str(f["participant.participantCode"]), ageAtCollection: num(f["participant.age"]),
      sexRecorded: str(f["participant.sex"]), region: str(f["participant.region"]), dietCategory: str(f["participant.diet"]) }),
    diagnosis: prune({ diseaseName: str(f["diagnosis.disease"]), diagnosisDate: str(f["diagnosis.date"]), baselineSeverity: num(f["diagnosis.severity"]), severityScale: str(f["diagnosis.scale"]) }),
    treatment: prune({ medicationName: str(f["treatment.medication"]), doseValue: num(f["treatment.dose"]), doseUnit: str(f["treatment.unit"]), route: str(f["treatment.route"]), frequency: str(f["treatment.frequency"]),
      startDate: str(f["treatment.start"]), endDate: str(f["treatment.end"]), adherenceMeasure: num(f["treatment.adherence"]), adherenceMethod: str(f["treatment.adherenceMethod"]),
      concomitantMedsRecorded: tri(f["treatment.concomitant"]), cypInhibitorOrInducerPresent: tri(f["treatment.cyp"]) }),
    response: prune({ assessmentDate: str(f["response.date"]), baselineMeasure: num(f["response.baseline"]), followupMeasure: num(f["response.followup"]), scaleName: str(f["response.scale"]),
      responseCategory: str(f["response.category"]), adverseEffects: adverse, severity: str(f["response.severity"]), assessorType: str(f["response.assessor"]) }),
    genetics,
    consent: { version: str(f["consent.version"]), confirmed: f["consent.confirmed"] === "yes" ? true : undefined, collectorAuthorized: f["consent.authorized"] === "yes" ? true : undefined },
  });
}

/** Cloudflare Turnstile when a site key is configured; otherwise a clearly labelled development token (the API still verifies it). */
function Captcha({ onToken }: { onToken: (t: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!TURNSTILE_KEY) { onToken("dev-captcha-token"); return; }
    const s = document.createElement("script"); s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"; s.async = true;
    s.onload = () => (window as any).turnstile.render(ref.current, { sitekey: TURNSTILE_KEY, callback: onToken });
    document.head.appendChild(s);
    return () => { s.remove(); };
  }, [onToken]);
  return TURNSTILE_KEY ? <div ref={ref} /> : <p className="note">Development mode: no CAPTCHA site key is configured, so a placeholder token is sent. The server still runs its CAPTCHA check.</p>;
}

const Sel = ({ id, f, set, options, empty = "Not stated" }: { id: string; f: Record<string, string>; set: (k: string, v: string) => void; options: string[]; empty?: string }) => (
  <select id={id} value={f[id] ?? ""} onChange={(e) => set(id, e.target.value)}><option value="">{empty}</option>{options.map((o) => <option key={o}>{o}</option>)}</select>
);

export function Submit() {
  const vocab = useQuery({ queryKey: ["vocab"], queryFn: () => api<Vocab>("GET", "/submissions/vocabulary") });
  const [f, setF] = useState<Record<string, string>>({ "response.adverse": "unassessed", "response.category": "UNKNOWN" });
  const [ae, setAe] = useState<AE[]>([{ term: "", severity: "" }]);
  const [token, setToken] = useState("");
  const [err, setErr] = useState<unknown>(null); const [busy, setBusy] = useState(false); const [done, setDone] = useState<string | null>(null);
  const set = (k: string, v: string) => setF((p) => ({ ...p, [k]: v }));
  const fieldErrors: Record<string, string> = {};
  if (err instanceof ApiError && Array.isArray(err.details)) for (const d of err.details as { path: string; message: string }[]) fieldErrors[d.path] = d.message;
  const E = (path: string) => fieldErrors[path];

  if (done) return (
    <>
    <PageBand title="Submission received" crumbs={[{ label: "Submit data", to: "/submit" }, { label: "Received" }]} />
    <div className="card" role="status">
      <p>Your reference is <strong>{done}</strong>. Keep it to quote to the review team.</p>
      <p className="muted">The record is held for review. It is not part of the research dataset until a reviewer approves it, and you will not be told the outcome of any duplicate check.</p>
      <button className="btn" onClick={() => { setDone(null); setF({ "response.adverse": "unassessed", "response.category": "UNKNOWN" }); setAe([{ term: "", severity: "" }]); }}>Submit another</button>
    </div>
    </>
  );
  if (vocab.isLoading) return <Loading what="Loading form" />;
  if (vocab.error) return <ErrorBox error={vocab.error} />;
  const v = vocab.data!;

  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setErr(null);
    try { const r = await api<{ reference: string }>("POST", "/submissions", buildPayload(f, ae, token)); setDone(r.reference); window.scrollTo(0, 0); }
    catch (x) { setErr(x); window.scrollTo(0, 0); } finally { setBusy(false); }
  };
  const row = (children: ReactNode) => <div className="row">{children}</div>;

  return (
    <>
    <PageBand title="Submit a research record" sub="Six short sections. Leave anything you do not know blank; unknown is never recorded as no."
      aside={<><h2>Jump to a section</h2><div className="letters" role="group" aria-label="Form sections">{["A", "B", "C", "D", "E", "F"].map((l) => <a key={l} className="letter" href={`#sec-${l.toLowerCase()}`} aria-label={`Section ${l}`}>{l}</a>)}</div></>} />
    <form onSubmit={submit} noValidate aria-label="Research data submission">
      <div className="note"><strong>Never enter names, birth dates, addresses, phone numbers or national IDs.</strong> Use pseudonymous codes only. This form accepts synthetic data only until ethics approval is recorded.</div>
      <ErrorBox error={err} />
      <fieldset><legend>Collector</legend>
        {row(<>
          <Field id="collectorCode" label="Collector access code" error={E("collectorCode")} hint="Issued by the project team."><input id="collectorCode" type="password" autoComplete="off" value={f.collectorCode ?? ""} onChange={(e) => set("collectorCode", e.target.value)} /></Field>
          <Field id="origin" label="Data origin"><select id="origin" value="SYNTHETIC" disabled><option>SYNTHETIC</option></select></Field>
        </>)}
      </fieldset>

      <fieldset id="sec-a"><legend>A. Participant</legend>
        {row(<>
          <Field id="participant.studyCode" label="Study code" error={E("participant.studyCode")}><input id="participant.studyCode" value={f["participant.studyCode"] ?? ""} onChange={(e) => set("participant.studyCode", e.target.value)} /></Field>
          <Field id="participant.participantCode" label="Participant code" hint="Pseudonymous. Not a name or ID number." error={E("participant.participantCode")}><input id="participant.participantCode" value={f["participant.participantCode"] ?? ""} onChange={(e) => set("participant.participantCode", e.target.value)} /></Field>
          <Field id="participant.age" label="Age at collection" error={E("participant.ageAtCollection")}><input id="participant.age" inputMode="numeric" value={f["participant.age"] ?? ""} onChange={(e) => set("participant.age", e.target.value)} /></Field>
          <Field id="participant.sex" label="Sex recorded"><Sel id="participant.sex" f={f} set={set} options={["F", "M", "Other", "Unknown"]} /></Field>
          <Field id="participant.region" label="Region"><Sel id="participant.region" f={f} set={set} options={["North India", "South India", "Other", "Unknown"]} /></Field>
          <Field id="participant.diet" label="Diet category"><Sel id="participant.diet" f={f} set={set} options={["Vegetarian", "Non-vegetarian", "Mixed", "Unknown"]} /></Field>
        </>)}
      </fieldset>

      <fieldset id="sec-b"><legend>B. Diagnosis</legend>
        <p className="muted">Disease names come from an approved list. Ask the project team to add a missing term.</p>
        {row(<>
          <Field id="diagnosis.disease" label="Disease" error={E("diagnosis.diseaseName")}><Sel id="diagnosis.disease" f={f} set={set} options={v.diseases} empty="Choose…" /></Field>
          <Field id="diagnosis.date" label="Diagnosis date" hint="YYYY-MM-DD" error={E("diagnosis.diagnosisDate")}><input id="diagnosis.date" placeholder="2024-05-31" value={f["diagnosis.date"] ?? ""} onChange={(e) => set("diagnosis.date", e.target.value)} /></Field>
          <Field id="diagnosis.severity" label="Baseline severity" error={E("diagnosis.baselineSeverity")}><input id="diagnosis.severity" inputMode="decimal" value={f["diagnosis.severity"] ?? ""} onChange={(e) => set("diagnosis.severity", e.target.value)} /></Field>
          <Field id="diagnosis.scale" label="Severity scale" hint="Required with a severity value" error={E("diagnosis.severityScale")}><input id="diagnosis.scale" value={f["diagnosis.scale"] ?? ""} onChange={(e) => set("diagnosis.scale", e.target.value)} /></Field>
        </>)}
      </fieldset>

      <fieldset id="sec-c"><legend>C. Treatment</legend>
        {row(<>
          <Field id="treatment.medication" label="Medication" error={E("treatment.medicationName")}><Sel id="treatment.medication" f={f} set={set} options={v.medications.map((m) => m.drugName)} empty="Choose…" /></Field>
          <Field id="treatment.dose" label="Dose" error={E("treatment.doseValue")}><input id="treatment.dose" inputMode="decimal" value={f["treatment.dose"] ?? ""} onChange={(e) => set("treatment.dose", e.target.value)} /></Field>
          <Field id="treatment.unit" label="Dose unit" hint="Required with a dose" error={E("treatment.doseUnit")}><Sel id="treatment.unit" f={f} set={set} options={["mg", "mcg", "g", "mL", "IU"]} empty="Choose…" /></Field>
          <Field id="treatment.route" label="Route"><Sel id="treatment.route" f={f} set={set} options={["oral", "IV", "IM", "SC", "topical", "other"]} /></Field>
          <Field id="treatment.frequency" label="Frequency"><Sel id="treatment.frequency" f={f} set={set} options={["daily", "twice daily", "three times daily", "weekly", "as needed", "other"]} /></Field>
          <Field id="treatment.start" label="Start date" hint="YYYY-MM-DD" error={E("treatment.startDate")}><input id="treatment.start" value={f["treatment.start"] ?? ""} onChange={(e) => set("treatment.start", e.target.value)} /></Field>
          <Field id="treatment.end" label="End date" hint="YYYY-MM-DD" error={E("treatment.endDate")}><input id="treatment.end" value={f["treatment.end"] ?? ""} onChange={(e) => set("treatment.end", e.target.value)} /></Field>
          <Field id="treatment.adherence" label="Adherence (0 to 1)" error={E("treatment.adherenceMeasure")}><input id="treatment.adherence" inputMode="decimal" value={f["treatment.adherence"] ?? ""} onChange={(e) => set("treatment.adherence", e.target.value)} /></Field>
          <Field id="treatment.adherenceMethod" label="Adherence method" hint="Required with adherence" error={E("treatment.adherenceMethod")}><input id="treatment.adherenceMethod" value={f["treatment.adherenceMethod"] ?? ""} onChange={(e) => set("treatment.adherenceMethod", e.target.value)} /></Field>
          <Field id="treatment.concomitant" label="Other medications recorded?" hint="'Unknown' is not the same as 'No'."><select id="treatment.concomitant" value={f["treatment.concomitant"] ?? ""} onChange={(e) => set("treatment.concomitant", e.target.value)}><option value="">Not stated</option><option value="yes">Yes</option><option value="no">No</option><option value="unknown">Unknown</option></select></Field>
          <Field id="treatment.cyp" label="CYP inhibitor or inducer present?"><select id="treatment.cyp" value={f["treatment.cyp"] ?? ""} onChange={(e) => set("treatment.cyp", e.target.value)}><option value="">Not stated</option><option value="yes">Yes</option><option value="no">No</option><option value="unknown">Unknown</option></select></Field>
        </>)}
      </fieldset>

      <fieldset id="sec-d"><legend>D. Response</legend>
        {row(<>
          <Field id="response.category" label="Response category" error={E("response.responseCategory")}><Sel id="response.category" f={f} set={set} options={["IMPROVED", "UNCHANGED", "WORSENED", "UNKNOWN"]} empty="Choose…" /></Field>
          <Field id="response.date" label="Assessment date" hint="YYYY-MM-DD" error={E("response.assessmentDate")}><input id="response.date" value={f["response.date"] ?? ""} onChange={(e) => set("response.date", e.target.value)} /></Field>
          <Field id="response.baseline" label="Baseline measure" error={E("response.baselineMeasure")}><input id="response.baseline" inputMode="decimal" value={f["response.baseline"] ?? ""} onChange={(e) => set("response.baseline", e.target.value)} /></Field>
          <Field id="response.followup" label="Follow-up measure" error={E("response.followupMeasure")}><input id="response.followup" inputMode="decimal" value={f["response.followup"] ?? ""} onChange={(e) => set("response.followup", e.target.value)} /></Field>
          <Field id="response.scale" label="Scale name" hint="Required with measurements" error={E("response.scaleName")}><input id="response.scale" value={f["response.scale"] ?? ""} onChange={(e) => set("response.scale", e.target.value)} /></Field>
          <Field id="response.assessor" label="Assessor"><Sel id="response.assessor" f={f} set={set} options={["patient-reported", "clinician", "researcher"]} /></Field>
        </>)}
        <Field id="response.adverse" label="Adverse effects" hint="'Not assessed' is kept distinct from 'assessed, none'.">
          <select id="response.adverse" value={f["response.adverse"]} onChange={(e) => set("response.adverse", e.target.value)}><option value="unassessed">Not assessed</option><option value="none">Assessed, none observed</option><option value="present">Assessed, present</option></select>
        </Field>
        {f["response.adverse"] === "present" && (
          <div>
            {ae.map((a, i) => (
              <div className="row" key={i}>
                <Field id={`ae-term-${i}`} label={`Adverse effect ${i + 1}`}><input id={`ae-term-${i}`} value={a.term} onChange={(e) => setAe(ae.map((x, j) => (j === i ? { ...x, term: e.target.value } : x)))} /></Field>
                <Field id={`ae-sev-${i}`} label="Severity"><select id={`ae-sev-${i}`} value={a.severity} onChange={(e) => setAe(ae.map((x, j) => (j === i ? { ...x, severity: e.target.value } : x)))}><option value="">Not stated</option><option>mild</option><option>moderate</option><option>severe</option></select></Field>
              </div>
            ))}
            <button type="button" className="btn" onClick={() => setAe([...ae, { term: "", severity: "" }])}>Add another</button>
          </div>
        )}
      </fieldset>

      <fieldset id="sec-e"><legend>E. Genetic test (optional)</legend>
        <p className="muted">Result files are uploaded later by staff, after the record is approved.</p>
        {row(<>
          <Field id="genetics.testType" label="Test type" error={E("genetics.testType")}><Sel id="genetics.testType" f={f} set={set} options={["SEQUENCING", "GENOTYPING", "REPORT", "VCF"]} empty="No genetic test" /></Field>
          <Field id="genetics.referenceGenome" label="Reference genome"><Sel id="genetics.referenceGenome" f={f} set={set} options={["GRCh38", "GRCh37"]} /></Field>
          <Field id="genetics.platform" label="Platform"><input id="genetics.platform" value={f["genetics.platform"] ?? ""} onChange={(e) => set("genetics.platform", e.target.value)} /></Field>
          <Field id="genetics.sampleType" label="Sample type"><input id="genetics.sampleType" value={f["genetics.sampleType"] ?? ""} onChange={(e) => set("genetics.sampleType", e.target.value)} /></Field>
          <Field id="genetics.laboratoryOrDataset" label="Laboratory or dataset"><input id="genetics.laboratoryOrDataset" value={f["genetics.laboratoryOrDataset"] ?? ""} onChange={(e) => set("genetics.laboratoryOrDataset", e.target.value)} /></Field>
        </>)}
      </fieldset>

      <fieldset id="sec-f"><legend>F. Consent</legend>
        <Field id="consent.version" label="Consent version" error={E("consent.version")}><Sel id="consent.version" f={f} set={set} options={v.consentVersions} empty="Choose…" /></Field>
        <label><input type="checkbox" checked={f["consent.confirmed"] === "yes"} onChange={(e) => set("consent.confirmed", e.target.checked ? "yes" : "")} /> The participant gave consent under this version for this research use.</label>
        {E("consent.confirmed") && <p className="field-error" role="alert">{E("consent.confirmed")}</p>}
        <br /><label><input type="checkbox" checked={f["consent.authorized"] === "yes"} onChange={(e) => set("consent.authorized", e.target.checked ? "yes" : "")} /> I am authorised to submit this record.</label>
        {E("consent.collectorAuthorized") && <p className="field-error" role="alert">{E("consent.collectorAuthorized")}</p>}
      </fieldset>

      <Captcha onToken={setToken} />
      <ErrorBox error={err} />
      <button className="btn primary" disabled={busy || !token}>{busy ? "Sending…" : "Submit for review"}</button>
    </form>
    </>
  );
}
