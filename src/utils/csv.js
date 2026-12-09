const COLUMNS = [
  ['sample_id', (r) => r.id],
  ['medication', (r) => r.medication],
  ['formulation', (r) => r.formulation],
  ['dose', (r) => r.dose],
  ['indication', (r) => r.indication],
  ['age_group', (r) => r.ageGroup],
  ['baseline_score_0_10', (r) => r.baselineScore],
  ['score_after_relief_0_10', (r) => r.afterScore],
  ['symptom_improvement_points', (r) => r.improvement],
  ['symptom_improvement_pct', (r) => r.improvementPct.toFixed(1)],
  ['onset_minutes', (r) => r.onsetMin],
  ['relief_fading_start_hours', (r) => r.fadeStartHr],
  ['total_benefit_duration_hours', (r) => r.durationHr],
  ['side_effects', (r) => (r.sideEffects.length ? r.sideEffects.join('; ') : 'None')],
  ['reported_on', (r) => r.reportedOn],
  ['data_source', (r) => r.dataSource],
];

function cell(v) {
  let s = v == null ? '' : String(v);
  // Neutralise spreadsheet formula injection from free-text fields.
  if (/^[=+\-@\t\r]/.test(s) && Number.isNaN(Number(s))) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function recordsToCSV(records) {
  const head = COLUMNS.map(([h]) => h).join(',');
  const rows = records.map((r) => COLUMNS.map(([, f]) => cell(f(r))).join(','));
  return [head, ...rows].join('\r\n');
}

export function rowsToCSV(headers, rows) {
  return [headers.map(cell).join(','), ...rows.map((r) => r.map(cell).join(','))].join('\r\n');
}

export async function downloadText(filename, text, mime = 'text/csv;charset=utf-8') {
  // Hosted/sandboxed frames: use the platform's download capability when present.
  try {
    const dl = window.claude && (await window.claude.use('downloads'));
    if (dl) {
      await dl.save({ filename, data: '\uFEFF' + text });
      return;
    }
  } catch (e) {
    if (e && e.code === 'declined') return;
  }
  const blob = new Blob(['\uFEFF' + text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const stamp = () => new Date().toISOString().slice(0, 10);
