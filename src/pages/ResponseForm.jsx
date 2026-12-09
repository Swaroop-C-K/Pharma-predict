import { useMemo, useState } from 'react';
import { Card, Button } from '../components/ui.jsx';
import Icon from '../components/Icons.jsx';
import { useData } from '../context/DataContext.jsx';
import { AGE_GROUPS_FORM, FORMULATIONS, SIDE_EFFECT_OPTIONS, severityBand } from '../data/schema.js';
import { fmt } from '../utils/stats.js';
import { navigate } from '../utils/nav.js';

const newId = (existing) => {
  let id;
  do { id = `ANON-${Math.random().toString(36).slice(2, 8).toUpperCase()}`; } while (existing.has(id));
  return id;
};

const blank = (id) => ({
  id, medication: '', formulation: 'Tablet', dose: '', indication: '', ageGroup: 'Not provided',
  baselineScore: 6, afterScore: 3, onsetMin: '', fadeStartHr: '', durationHr: '',
  sideEffects: [], noSideEffects: false, otherEffect: '',
});

function Field({ label, hint, error, children, htmlFor }) {
  return (
    <div className={`fgroup ${error ? 'has-error' : ''}`}>
      <label className="field-label" htmlFor={htmlFor}>{label}</label>
      {children}
      {hint && !error && <span className="hint">{hint}</span>}
      {error && <span className="err" role="alert">{error}</span>}
    </div>
  );
}

export default function ResponseForm() {
  const { records, medications, indications, addRecord, notify } = useData();
  const ids = useMemo(() => new Set(records.map((r) => r.id)), [records]);
  const [f, setF] = useState(() => blank(newId(ids)));
  const [errors, setErrors] = useState({});
  const [saved, setSaved] = useState(null);
  const [busy, setBusy] = useState(false);

  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }));
  const toggleEffect = (e) => setF((p) => ({
    ...p, noSideEffects: false,
    sideEffects: p.sideEffects.includes(e) ? p.sideEffects.filter((x) => x !== e) : [...p.sideEffects, e],
  }));

  const onset = Number(f.onsetMin), fade = Number(f.fadeStartHr), dur = Number(f.durationHr);
  const improvement = f.baselineScore - f.afterScore;

  const validate = () => {
    const e = {};
    if (!/^[A-Za-z0-9-]{4,24}$/.test(f.id)) e.id = 'Use 4-24 letters, digits or hyphens. Do not use names, initials, or any identifier.';
    else if (ids.has(f.id)) e.id = 'This sample ID already exists.';
    if (!f.medication.trim()) e.medication = 'Enter the medication name.';
    if (!f.dose.trim()) e.dose = 'Enter the dose as prescribed, e.g. 400 mg.';
    if (!f.indication.trim()) e.indication = 'Enter the symptom or indication.';
    if (!(onset > 0 && onset <= 1440)) e.onsetMin = 'Enter minutes until relief (1-1440).';
    if (!(fade > 0 && fade <= 72)) e.fadeStartHr = 'Enter hours until relief starts fading.';
    else if (Number.isFinite(onset) && fade * 60 < onset) e.fadeStartHr = 'Fading cannot start before relief begins.';
    if (!(dur > 0 && dur <= 72)) e.durationHr = 'Enter total hours of perceived benefit.';
    else if (dur < fade) e.durationHr = 'Total duration cannot be shorter than the time fading starts.';
    if (!f.noSideEffects && !f.sideEffects.length && !f.otherEffect.trim()) e.sideEffects = 'Select side effects, or confirm that none occurred.';
    return e;
  };

  const submit = async (ev) => {
    ev.preventDefault();
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) {
      notify('Please fix the highlighted fields', 'warn');
      document.querySelector('.has-error input, .has-error select')?.focus();
      return;
    }
    const other = f.otherEffect.split(',').map((s) => s.trim()).filter(Boolean);
    const rec = {
      id: f.id.trim(), medication: f.medication.trim(), formulation: f.formulation, dose: f.dose.trim(),
      indication: f.indication.trim(), ageGroup: f.ageGroup,
      baselineScore: Number(f.baselineScore), afterScore: Number(f.afterScore),
      onsetMin: onset, fadeStartHr: fade, durationHr: dur,
      sideEffects: f.noSideEffects ? [] : [...f.sideEffects, ...other],
      reportedOn: new Date().toISOString().slice(0, 10), dataSource: 'submitted-demo',
    };
    setBusy(true);
    try {
      await addRecord(rec);
      setSaved(rec);
      notify('Response saved');
    } catch (err) {
      notify(err.message || 'Could not save response', 'warn');
    } finally {
      setBusy(false);
    }
  };

  const again = () => { setSaved(null); setErrors({}); setF(blank(newId(new Set([...ids, saved?.id])))); window.scrollTo(0, 0); };

  if (saved) {
    return (
      <div className="stack narrow">
        <Card>
          <div className="success">
            <div className="success-icon"><Icon name="check" size={28} /></div>
            <h2>Response recorded</h2>
            <p className="muted">Sample <b className="mono">{saved.id}</b> ({saved.medication}, {saved.dose}) was added to the {saved.dataSource === 'submitted-demo' ? 'demo dataset in this browser' : 'dataset'}. It now appears in Analytics, the Dashboard and Drug Comparison.</p>
            <div className="success-actions">
              <Button variant="primary" onClick={() => navigate('/analytics')}>View in Analytics</Button>
              <Button onClick={() => navigate('/dashboard')}>Go to Dashboard</Button>
              <Button onClick={again}>Submit another response</Button>
            </div>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <form className="form-layout" onSubmit={submit} noValidate>
      <div className="stack">
        <div className="note"><b>Privacy:</b> do not enter names, initials, dates of birth, contact details or any identifying information. Use the anonymous sample ID only. Demo submissions are stored only in this browser.</div>

        <Card title="1. Sample and medication">
          <div className="fgrid">
            <Field label="Anonymous sample ID" error={errors.id} htmlFor="id" hint="Auto-generated; no personal identifiers.">
              <div className="input-row">
                <input id="id" value={f.id} onChange={set('id')} autoComplete="off" />
                <Button type="button" icon="dice" onClick={() => setF((p) => ({ ...p, id: newId(ids) }))}>New ID</Button>
              </div>
            </Field>
            <Field label="Age group (optional)" htmlFor="age">
              <select id="age" value={f.ageGroup} onChange={set('ageGroup')}>{AGE_GROUPS_FORM.map((a) => <option key={a}>{a}</option>)}</select>
            </Field>
            <Field label="Medication" error={errors.medication} htmlFor="med">
              <input id="med" list="med-list" value={f.medication} onChange={set('medication')} placeholder="e.g. Ibuprofen" autoComplete="off" />
              <datalist id="med-list">{medications.map((m) => <option key={m} value={m} />)}</datalist>
            </Field>
            <Field label="Formulation" htmlFor="form">
              <select id="form" value={f.formulation} onChange={set('formulation')}>{FORMULATIONS.map((x) => <option key={x}>{x}</option>)}</select>
            </Field>
            <Field label="Dose as prescribed" error={errors.dose} htmlFor="dose" hint="Record what was prescribed or labelled, not a recommendation.">
              <input id="dose" value={f.dose} onChange={set('dose')} placeholder="e.g. 400 mg" autoComplete="off" />
            </Field>
            <Field label="Symptom or indication" error={errors.indication} htmlFor="ind">
              <input id="ind" list="ind-list" value={f.indication} onChange={set('indication')} placeholder="e.g. Tension-type headache" autoComplete="off" />
              <datalist id="ind-list">{indications.map((m) => <option key={m} value={m} />)}</datalist>
            </Field>
          </div>
        </Card>

        <Card title="2. Symptom scores (0 = none, 10 = worst imaginable)">
          <div className="fgrid">
            <Field label={`Baseline symptom score: ${f.baselineScore}`} htmlFor="base" hint={`Severity band: ${severityBand(Number(f.baselineScore))}`}>
              <input id="base" type="range" min="0" max="10" step="1" value={f.baselineScore} onChange={set('baselineScore')} />
              <div className="range-scale"><span>0</span><span>5</span><span>10</span></div>
            </Field>
            <Field label={`Symptom score after relief: ${f.afterScore}`} htmlFor="after">
              <input id="after" type="range" min="0" max="10" step="1" value={f.afterScore} onChange={set('afterScore')} />
              <div className="range-scale"><span>0</span><span>5</span><span>10</span></div>
            </Field>
          </div>
        </Card>

        <Card title="3. Timing of perceived benefit">
          <div className="fgrid fgrid-3">
            <Field label="Time until perceived relief (min)" error={errors.onsetMin} htmlFor="onset" hint="Minutes after the dose.">
              <input id="onset" type="number" min="1" max="1440" step="1" inputMode="numeric" value={f.onsetMin} onChange={set('onsetMin')} placeholder="e.g. 40" />
            </Field>
            <Field label="Time when relief starts fading (h)" error={errors.fadeStartHr} htmlFor="fade" hint="Hours after the dose.">
              <input id="fade" type="number" min="0.1" max="72" step="0.25" inputMode="decimal" value={f.fadeStartHr} onChange={set('fadeStartHr')} placeholder="e.g. 4" />
            </Field>
            <Field label="Total perceived benefit duration (h)" error={errors.durationHr} htmlFor="dur" hint="Hours of noticeable benefit.">
              <input id="dur" type="number" min="0.1" max="72" step="0.25" inputMode="decimal" value={f.durationHr} onChange={set('durationHr')} placeholder="e.g. 5.5" />
            </Field>
          </div>
        </Card>

        <Card title="4. Side effects">
          <div className={`fgroup ${errors.sideEffects ? 'has-error' : ''}`}>
            <div className="chips-pick" role="group" aria-label="Side effects">
              <button type="button" className={`pick ${f.noSideEffects ? 'on' : ''}`} aria-pressed={f.noSideEffects}
                onClick={() => setF((p) => ({ ...p, noSideEffects: !p.noSideEffects, sideEffects: [], otherEffect: '' }))}>None experienced</button>
              {SIDE_EFFECT_OPTIONS.map((e) => (
                <button type="button" key={e} className={`pick ${f.sideEffects.includes(e) ? 'on' : ''}`} aria-pressed={f.sideEffects.includes(e)} onClick={() => toggleEffect(e)}>{e}</button>
              ))}
            </div>
            <Field label="Other side effects (comma separated, optional)" htmlFor="oth">
              <input id="oth" value={f.otherEffect} disabled={f.noSideEffects} onChange={set('otherEffect')} placeholder="e.g. Rash, Constipation" />
            </Field>
            {errors.sideEffects && <span className="err" role="alert">{errors.sideEffects}</span>}
          </div>
        </Card>

        <div className="form-actions">
          <Button type="button" variant="ghost" icon="reset" onClick={() => { setF(blank(newId(ids))); setErrors({}); }}>Clear form</Button>
          <Button type="submit" variant="primary" disabled={busy}>{busy ? 'Saving...' : 'Submit anonymous response'}</Button>
        </div>
      </div>

      <aside className="form-side">
        <Card title="Live summary" subtitle="Derived from your entries">
          <dl className="summary">
            <div><dt>Symptom change</dt><dd>{improvement} pts ({f.baselineScore > 0 ? fmt((improvement / f.baselineScore) * 100, 0) : '0'}%)</dd></div>
            <div><dt>Onset</dt><dd>{f.onsetMin ? `${f.onsetMin} min` : '-'}</dd></div>
            <div><dt>Fading starts</dt><dd>{f.fadeStartHr ? `${f.fadeStartHr} h` : '-'}</dd></div>
            <div><dt>Total benefit</dt><dd>{f.durationHr ? `${f.durationHr} h` : '-'}</dd></div>
          </dl>
          <p className="muted small mt">This summary only restates what you entered. It is not advice and does not predict future response.</p>
        </Card>
        <Card title="Data handling">
          <p className="small muted">Responses are added to the demo dataset stored in this browser (localStorage). Connect a real dataset service via the data adapter to store submissions centrally with proper consent and governance.</p>
        </Card>
      </aside>
    </form>
  );
}
