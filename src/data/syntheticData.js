/**
 * SYNTHETIC DEMONSTRATION DATA.
 * All records are fictional, generated from a seeded random number generator
 * so the demo is reproducible. They do NOT represent real patients and are not
 * clinical evidence of any medication's behaviour.
 */

function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PROFILES = [
  {
    medication: 'Ibuprofen', n: 9,
    forms: ['Film-coated tablet', 'Tablet', 'Capsule'],
    doses: ['200 mg', '400 mg'],
    indications: ['Tension-type headache', 'Musculoskeletal pain', 'Dysmenorrhea'],
    base: 6.2, imp: [0.62, 0.18], onset: [35, 12], dur: [5.2, 1.3],
    se: [['Stomach upset', 0.25], ['Heartburn', 0.15], ['Nausea', 0.1]],
  },
  {
    medication: 'Paracetamol', n: 8,
    forms: ['Tablet', 'Film-coated tablet', 'Oral solution / suspension'],
    doses: ['500 mg', '650 mg'],
    indications: ['Tension-type headache', 'Fever', 'Musculoskeletal pain'],
    base: 5.6, imp: [0.55, 0.2], onset: [40, 14], dur: [4.4, 1.1],
    se: [['Nausea', 0.1], ['Drowsiness', 0.08]],
  },
  {
    medication: 'Naproxen', n: 8,
    forms: ['Tablet', 'Delayed-release capsule'],
    doses: ['250 mg', '500 mg'],
    indications: ['Musculoskeletal pain', 'Dysmenorrhea', 'Osteoarthritis pain'],
    base: 6.8, imp: [0.6, 0.17], onset: [55, 18], dur: [8.5, 2.4],
    se: [['Stomach upset', 0.3], ['Dizziness', 0.15], ['Heartburn', 0.2]],
  },
  {
    medication: 'Sumatriptan', n: 8,
    forms: ['Tablet', 'Orally disintegrating tablet'],
    doses: ['50 mg', '100 mg'],
    indications: ['Migraine'],
    base: 7.8, imp: [0.58, 0.3], onset: [45, 20], dur: [6.0, 3.2],
    se: [['Tingling sensation', 0.3], ['Fatigue', 0.2], ['Dizziness', 0.15], ['Nausea', 0.1]],
  },
  {
    medication: 'Cetirizine', n: 8,
    forms: ['Tablet', 'Film-coated tablet'],
    doses: ['10 mg'],
    indications: ['Allergic rhinitis'],
    base: 5.4, imp: [0.64, 0.16], onset: [60, 22], dur: [18, 4.5],
    se: [['Drowsiness', 0.3], ['Dry mouth', 0.2], ['Fatigue', 0.12]],
  },
  {
    medication: 'Omeprazole', n: 7,
    forms: ['Delayed-release capsule', 'Tablet'],
    doses: ['20 mg', '40 mg'],
    indications: ['Heartburn / reflux symptoms'],
    base: 6.0, imp: [0.66, 0.2], onset: [95, 35], dur: [20, 4],
    se: [['Headache', 0.2], ['Nausea', 0.1], ['Stomach upset', 0.1]],
  },
];

const AGE = ['18-29', '30-44', '45-59', '60+'];
const AGE_W = [0.25, 0.3, 0.28, 0.17];

let cache = null;

export function generateSyntheticRecords() {
  if (cache) return cache;
  const rnd = mulberry32(20250917);
  const randn = () => {
    let u = 0;
    while (u === 0) u = rnd();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rnd());
  };
  const norm = (m, s) => m + s * randn();
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  const pickWeighted = (arr, w) => {
    let r = rnd();
    for (let i = 0; i < arr.length; i++) {
      r -= w[i];
      if (r <= 0) return arr[i];
    }
    return arr[arr.length - 1];
  };

  const out = [];
  for (const p of PROFILES) {
    for (let i = 0; i < p.n; i++) {
      const baselineScore = clamp(Math.round(norm(p.base, 1.3)), 3, 10);
      const frac = clamp(norm(p.imp[0], p.imp[1]), 0.05, 1);
      const afterScore = clamp(Math.round(baselineScore * (1 - frac)), 0, baselineScore);
      const onsetMin = clamp(Math.round(norm(p.onset[0], p.onset[1]) / 5) * 5, 10, 240);
      const onsetHr = onsetMin / 60;
      const durationHr = clamp(Math.round(norm(p.dur[0], p.dur[1]) * 4) / 4, Math.ceil((onsetHr + 1) * 4) / 4, 24);
      const fadeRaw = Math.round(durationHr * (0.55 + 0.3 * rnd()) * 4) / 4;
      const fadeStartHr = clamp(fadeRaw, Math.ceil((onsetHr + 0.25) * 4) / 4, durationHr - 0.25);
      const sideEffects = p.se.filter(([, prob]) => rnd() < prob).map(([n]) => n);
      out.push({
        medication: p.medication,
        formulation: pick(p.forms),
        dose: pick(p.doses),
        indication: pick(p.indications),
        ageGroup: pickWeighted(AGE, AGE_W),
        baselineScore, afterScore, onsetMin, fadeStartHr, durationHr, sideEffects,
        reportedOn: new Date(Date.UTC(2025, 1, 3 + Math.floor(rnd() * 150))).toISOString().slice(0, 10),
        dataSource: 'synthetic',
      });
    }
  }
  // deterministic shuffle so medications are interleaved
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  cache = out.map((r, i) => ({ id: `SYN-${String(i + 1).padStart(4, '0')}`, ...r }));
  return cache;
}
