/**
 * PharmaPredict record schema and field vocabularies.
 *
 * Every record in the app (synthetic, submitted via the form, or loaded from a
 * future real dataset) is normalised to this shape:
 *
 * {
 *   id:            string   anonymous sample ID (no personal identifiers)
 *   medication:    string
 *   formulation:   string
 *   dose:          string   dose as prescribed, e.g. "400 mg"
 *   indication:    string   symptom / indication
 *   ageGroup:      string   one of AGE_GROUPS (or "Not provided")
 *   baselineScore: number   0-10 symptom score before dosing
 *   afterScore:    number   0-10 symptom score after perceived relief
 *   onsetMin:      number   minutes until perceived relief
 *   fadeStartHr:   number   hours after dosing when relief starts fading
 *   durationHr:    number   total perceived duration of benefit (hours)
 *   sideEffects:   string[] empty array = none reported
 *   reportedOn:    string   ISO date (YYYY-MM-DD)
 *   dataSource:    string   "synthetic" | "submitted-demo" | your own label
 * }
 */

export const AGE_GROUPS = ['18-29', '30-44', '45-59', '60+'];
export const AGE_GROUPS_FORM = [...AGE_GROUPS, 'Not provided'];

export const FORMULATIONS = [
  'Tablet',
  'Film-coated tablet',
  'Capsule',
  'Delayed-release capsule',
  'Extended-release tablet',
  'Orally disintegrating tablet',
  'Oral solution / suspension',
  'Other',
];

export const SIDE_EFFECT_OPTIONS = [
  'Nausea',
  'Drowsiness',
  'Headache',
  'Dizziness',
  'Dry mouth',
  'Stomach upset',
  'Heartburn',
  'Fatigue',
  'Tingling sensation',
];

export const SEVERITY_BANDS = ['Mild', 'Moderate', 'Severe'];

export function severityBand(score) {
  if (score <= 3) return 'Mild';
  if (score <= 6) return 'Moderate';
  return 'Severe';
}

export const SEVERITY_LABELS = {
  Mild: 'Mild (0-3)',
  Moderate: 'Moderate (4-6)',
  Severe: 'Severe (7-10)',
};

/** Adds derived fields used throughout the UI. */
export function derive(r) {
  const improvement = r.baselineScore - r.afterScore;
  return {
    ...r,
    improvement,
    improvementPct: r.baselineScore > 0 ? (improvement / r.baselineScore) * 100 : 0,
    severity: severityBand(r.baselineScore),
    sideEffects: Array.isArray(r.sideEffects) ? r.sideEffects : [],
  };
}

/**
 * Convert a row from a real dataset into the PharmaPredict shape.
 * `mapping` maps our field names to your column names, e.g.
 *   { id: 'participant_code', medication: 'drug_name', ... }
 * Used by the API adapter; extend as your dataset requires.
 */
export function normalizeRecord(raw, mapping = {}) {
  const get = (k) => raw[mapping[k] ?? k];
  const se = get('sideEffects');
  return {
    id: String(get('id')),
    medication: String(get('medication')),
    formulation: String(get('formulation') ?? 'Other'),
    dose: String(get('dose') ?? ''),
    indication: String(get('indication') ?? ''),
    ageGroup: String(get('ageGroup') ?? 'Not provided'),
    baselineScore: Number(get('baselineScore')),
    afterScore: Number(get('afterScore')),
    onsetMin: Number(get('onsetMin')),
    fadeStartHr: Number(get('fadeStartHr')),
    durationHr: Number(get('durationHr')),
    sideEffects: Array.isArray(se) ? se : typeof se === 'string' && se && se !== 'None' ? se.split(/[;|]/).map((s) => s.trim()).filter(Boolean) : [],
    reportedOn: String(get('reportedOn') ?? ''),
    dataSource: String(get('dataSource') ?? 'external'),
  };
}
