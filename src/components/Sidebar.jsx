import Icon from './Icons.jsx';
import { navigate } from '../utils/nav.js';
import logo from '../assets/logo.svg';

export default function Sidebar({ routes, current, open, onNavigate, onClose, onAbout, count, source }) {
  return (
    <>
      <aside className={`sidebar ${open ? 'open' : ''}`} aria-label="Primary">
        <a className="brand" href="#/dashboard" onClick={(e) => { e.preventDefault(); navigate('/dashboard'); onClose(); }}>
          <img src={logo} alt="" width="38" height="38" />
          <div>
            <div className="brand-name">PharmaPredict</div>
            <div className="brand-tag">Medication response research</div>
          </div>
        </a>
        <nav className="nav">
          {routes.map((r) => (
            <a
              key={r.path} href={`#${r.path}`}
              className={`nav-item ${current === r.path ? 'active' : ''}`}
              aria-current={current === r.path ? 'page' : undefined}
              onClick={(e) => { e.preventDefault(); onNavigate(r.path); }}
            >
              <Icon name={r.icon} />
              <span>{r.label}</span>
            </a>
          ))}
        </nav>
        <div className="side-foot">
          <div className="side-card">
            <div className="side-card-title">Dataset</div>
            <div className="side-card-main">{count} responses</div>
            <div className="side-card-sub">{source.isSynthetic ? 'Synthetic demonstration data' : 'External dataset'}</div>
            <button className="side-link" onClick={onAbout}><Icon name="info" size={15} /> About this data</button>
          </div>
        </div>
      </aside>
      {open && <div className="scrim" onClick={onClose} />}
    </>
  );
}
