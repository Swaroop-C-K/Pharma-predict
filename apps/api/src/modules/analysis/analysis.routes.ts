import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../db.js";
import { HttpError, notFound } from "../../common/errors.js";
import { audit } from "../../common/audit.js";
import { pageArgs, pageResult, paginationSchema } from "../../common/pagination.js";
import { requirePermission } from "../../middleware/auth.js";
import { boxSummary } from "../../common/boxstats.js";

export const ENDPOINTS = ["RESPONSE_IMPROVED", "ADVERSE_EFFECT", "CHANGE_SCORE"] as const;
const body = z.object({
  gene: z.string().trim().min(1).max(20),
  medication: z.string().trim().min(1).max(100),
  endpoint: z.enum(ENDPOINTS),
  includeLimited: z.boolean().optional(),
  minCell: z.number().int().min(5).max(100).optional(), // cannot be lowered below the disclosure floor of 5
  referenceGroup: z.string().trim().min(1).max(100).optional(),
}).strict();

const MIN_CELL = 5;
const cell = (n: number) => (n > 0 && n < MIN_CELL ? `<${MIN_CELL}` : n);

export const analysisRouter = Router();

// Cohort overview for the dashboard. Every figure comes with its denominator; counts of 1-4 are masked.
analysisRouter.get("/overview", requirePermission("analytics.read"), async (_req, res, next) => {
  try {
    const [part] = await prisma.$queryRaw<{ total: number; synthetic: number; age_missing: number; sex_missing: number; with_test: number }[]>`
      SELECT count(*)::int total, count(*) FILTER (WHERE is_synthetic)::int synthetic, count(*) FILTER (WHERE age_at_collection IS NULL)::int age_missing,
             count(*) FILTER (WHERE sex_recorded IS NULL OR sex_recorded = 'Unknown')::int sex_missing,
             count(*) FILTER (WHERE EXISTS (SELECT 1 FROM genetic_tests t WHERE t.participant_id = participants.id))::int with_test FROM participants`;
    const geno = await prisma.$queryRaw<{ symbol: string; status: string; phenotype: string | null; n: number; method: string }[]>`
      WITH latest AS (
        SELECT DISTINCT ON (t.participant_id, i.gene_id) t.participant_id, i.gene_id, i.confidence_status, i.phenotype, i.interpretation_method
        FROM genetic_interpretations i JOIN genetic_tests t ON t.id = i.genetic_test_id ORDER BY t.participant_id, i.gene_id, i.created_at DESC)
      SELECT g.symbol, l.confidence_status status, l.phenotype, count(*)::int n, split_part(split_part(l.interpretation_method, ' ', 1), '/', 1) method
      FROM latest l JOIN genes g ON g.id = l.gene_id GROUP BY 1, 2, 3, 5 ORDER BY 1, 4 DESC`;
    const resp = await prisma.$queryRaw<{ drug: string; category: string; n: number }[]>`
      WITH r AS (SELECT DISTINCT ON (treatment_id) treatment_id, response_category FROM therapeutic_responses ORDER BY treatment_id, assessment_date DESC NULLS LAST, created_at DESC)
      SELECT m.drug_name drug, coalesce(r.response_category, 'NO_RESPONSE_RECORDED') category, count(*)::int n
      FROM treatment_records t JOIN medications m ON m.id = t.medication_id LEFT JOIN r ON r.treatment_id = t.id GROUP BY 1, 2 ORDER BY 1, 2`;
    const jobs = await prisma.$queryRaw<{ job_type: string; status: string; n: number }[]>`SELECT job_type, status, count(*)::int n FROM analysis_jobs GROUP BY 1, 2 ORDER BY 1, 2`;
    const sources = await prisma.dataSource.findMany({ select: { sourceName: true, isSynthetic: true, cohortDescription: true } });
    const kb = await prisma.kbSource.findMany({ select: { name: true, version: true } });
    const genes: Record<string, any> = {};
    for (const r of geno) {
      const g = (genes[r.symbol] ??= { denominator: 0, resolved: [], unresolved: 0, methods: new Set<string>() });
      g.denominator += r.n; g.methods.add(r.method);
      if (r.status === "UNRESOLVED") g.unresolved += r.n; else g.resolved.push({ phenotype: r.phenotype, status: r.status, n: cell(r.n) });
    }
    for (const g of Object.values(genes)) { g.methods = [...g.methods]; g.unresolved = cell(g.unresolved); }
    const meds: Record<string, any> = {};
    for (const r of resp) { const m = (meds[r.drug] ??= { denominator: 0, responses: [] }); m.denominator += r.n; m.responses.push({ category: r.category, n: cell(r.n) }); }
    res.json({
      minCell: MIN_CELL,
      participants: { total: part.total, synthetic: part.synthetic, real: part.total - part.synthetic, withGeneticTest: part.with_test,
        missing: { age: { n: part.age_missing, of: part.total }, sex: { n: part.sex_missing, of: part.total } } },
      genes, medications: meds, jobs, dataSources: sources, knowledgeBase: kb,
      notes: ["Counts of 1-4 are masked as <5. 'Unresolved' means no phenotype could be assigned and is never imputed.",
        "Genotype results labelled SYNTHETIC_ASSIGNED were set by the data generator, not called from sequence data.",
        "Distributions use each participant's newest result per gene; conflicts between tests are only handled inside the statistics cohort."],
    });
  } catch (e) { next(e); }
});

analysisRouter.get("/options", requirePermission("analytics.read"), async (_req, res, next) => {
  try {
    const [genes, meds] = await Promise.all([prisma.gene.findMany({ select: { symbol: true }, orderBy: { symbol: "asc" } }), prisma.medication.findMany({ select: { drugName: true }, orderBy: { drugName: "asc" } })]);
    res.json({ genes: genes.map((g) => g.symbol), medications: meds.map((m) => m.drugName), endpoints: ENDPOINTS, defaults: { minCell: 5, includeLimited: false },
      note: "Genes and medications are the owner-approved lists; analyses cannot add new ones." });
  } catch (e) { next(e); }
});

// Allele frequencies at CPIC sites: a public-source cohort in this database next to gnomAD. Observed counts of 1-4 are masked.
analysisRouter.get("/reference-frequencies", requirePermission("analytics.read"), async (req, res, next) => {
  try {
    const q = z.object({ gene: z.string().trim().max(20).default("CYP2C19"), studyCode: z.string().trim().max(40).default("1KG-SAS") }).strict().parse(req.query);
    if (!(await prisma.gene.findUnique({ where: { symbol: q.gene } }))) throw new HttpError(400, "VALIDATION_ERROR", "Unknown gene");
    const cohort = await prisma.participant.count({ where: { studyCode: q.studyCode, isSynthetic: false } });
    const rows = await prisma.$queryRaw<any[]>`
      WITH obs AS (
        SELECT v.chromosome, v.position, v.reference_allele ref, v.alternate_allele alt, count(*)::int n_people,
               sum(length(v.genotype) - length(replace(v.genotype, '1', '')))::int ac, sum(length(regexp_replace(v.genotype, '[^0-9]', '', 'g')))::int an
        FROM genetic_variants v JOIN genetic_tests t ON t.id = v.genetic_test_id JOIN participants p ON p.id = t.participant_id JOIN genes g ON g.id = v.gene_id
        WHERE p.study_code = ${q.studyCode} AND p.is_synthetic = false AND g.symbol = ${q.gene} AND v.alternate_allele !~ ',' AND v.call_status = 'CALLED' GROUP BY 1, 2, 3, 4)
      SELECT f.cpic_site_name site, f.rsid, f.position::int, f.ref_allele ref, f.alt_allele alt, f.population, f.allele_count ac, f.allele_number an,
             o.n_people, o.ac obs_ac, o.an obs_an
      FROM reference_variant_frequencies f JOIN genes g ON g.id = f.gene_id
      LEFT JOIN obs o ON o.position = f.position AND o.ref = f.ref_allele AND o.alt = f.alt_allele
      WHERE g.symbol = ${q.gene} AND f.population IN ('sas', '') ORDER BY f.position, f.population`;
    const bySite = new Map<number, any>();
    for (const r of rows) {
      const s = bySite.get(r.position) ?? { site: r.site, rsid: r.rsid, position: r.position, ref: r.ref, alt: r.alt, gnomad: {}, observed: null };
      s.gnomad[r.population === "" ? "all" : r.population] = { ac: r.ac, an: r.an, af: r.ac / r.an };
      if (r.obs_an) { const masked = r.obs_ac > 0 && r.obs_ac < MIN_CELL; s.observed = { people: r.n_people, ac: masked ? `<${MIN_CELL}` : r.obs_ac, an: r.obs_an, af: masked ? null : r.obs_ac / r.obs_an }; }
      bySite.set(r.position, s);
    }
    const sites = [...bySite.values()];
    const kb = await prisma.kbSource.findMany({ where: { name: "gnomAD" }, select: { name: true, version: true, licenceNote: true } });
    res.json({ gene: q.gene, cohort: { studyCode: q.studyCode, people: cohort }, sites, sources: kb,
      notes: ["Observed = allele counts in the imported public cohort at positions where the source callset lists a record; absent positions are not counted as zero.",
        "gnomAD rows are aggregate counts for the South Asian group ('sas') and everyone ('all'). A CPIC site missing from gnomAD is simply not listed.",
        `Observed allele counts of 1 to ${MIN_CELL - 1} are masked.`] });
  } catch (e) { next(e); }
});

// Distribution of one measure by metabolizer phenotype, for box plots. One treatment record per participant (the latest), consent must be GIVEN,
// genotype must be HIGH or LIMITED. Groups under 5 are dropped; outlier points are individual values, so results need a disclosure review before sharing.
const MEASURES = {
  change: { label: "Change in score (follow-up minus baseline)", unit: "" },
  baseline: { label: "Baseline score", unit: "" },
  age: { label: "Age at collection", unit: "years" },
  dose: { label: "Dose", unit: "mg" },
  adherence: { label: "Adherence (0 to 1)", unit: "" },
} as const;
const PHENO_ORDER = [/ultrarapid/i, /rapid/i, /normal/i, /intermediate/i, /poor/i];
const phenoRank = (g: string) => { const i = PHENO_ORDER.findIndex((r) => r.test(g)); return i < 0 ? 99 : i; };
const distQuery = z.object({ gene: z.string().trim().max(20).default("CYP2C19"), medication: z.string().trim().max(100).default("clopidogrel"), measure: z.enum(["change", "baseline", "age", "dose", "adherence"]).default("change") }).strict();

analysisRouter.get("/distribution", requirePermission("analytics.read"), async (req, res, next) => {
  try {
    const q = distQuery.parse(req.query);
    if (!(await prisma.gene.findUnique({ where: { symbol: q.gene } }))) throw new HttpError(400, "VALIDATION_ERROR", "Unknown gene");
    if (!(await prisma.medication.findUnique({ where: { drugName: q.medication } }))) throw new HttpError(400, "VALIDATION_ERROR", "Unknown medication");
    const rows = await prisma.$queryRaw<{ grp: string; v: number | null; scale: string | null }[]>`
      WITH li AS (
        SELECT DISTINCT ON (t.participant_id) t.participant_id, i.phenotype, i.confidence_status
        FROM genetic_interpretations i JOIN genetic_tests t ON t.id = i.genetic_test_id JOIN genes g ON g.id = i.gene_id
        WHERE g.symbol = ${q.gene} ORDER BY t.participant_id, i.created_at DESC),
      consent AS (SELECT DISTINCT ON (participant_id) participant_id, consent_status FROM consent_records ORDER BY participant_id, consent_timestamp DESC),
      tr AS (
        SELECT DISTINCT ON (x.participant_id) x.id, x.participant_id, x.dose_value, x.adherence_measure
        FROM treatment_records x JOIN medications m ON m.id = x.medication_id WHERE m.drug_name = ${q.medication}
        ORDER BY x.participant_id, x.start_date DESC NULLS LAST, x.id),
      resp AS (SELECT DISTINCT ON (treatment_id) treatment_id, baseline_measure, followup_measure, scale_name FROM therapeutic_responses ORDER BY treatment_id, assessment_date DESC NULLS LAST, created_at DESC)
      SELECT li.phenotype AS grp, resp.scale_name AS scale,
        CASE ${q.measure}
          WHEN 'age' THEN p.age_at_collection::float8
          WHEN 'dose' THEN tr.dose_value::float8
          WHEN 'adherence' THEN tr.adherence_measure::float8
          WHEN 'baseline' THEN resp.baseline_measure::float8
          ELSE (resp.followup_measure - resp.baseline_measure)::float8 END AS v
      FROM tr JOIN participants p ON p.id = tr.participant_id JOIN li ON li.participant_id = tr.participant_id
      JOIN consent c ON c.participant_id = tr.participant_id AND c.consent_status = 'GIVEN'
      LEFT JOIN resp ON resp.treatment_id = tr.id
      WHERE li.phenotype IS NOT NULL AND li.confidence_status IN ('HIGH', 'LIMITED')`;
    let usable = rows.filter((r) => r.v !== null && Number.isFinite(r.v));
    if (q.measure === "change" || q.measure === "baseline") { // scores on different scales cannot be pooled: keep the most common scale
      const counts = new Map<string, number>(); usable.forEach((r) => counts.set(r.scale ?? "", (counts.get(r.scale ?? "") ?? 0) + 1));
      const modal = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
      usable = usable.filter((r) => (r.scale ?? "") === modal);
    }
    const byGroup = new Map<string, number[]>();
    usable.forEach((r) => (byGroup.get(r.grp) ?? byGroup.set(r.grp, []).get(r.grp)!).push(r.v as number));
    const groups = [...byGroup.entries()].filter(([, v]) => v.length >= MIN_CELL).sort((a, b) => phenoRank(a[0]) - phenoRank(b[0]) || a[0].localeCompare(b[0]))
      .map(([group, v]) => ({ group, ...boxSummary(v) }));
    res.json({ gene: q.gene, medication: q.medication, measure: q.measure, label: MEASURES[q.measure].label, unit: MEASURES[q.measure].unit, groups,
      suppressedGroups: byGroup.size - groups.length, nWithValue: usable.length, nTotal: rows.length,
      notes: [`Groups with fewer than ${MIN_CELL} people are not drawn.`, "Box = middle half of the values with the median line; whiskers reach the most extreme value within 1.5 times the box height; dots are values beyond that.",
        "Outlier dots are individual values, so share these charts only after a disclosure review."] });
  } catch (e) { next(e); }
});

analysisRouter.post("/stats-jobs", requirePermission("jobs.trigger"), async (req, res, next) => {
  try {
    const b = body.parse(req.body);
    if (!(await prisma.gene.findUnique({ where: { symbol: b.gene } }))) throw new HttpError(400, "VALIDATION_ERROR", "Unknown gene", { gene: ["not in the gene list"] });
    if (!(await prisma.medication.findUnique({ where: { drugName: b.medication } }))) throw new HttpError(400, "VALIDATION_ERROR", "Unknown medication", { medication: ["not in the medication list"] });
    const job = await prisma.analysisJob.create({ data: { jobType: "STATS_ANALYSIS", inputRefs: b, pipelineName: "stats-analysis", pipelineVersion: "0.1.0", requestedById: req.user!.id } });
    await audit(req, "ANALYSIS_JOB_CREATE", "SUCCESS", { resourceType: "analysis_job", resourceId: job.id, metadata: { jobType: "STATS_ANALYSIS", gene: b.gene, medication: b.medication, endpoint: b.endpoint } });
    res.status(202).json({ jobId: job.id, status: job.status });
  } catch (e) { next(e); }
});

const summary = (r: { id: string; jobId: string; createdAt: Date; result: any }) => ({
  id: r.id, jobId: r.jobId, createdAt: r.createdAt, analysis: r.result?.analysis, status: r.result?.status, dataOrigin: r.result?.data_origin, n: r.result?.n,
});

analysisRouter.get("/results", requirePermission("analytics.read"), async (req, res, next) => {
  try {
    const p = paginationSchema.parse(req.query);
    const where = { resultType: "STATS_ASSOCIATION" };
    const [rows, total] = await Promise.all([prisma.analysisResult.findMany({ where, ...pageArgs(p), orderBy: { createdAt: "desc" } }), prisma.analysisResult.count({ where })]);
    res.json(pageResult(rows.map(summary), total, p));
  } catch (e) { next(e); }
});

analysisRouter.get("/results/:id", requirePermission("analytics.read"), async (req, res, next) => {
  try {
    const id = z.string().uuid().safeParse(req.params.id);
    if (!id.success) throw notFound("Result not found");
    const r = await prisma.analysisResult.findFirst({ where: { id: id.data, resultType: "STATS_ASSOCIATION" } });
    if (!r) throw notFound("Result not found");
    res.json({ ...summary(r), result: r.result });
  } catch (e) { next(e); }
});
