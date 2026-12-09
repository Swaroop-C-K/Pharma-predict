export const DEFAULT_FILTERS = {
  search: '',
  medication: 'All',
  ageGroup: 'All',
  severity: 'All',
  sideEffect: 'All',
};

export function applyFilters(records, f) {
  const q = (f.search || '').trim().toLowerCase();
  return records.filter((r) => {
    if (f.medication !== 'All' && r.medication !== f.medication) return false;
    if (f.ageGroup !== 'All' && r.ageGroup !== f.ageGroup) return false;
    if (f.severity !== 'All' && r.severity !== f.severity) return false;
    if (f.sideEffect === 'None reported' && r.sideEffects.length) return false;
    if (f.sideEffect === 'Any reported' && !r.sideEffects.length) return false;
    if (!['All', 'None reported', 'Any reported'].includes(f.sideEffect) && !r.sideEffects.includes(f.sideEffect)) return false;
    if (q && !`${r.id} ${r.medication} ${r.indication} ${r.formulation}`.toLowerCase().includes(q)) return false;
    return true;
  });
}

export function describeFilters(f) {
  const parts = [];
  if (f.medication !== 'All') parts.push(`medication: ${f.medication}`);
  if (f.ageGroup !== 'All') parts.push(`age group: ${f.ageGroup}`);
  if (f.severity !== 'All') parts.push(`baseline severity: ${f.severity}`);
  if (f.sideEffect !== 'All') parts.push(`side effects: ${f.sideEffect}`);
  if (f.search) parts.push(`search: "${f.search}"`);
  return parts.length ? parts.join(', ') : 'no filters (all records)';
}
