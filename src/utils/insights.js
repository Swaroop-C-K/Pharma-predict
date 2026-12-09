import { mean, median, pearson, fmt, groupBy, summarize } from './stats.js';

/**
 * Rule-based, DESCRIPTIVE insight generator. It reads the records it is given
 * and reports spread, associations and possible confounders. It never
 * recommends treatment and never predicts an individual outcome.
 */
export function generateInsights(records, filterText = 'no filters (all records)') {
  const n = records.length;
  const sections = [];
  const meta = { n, filterText, generatedAt: new Date().toISOString() };

  if (n < 6) {
    sections.push({
      title: 'Insufficient data',
      items: [{
        title: 'Too few records to describe',
        text: `Only ${n} record(s) match the current selection. Descriptive summaries need a larger sample; broaden the filters.`,
        evidence: [],
      }],
    });
    return { meta, sections };
  }

  const overall = summarize(records);
  const byMed = [...groupBy(records, (r) => r.medication)]
    .map(([medication, rows]) => ({ medication, rows, s: summarize(rows) }))
    .sort((a, b) => a.medication.localeCompare(b.medication));
  const eligible = byMed.filter((m) => m.s.n >= 4);

  // ---- Variation in reported response ----
  const variation = [];
  variation.push({
    title: 'Overall spread in reported response',
    text: `Across ${n} displayed responses, the coefficient of variation (CV) was ${fmt(overall.duration.cv, 0)}% for perceived benefit duration, ${fmt(overall.onset.cv, 0)}% for time to relief and ${fmt(overall.improvement.cv, 0)}% for symptom improvement. Reported values differ widely between respondents, partly because the sample pools different medications and indications.`,
    evidence: [
      `Duration: mean ${fmt(overall.duration.mean)} h, SD ${fmt(overall.duration.sd)} h, range ${fmt(overall.duration.min)}-${fmt(overall.duration.max)} h`,
      `Onset: mean ${fmt(overall.onset.mean, 0)} min, SD ${fmt(overall.onset.sd, 0)} min`,
      `Improvement: mean ${fmt(overall.improvement.mean)} points, SD ${fmt(overall.improvement.sd)}`,
    ],
  });

  if (eligible.length >= 2) {
    const byCv = [...eligible].sort((a, b) => b.s.duration.cv - a.s.duration.cv);
    const hi = byCv[0];
    const lo = byCv[byCv.length - 1];
    variation.push({
      title: 'Within-medication variability differs',
      text: `Reported benefit duration varied most among ${hi.medication} responses (CV ${fmt(hi.s.duration.cv, 0)}%, n=${hi.s.n}) and least among ${lo.medication} responses (CV ${fmt(lo.s.duration.cv, 0)}%, n=${lo.s.n}). This describes spread in self-reports within this sample only and does not indicate how any individual would respond.`,
      evidence: byCv.map((m) => `${m.medication}: CV ${fmt(m.s.duration.cv, 0)}%, IQR ${fmt(m.s.duration.q1)}-${fmt(m.s.duration.q3)} h (n=${m.s.n})`),
    });

    const meds = [...eligible].sort((a, b) => b.s.duration.median - a.s.duration.median);
    variation.push({
      title: 'Median reported duration spans a wide range across medications',
      text: `Median reported duration ranged from ${fmt(meds[meds.length - 1].s.duration.median)} h (${meds[meds.length - 1].medication}) to ${fmt(meds[0].s.duration.median)} h (${meds[0].medication}). Medications in this view are used for different indications and at different doses, so this contrast is not a like-for-like comparison.`,
      evidence: meds.map((m) => `${m.medication}: median ${fmt(m.s.duration.median)} h, median onset ${fmt(m.s.onset.median, 0)} min (n=${m.s.n})`),
    });
  }

  const minimal = records.filter((r) => r.improvement <= 1).length;
  const large = records.filter((r) => r.improvementPct >= 75).length;
  variation.push({
    title: 'Spread in symptom improvement',
    text: `${fmt((minimal / n) * 100, 0)}% of displayed responses reported a change of 1 point or less on the 0-10 scale, while ${fmt((large / n) * 100, 0)}% reported a reduction of 75% or more from baseline. The distribution of reported improvement is broad.`,
    evidence: [`${minimal} of ${n} responses with improvement <= 1 point`, `${large} of ${n} responses with >= 75% reduction`],
  });
  sections.push({ title: 'Variation in reported response', items: variation });

  // ---- Potential research patterns ----
  const patterns = [];
  const rOD = pearson(records.map((r) => r.onsetMin), records.map((r) => r.durationHr));
  if (Number.isFinite(rOD)) {
    patterns.push({
      title: 'Onset time and reported duration',
      text: `Across all displayed records, time to relief and perceived duration of benefit show a ${strength(rOD)} ${rOD >= 0 ? 'positive' : 'negative'} association (r = ${fmt(rOD, 2)}). Because medication type likely drives both values, this pooled association may reflect differences between medications rather than any relationship within a medication.`,
      evidence: [`Pearson r = ${fmt(rOD, 2)}, n = ${n}`],
    });
  }
  const rBI = pearson(records.map((r) => r.baselineScore), records.map((r) => r.improvement));
  if (Number.isFinite(rBI)) {
    patterns.push({
      title: 'Baseline severity and absolute improvement',
      text: `Baseline symptom score and absolute change in score show a ${strength(rBI)} ${rBI >= 0 ? 'positive' : 'negative'} association (r = ${fmt(rBI, 2)}). This is partly arithmetic: respondents with higher baselines have more room to improve on a 0-10 scale (a ceiling/floor effect).`,
      evidence: [`Pearson r = ${fmt(rBI, 2)}, n = ${n}`],
    });
  }
  const ratio = mean(records.map((r) => r.fadeStartHr / r.durationHr)) * 100;
  patterns.push({
    title: 'Timing of fading relative to total duration',
    text: `On average, respondents reported that relief began fading at about ${fmt(ratio, 0)}% of their total perceived duration of benefit, suggesting that a gradual tail of diminishing benefit is a sizeable part of the reported experience in this sample.`,
    evidence: [`Mean fade-start / total-duration ratio = ${fmt(ratio, 0)}%`],
  });

  const ageRows = [...groupBy(records, (r) => r.ageGroup)].filter(([, rows]) => rows.length >= 4).sort((a, b) => a[0].localeCompare(b[0]));
  if (ageRows.length >= 2) {
    const meds = ageRows.map(([g, rows]) => ({ g, m: median(rows.map((r) => r.durationHr)), n: rows.length }));
    const hi = [...meds].sort((a, b) => b.m - a.m)[0];
    const lo = [...meds].sort((a, b) => a.m - b.m)[0];
    patterns.push({
      title: 'Median reported duration by age group',
      text: `Median reported duration ranged from ${fmt(lo.m)} h (${lo.g}) to ${fmt(hi.m)} h (${hi.g}). With few respondents per group and an uneven medication mix across age groups, this should be treated as a prompt for stratified analysis rather than a finding.`,
      evidence: meds.map((m) => `${m.g}: median ${fmt(m.m)} h (n=${m.n})`),
    });
  }

  const seCounts = new Map();
  records.forEach((r) => r.sideEffects.forEach((s) => seCounts.set(s, (seCounts.get(s) || 0) + 1)));
  const topSe = [...seCounts].sort((a, b) => b[1] - a[1]);
  const anySe = records.filter((r) => r.sideEffects.length).length;
  if (topSe.length) {
    patterns.push({
      title: 'Reported side effects',
      text: `${fmt((anySe / n) * 100, 0)}% of displayed responses listed at least one side effect. The most frequently reported were ${topSe.slice(0, 3).map(([s, c]) => `${s.toLowerCase()} (${c})`).join(', ')}. Counts are self-reported, unadjudicated and not linked to causality.`,
      evidence: topSe.slice(0, 6).map(([s, c]) => `${s}: ${c} of ${n} (${fmt((c / n) * 100, 0)}%)`),
    });
  }
  sections.push({ title: 'Potential research patterns', items: patterns });

  // ---- Confounding factors ----
  const indications = new Set(records.map((r) => r.indication));
  const doses = new Set(records.map((r) => `${r.medication} ${r.dose}`));
  const forms = new Set(records.map((r) => `${r.medication} ${r.formulation}`));
  const baselineMeans = eligible.map((m) => m.s.baseline);
  const confounders = [
    {
      title: 'Indication mix',
      text: `The displayed records cover ${indications.size} different symptoms/indications. Perceived onset, duration and improvement depend on what is being treated, so differences between medications are confounded by indication.`,
      evidence: [...indications].slice(0, 8),
    },
    {
      title: 'Dose and formulation heterogeneity',
      text: `${doses.size} medication-dose combinations and ${forms.size} medication-formulation combinations appear in this view. Immediate- vs extended-release products and different strengths can change reported timing independently of the active ingredient.`,
      evidence: [`${doses.size} dose combinations`, `${forms.size} formulation combinations`],
    },
  ];
  if (baselineMeans.length >= 2) {
    confounders.push({
      title: 'Baseline severity differs between medication groups',
      text: `Mean baseline symptom score ranged from ${fmt(Math.min(...baselineMeans))} to ${fmt(Math.max(...baselineMeans))} across medication groups. Groups that started at different severities are not directly comparable on improvement.`,
      evidence: eligible.map((m) => `${m.medication}: mean baseline ${fmt(m.s.baseline)}`),
    });
  }
  confounders.push(
    {
      title: 'Self-report, recall and expectation effects',
      text: 'Onset, fading time and duration are patient-recalled and subjective. Recall bias, expectation (placebo-type) effects and differences in how people use the 0-10 scale are all plausible contributors to variation.',
      evidence: [],
    },
    {
      title: 'Factors not captured in this dataset',
      text: 'Food timing, concomitant medicines, adherence, time of day, comorbidities, body weight, renal/hepatic function and pharmacogenomic variants are not recorded here. Any of these could contribute to between-person differences in reported response.',
      evidence: [],
    },
  );
  sections.push({ title: 'Possible confounding factors', items: confounders });

  // ---- Questions for follow-up research ----
  sections.push({
    title: 'Hypothesis-generating questions for future research',
    items: [
      {
        title: 'Stratified analysis',
        text: 'Does the spread in reported duration persist after stratifying by indication, dose and formulation within each medication?',
        evidence: [],
      },
      {
        title: 'Within-person vs between-person variation',
        text: 'Do repeated reports from the same respondent show less variation than reports across respondents? This would require longitudinal data with consistent anonymous identifiers.',
        evidence: [],
      },
      {
        title: 'Linkage to pharmacogenomic data',
        text: 'With consented genotype data, is part of the between-person variation associated with metabolizer status? This sample contains no genetic data, so no inference about this is possible here.',
        evidence: [],
      },
    ],
  });

  return { meta, sections };
}

function strength(r) {
  const a = Math.abs(r);
  if (a < 0.2) return 'very weak';
  if (a < 0.4) return 'weak';
  if (a < 0.6) return 'moderate';
  if (a < 0.8) return 'fairly strong';
  return 'strong';
}

export function insightsToText(result, isSynthetic = true) {
  const lines = [
    'PharmaPredict - Exploratory Research Insights',
    isSynthetic ? 'DATA: SYNTHETIC DEMONSTRATION DATA. Not clinical evidence.' : 'DATA: external dataset.',
    'STATUS: Exploratory and descriptive. Not clinical conclusions; no treatment recommendations or individual predictions.',
    `Selection: ${result.meta.filterText} (n=${result.meta.n})`,
    `Generated: ${result.meta.generatedAt}`,
    '',
  ];
  for (const s of result.sections) {
    lines.push(`== ${s.title} ==`);
    for (const it of s.items) {
      lines.push(`- ${it.title}: ${it.text}`);
      it.evidence.forEach((e) => lines.push(`    * ${e}`));
    }
    lines.push('');
  }
  return lines.join('\n');
}
