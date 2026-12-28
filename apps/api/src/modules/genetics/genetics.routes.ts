import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../db.js";
import { HttpError, notFound } from "../../common/errors.js";
import { audit } from "../../common/audit.js";
import { requirePermission } from "../../middleware/auth.js";

const uuid = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((s) => !isNaN(Date.parse(s)) && Date.parse(s) <= Date.now(), "Must be a real, non-future date");
const testBody = z.object({
  participantId: uuid, testType: z.enum(["SEQUENCING", "GENOTYPING", "REPORT", "VCF"]),
  platform: z.string().trim().max(100).optional(), sampleType: z.string().trim().max(100).optional(), collectionDate: date.optional(),
  referenceGenome: z.enum(["GRCh37", "GRCh38"]).optional(), assayVersion: z.string().trim().max(100).optional(), laboratoryOrDataset: z.string().trim().max(200).optional(),
}).strict();

export const geneticTestsRouter = Router();
geneticTestsRouter.post("/", requirePermission("participants.write"), async (req, res, next) => {
  try {
    const b = testBody.parse(req.body);
    const p = await prisma.participant.findUnique({ where: { id: b.participantId } });
    if (!p) throw notFound("Participant not found");
    const t = await prisma.geneticTest.create({
      data: { participantId: p.id, testType: b.testType, platform: b.platform, sampleType: b.sampleType, collectionDate: b.collectionDate ? new Date(`${b.collectionDate}T00:00:00Z`) : undefined,
              referenceGenome: b.referenceGenome, assayVersion: b.assayVersion, laboratoryOrDataset: b.laboratoryOrDataset, qualityStatus: "PENDING", sourceId: p.dataSourceId },
    });
    await audit(req, "GENETIC_TEST_CREATE", "SUCCESS", { resourceType: "genetic_test", resourceId: t.id });
    res.status(201).json({ id: t.id, participantId: t.participantId, testType: t.testType, qualityStatus: t.qualityStatus });
  } catch (e) { next(e); }
});

export const geneticsRouter = Router();
geneticsRouter.get("/participants/:id", requirePermission("genetics.read"), async (req, res, next) => {
  try {
    const id = uuid.safeParse(req.params.id);
    if (!id.success) throw notFound("Participant not found");
    const p = await prisma.participant.findUnique({
      where: { id: id.data },
      select: { id: true, studyCode: true, participantCode: true, isSynthetic: true,
        geneticTests: { select: { id: true, testType: true, referenceGenome: true, qualityStatus: true,
          files: { select: { id: true, fileFormat: true, uploadStatus: true, malwareScanStatus: true, originalFilename: true, fileSizeBytes: true } },
          interpretations: { orderBy: { createdAt: "desc" }, select: { id: true, createdAt: true, gene: { select: { symbol: true } }, starAllele1: true, starAllele2: true, diplotype: true, phenotype: true, confidenceStatus: true, interpretationMethod: true, knowledgeBaseVersion: true, limitations: true } } } } },
    });
    if (!p) throw notFound("Participant not found");
    res.json(JSON.parse(JSON.stringify(p, (_k, v) => (typeof v === "bigint" ? Number(v) : v))));
  } catch (e) { next(e); }
});

const jobBody = z.object({
  fileId: uuid,
  jobType: z.enum(["FILE_VALIDATE", "VCF_INTERPRET"]),
  // How a site with no VCF record is treated. UNKNOWN (default) never guesses; REFERENCE_FOR_MISSING is for files the data owner states list every assessed site.
  missingSitePolicy: z.enum(["UNKNOWN", "REFERENCE_FOR_MISSING"]).optional(),
  // For population-phased files (no PS tag): accept "|" as haplotype order. Confidence is then capped at LIMITED.
  trustStatisticalPhasing: z.boolean().optional(),
}).strict().refine((b) => (b.missingSitePolicy === undefined && b.trustStatisticalPhasing === undefined) || b.jobType === "VCF_INTERPRET", { message: "interpretation options only apply to VCF_INTERPRET", path: ["missingSitePolicy"] });
const PIPELINES = { FILE_VALIDATE: { name: "file-validation", version: "0.1.0" }, VCF_INTERPRET: { name: "vcf-star-allele-interpretation", version: "0.1.0" } } as const;
geneticsRouter.post("/analysis-jobs", requirePermission("jobs.trigger"), async (req, res, next) => {
  try {
    const b = jobBody.parse(req.body);
    const f = await prisma.sequenceFile.findUnique({ where: { id: b.fileId } });
    if (!f) throw notFound("File not found");
    if (["PENDING", "RECEIVING", "RECEIVED"].includes(f.uploadStatus)) throw new HttpError(409, "CONFLICT", "Finish the upload before running a job on this file");
    if (b.jobType === "VCF_INTERPRET" && (f.fileFormat !== "VCF" || f.uploadStatus !== "VALIDATED")) throw new HttpError(409, "CONFLICT", "Only a validated VCF file can be interpreted");
    const active = await prisma.analysisJob.count({ where: { status: { in: ["QUEUED", "RUNNING"] }, inputRefs: { path: ["fileId"], equals: f.id } } });
    if (active > 0) throw new HttpError(409, "CONFLICT", "A job for this file is already queued or running");
    const pipe = PIPELINES[b.jobType];
    const inputRefs = b.jobType === "VCF_INTERPRET" ? { fileId: f.id, missingSitePolicy: b.missingSitePolicy ?? "UNKNOWN", trustStatisticalPhasing: b.trustStatisticalPhasing ?? false } : { fileId: f.id };
    const job = await prisma.analysisJob.create({ data: { jobType: b.jobType, inputRefs, pipelineName: pipe.name, pipelineVersion: pipe.version, requestedById: req.user!.id } });
    await audit(req, "ANALYSIS_JOB_CREATE", "SUCCESS", { resourceType: "analysis_job", resourceId: job.id, metadata: { jobType: b.jobType, ...(b.missingSitePolicy ? { missingSitePolicy: b.missingSitePolicy } : {}) } });
    res.status(202).json({ jobId: job.id, status: job.status });
  } catch (e) { next(e); }
});

geneticsRouter.get("/analysis-jobs/:id", requirePermission("genetics.read"), async (req, res, next) => {
  try {
    const id = uuid.safeParse(req.params.id);
    if (!id.success) throw notFound("Job not found");
    const j = await prisma.analysisJob.findUnique({ where: { id: id.data }, include: { results: true } });
    if (!j) throw notFound("Job not found");
    res.json({ id: j.id, type: j.jobType, status: j.status, pipeline: { name: j.pipelineName, version: j.pipelineVersion }, referenceDataVersions: j.referenceVersions,
      queuedAt: j.queuedAt, startedAt: j.startedAt, finishedAt: j.finishedAt, errorCode: j.errorCode, errorSummary: j.errorSummary,
      results: j.results.map((r) => ({ id: r.id, type: r.resultType, result: r.result, createdAt: r.createdAt })) });
  } catch (e) { next(e); }
});
