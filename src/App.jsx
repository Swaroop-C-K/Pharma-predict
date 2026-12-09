import { useCallback, useEffect, useState } from 'react';
import Sidebar from './components/Sidebar.jsx';
import Icon from './components/Icons.jsx';
import { Button, Modal, Toast } from './components/ui.jsx';
import { useData } from './context/DataContext.jsx';
import { navigate, getRoute, subscribe } from './utils/nav.js';
import { recordsToCSV, downloadText, stamp } from './utils/csv.js';
import Dashboard from './pages/Dashboard.jsx';
import Analytics from './pages/Analytics.jsx';
import Compare from './pages/Compare.jsx';
import Insights from './pages/Insights.jsx';
import ResponseForm from './pages/ResponseForm.jsx';

export const ROUTES = [
  { path: '/dashboard', label: 'Dashboard', icon: 'dashboard', title: 'Research Dashboard', sub: 'Overview of patient-reported medication response in the loaded dataset', Page: Dashboard },
  { path: '/analytics', label: 'Patient Response Analytics', icon: 'table', title: 'Patient Response Analytics', sub: 'Filter, inspect and export individual anonymous response records', Page: Analytics },
  { path: '/compare', label: 'Drug Comparison', icon: 'compare', title: 'Drug Comparison', sub: 'Side-by-side descriptive comparison of reported response metrics', Page: Compare },
  { path: '/insights', label: 'AI Research Insights', icon: 'sparkle', title: 'AI Research Insights', sub: 'Exploratory, descriptive observations on the displayed dataset', Page: Insights },
  { path: '/form', label: 'Patient Response Form', icon: 'form', title: 'Patient Response Form', sub: 'Submit an anonymous sample response (demo storage)', Page: ResponseForm },
];

export default function App() {
  const [route, setRoute] = useState(getRoute);
  const [menu, setMenu] = useState(false);
  const [about, setAbout] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const { records, loading, error, toast, notify, resetData, source, submittedCount } = useData();

  useEffect(() => subscribe(() => { setRoute(getRoute()); window.scrollTo(0, 0); }), []);

  const current = ROUTES.find((r) => r.path === route.path) || ROUTES[0];
  const Page = current.Page;
  const clearToast = useCallback(() => notify(null), [notify]);

  const downloadAll = () => {
    downloadText(`pharmapredict_${source.isSynthetic ? 'synthetic' : 'dataset'}_${stamp()}.csv`, recordsToCSV(records));
    notify(`Downloaded ${records.length} records as CSV`);
  };

  const doReset = async () => {
    await resetData();
    setConfirmReset(false);
    notify('Demo data reset to the original synthetic set');
  };

  return (
    <div className="app">
      <Sidebar
        routes={ROUTES} current={current.path} open={menu}
        onNavigate={(p) => { navigate(p); setMenu(false); }}
        onClose={() => setMenu(false)} onAbout={() => { setAbout(true); setMenu(false); }}
        count={records.length} source={source}
      />
      <div className="main">
        {source.isSynthetic && (
          <div className="disclaimer" role="note">
            <Icon name="warn" size={16} />
            <span>
              <b>Synthetic demonstration data.</b> All records are fictional and generated for interface demonstration. They are not clinical evidence and must not be used for treatment decisions. This tool gives no treatment recommendations and makes no individual outcome predictions.
            </span>
          </div>
        )}
        <header className="topbar">
          <button className="icon-btn menu-btn" onClick={() => setMenu(true)} aria-label="Open navigation"><Icon name="menu" size={22} /></button>
          <div className="topbar-title">
            <h1>{current.title}</h1>
            <p className="muted">{current.sub}</p>
          </div>
          <div className="topbar-actions">
            <Button icon="download" onClick={downloadAll} disabled={!records.length}>Download dataset</Button>
            {source.isSynthetic && (
              <Button icon="reset" variant="ghost" onClick={() => setConfirmReset(true)}>Reset demo data</Button>
            )}
          </div>
        </header>
        <main className="content" id="content">
          {loading && <div className="empty">Loading dataset...</div>}
          {error && <div className="empty error">Could not load the dataset: {error}</div>}
          {!loading && !error && <Page key={`${route.path}?${route.params}`} params={route.params} />}
        </main>
        <footer className="footer">
          PharmaPredict research prototype. Descriptive analytics of patient-reported response only. Not a medical device; not for clinical use.
        </footer>
      </div>

      <Toast toast={toast?.message ? toast : null} onDone={clearToast} />

      {about && (
        <Modal title="About this data and the platform" onClose={() => setAbout(false)} wide footer={<Button variant="primary" onClick={() => setAbout(false)}>Close</Button>}>
          <p><b>Purpose.</b> PharmaPredict explores variability in patient-reported medication response and perceived duration of benefit, with a long-term aim of supporting pharmaceutical research.</p>
          <p><b>Current data.</b> {source.isSynthetic
            ? `${records.length - submittedCount} fictional records generated by a seeded random process, plus ${submittedCount} record(s) entered through the demo form in this browser. Nothing here represents real patients or real clinical findings.`
            : `Loaded from ${source.label}.`}</p>
          <p><b>What it does not do.</b> It does not recommend treatments, estimate dosing, or predict how any individual will respond. Insights are descriptive and exploratory.</p>
          <h4>Metric definitions</h4>
          <ul className="plain">
            <li><b>Onset</b>: minutes from dose until perceived relief begins.</li>
            <li><b>Perceived benefit duration</b>: total hours the respondent reports feeling benefit.</li>
            <li><b>Symptom improvement</b>: baseline score minus score after relief (0-10 scale); % reduction is relative to baseline.</li>
            <li><b>Response variability</b>: coefficient of variation (SD / mean) of a reported value. It describes spread, not quality.</li>
          </ul>
          <h4>Connecting a real dataset</h4>
          <p>All reads and writes go through <code>src/data/dataAdapter.js</code>. Set <code>VITE_DATA_SOURCE=api</code> and <code>VITE_API_URL</code>, then map your column names in the adapter. See the README for details, including privacy and governance notes.</p>
        </Modal>
      )}

      {confirmReset && (
        <Modal
          title="Reset demo data?" onClose={() => setConfirmReset(false)}
          footer={<><Button onClick={() => setConfirmReset(false)}>Cancel</Button><Button variant="danger" onClick={doReset}>Reset</Button></>}
        >
          <p>This removes {submittedCount} response(s) you submitted in this browser and restores the original synthetic dataset.</p>
        </Modal>
      )}
    </div>
  );
}
