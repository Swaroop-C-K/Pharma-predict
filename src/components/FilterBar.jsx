import { AGE_GROUPS, SEVERITY_BANDS, SEVERITY_LABELS, SIDE_EFFECT_OPTIONS } from '../data/schema.js';
import { DEFAULT_FILTERS } from '../utils/filters.js';
import { Select, Button } from './ui.jsx';
import Icon from './Icons.jsx';

export default function FilterBar({ filters, setFilters, medications, show = ['search', 'medication', 'ageGroup', 'severity', 'sideEffect'] }) {
  const set = (k) => (v) => setFilters({ ...filters, [k]: v });
  const dirty = JSON.stringify(filters) !== JSON.stringify(DEFAULT_FILTERS);
  return (
    <div className="filterbar">
      {show.includes('search') && (
        <label className="field search-field">
          <span className="field-label">Search</span>
          <span className="input-icon">
            <Icon name="search" size={16} />
            <input
              type="search" placeholder="Sample ID, medication, indication"
              value={filters.search} onChange={(e) => set('search')(e.target.value)}
            />
          </span>
        </label>
      )}
      {show.includes('medication') && (
        <Select id="f-med" label="Medication" value={filters.medication} onChange={set('medication')} options={['All', ...medications]} />
      )}
      {show.includes('ageGroup') && (
        <Select id="f-age" label="Age group" value={filters.ageGroup} onChange={set('ageGroup')} options={['All', ...AGE_GROUPS]} />
      )}
      {show.includes('severity') && (
        <Select
          id="f-sev" label="Baseline symptom severity" value={filters.severity} onChange={set('severity')}
          options={[{ value: 'All', label: 'All' }, ...SEVERITY_BANDS.map((b) => ({ value: b, label: SEVERITY_LABELS[b] }))]}
        />
      )}
      {show.includes('sideEffect') && (
        <Select id="f-se" label="Side effects" value={filters.sideEffect} onChange={set('sideEffect')} options={['All', 'Any reported', 'None reported', ...SIDE_EFFECT_OPTIONS]} />
      )}
      <Button variant="ghost" icon="reset" onClick={() => setFilters({ ...DEFAULT_FILTERS })} disabled={!dirty}>Clear</Button>
    </div>
  );
}
