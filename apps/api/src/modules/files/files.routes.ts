import path from "node:path";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../db.js";
import { config } from "../../config.js";
import { HttpError, notFound, badRequest, forbidden } from "../../common/errors.js";
import { audit } from "../../common/audit.js";
import { storage } from "../../common/storage.js";
import { requirePermission } from "../../middleware/auth.js";

const FORMATS = ["VCF", "FASTQ", "FASTA", "REPORT"] as const;
const EXT: Record<(typeof FORMATS)[number], string[]> = {
  VCF: [".vcf", ".vcf.gz"], FASTQ: [".fastq", ".fq", ".fastq.gz", ".fq.gz"],
  FASTA: [".fasta", ".fa", ".fna", ".fasta.gz", ".fa.gz", ".fna.gz"], REPORT: [".pdf"],
};
const PLAIN_MAGIC: Record<(typeof FORMATS)[number], string> = { VCF: "##fileformat=VCF", FASTQ: "@", FASTA: ">", REPORT: "%PDF-" };
const maxBytes = () => config.MAX_UPLOAD_MB * 1024 * 1024;

const initBody = z.object({
  geneticTestId: z.string().uuid(), fileFormat: z.enum(FORMATS),
  originalFilename: z.string().trim().min(1).max(255),
  fileSizeBytes: z.number().int().positive(), sha256: z.string().regex(/^[a-f0-9]{64}$/i, "64 hex characters"),
}).strict();

// Display-safe name only; it is never used to build a storage path.
export const sanitizeFilename = (n: string) => path.basename(n.replace(/\\/g, "/")).replace(/[^A-Za-z0-9._-]/g, "_").replace(/_+/g, "_").slice(0, 120) || "file";
const extOk = (fmt: (typeof FORMATS)[number], name: string) => EXT[fmt].some((e) => name.toLowerCase().endsWith(e));

export const filesRouter = Router();

filesRouter.post("/upload-init", requirePermission("participants.write"), async (req, res, next) => {
  try {
    const b = initBody.parse(req.body);
    if (b.fileSizeBytes > maxBytes()) throw new HttpError(413, "FILE_TOO_LARGE", `Maximum upload size is ${config.MAX_UPLOAD_MB} MB`);
    const name = sanitizeFilename(b.originalFilename);
    if (!extOk(b.fileFormat, name)) throw badRequest(`File extension does not match format ${b.fileFormat} (allowed: ${EXT[b.fileFormat].join(", ")})`);
    const test = await prisma.geneticTest.findUnique({ where: { id: b.geneticTestId }, include: { participant: { include: { consents: true } } } });
    if (!test) throw notFound("Genetic test not found");
    // Consent-state enforcement: no genetic file may be attached without a current, non-withdrawn consent.
    const consents = test.participant.consents;
    if (!consents.some((c) => c.consentStatus === "GIVEN") || consents.some((c) => c.consentStatus === "WITHDRAWN")) {
      await audit(req, "FILE_UPLOAD_INIT", "DENIED", { resourceType: "genetic_test", resourceId: test.id, metadata: { reason: "consent" } });
      throw forbidden("A current consent record is required before genetic files can be attached");
    }
    const id = crypto.randomUUID();
    const f = await prisma.sequenceFile.create({
      data: { id, geneticTestId: test.id, fileFormat: b.fileFormat, storageObjectKey: `quarantine/${id}`, originalFilename: name,
              fileSizeBytes: BigInt(b.fileSizeBytes), sha256Checksum: b.sha256.toLowerCase(), uploadStatus: "PENDING", malwareScanStatus: "PENDING" },
    });
    await audit(req, "FILE_UPLOAD_INIT", "SUCCESS", { resourceType: "sequence_file", resourceId: f.id, metadata: { format: b.fileFormat, bytes: b.fileSizeBytes } });
    res.status(201).json({ fileId: f.id, uploadPath: `/api/v1/files/${f.id}/content`, maxBytes: b.fileSizeBytes });
  } catch (e) { next(e); }
});

// Raw bytes (Content-Type: application/octet-stream), streamed into the quarantine area.
filesRouter.put("/:id/content", requirePermission("participants.write"), async (req, res, next) => {
  const id = z.string().uuid().safeParse(req.params.id);
  if (!id.success) return next(notFound("File not found"));
  let claimed = false;
  try {
    const f = await prisma.sequenceFile.findUnique({ where: { id: id.data } });
    if (!f) throw notFound("File not found");
    const claim = await prisma.sequenceFile.updateMany({ where: { id: f.id, uploadStatus: "PENDING" }, data: { uploadStatus: "RECEIVING" } });
    if (claim.count === 0) throw new HttpError(409, "CONFLICT", "This upload was already started or finished");
    claimed = true;
    if (!req.is("application/octet-stream")) throw new HttpError(415, "UNSUPPORTED_MEDIA_TYPE", "Send the file as application/octet-stream");
    const declared = Number(f.fileSizeBytes);
    if (Number(req.header("content-length")) !== declared) throw badRequest("Content-Length does not match the declared file size");
    const { sha256, bytes } = await storage.write(f.storageObjectKey, req, declared);
    if (bytes !== declared) { await storage.remove(f.storageObjectKey); throw badRequest("Received size does not match the declared size"); }
    if (sha256 !== f.sha256Checksum) { await storage.remove(f.storageObjectKey); throw new HttpError(422, "CHECKSUM_MISMATCH", "SHA-256 of the received file does not match the declared checksum"); }
    await prisma.sequenceFile.update({ where: { id: f.id }, data: { uploadStatus: "RECEIVED" } });
    await audit(req, "FILE_RECEIVED", "SUCCESS", { resourceType: "sequence_file", resourceId: f.id, metadata: { bytes } });
    res.json({ fileId: f.id, status: "RECEIVED", sha256 });
  } catch (e) {
    if (claimed) await prisma.sequenceFile.updateMany({ where: { id: id.data, uploadStatus: "RECEIVING" }, data: { uploadStatus: "PENDING" } });
    next(e);
  }
});

// Cheap structural checks here; deep validation runs in the isolated Python worker.
filesRouter.post("/upload-complete", requirePermission("participants.write"), async (req, res, next) => {
  try {
    const { fileId } = z.object({ fileId: z.string().uuid() }).strict().parse(req.body);
    const f = await prisma.sequenceFile.findUnique({ where: { id: fileId } });
    if (!f) throw notFound("File not found");
    if (f.uploadStatus !== "RECEIVED") throw new HttpError(409, "CONFLICT", `File is ${f.uploadStatus}; upload must be RECEIVED before completing`);
    const head = await storage.head(f.storageObjectKey);
    const gz = f.originalFilename.toLowerCase().endsWith(".gz");
    const magicOk = gz ? head[0] === 0x1f && head[1] === 0x8b : head.toString("latin1").startsWith(PLAIN_MAGIC[f.fileFormat as (typeof FORMATS)[number]]);
    if (!magicOk) {
      const rejectedKey = `rejected/${f.id}`;
      await storage.move(f.storageObjectKey, rejectedKey);
      await prisma.sequenceFile.update({ where: { id: f.id }, data: { uploadStatus: "REJECTED", storageObjectKey: rejectedKey } });
      await audit(req, "FILE_COMPLETE", "FAILURE", { resourceType: "sequence_file", resourceId: f.id, metadata: { reason: "content_signature" } });
      throw new HttpError(422, "CONTENT_SIGNATURE_MISMATCH", "File content does not look like the declared format");
    }
    const job = await prisma.$transaction(async (tx) => {
      await tx.sequenceFile.update({ where: { id: f.id }, data: { uploadStatus: "VALIDATING" } });
      return tx.analysisJob.create({ data: { jobType: "FILE_VALIDATE", inputRefs: { fileId: f.id }, pipelineName: "file-validation", pipelineVersion: "0.1.0", requestedById: req.user!.id } });
    });
    await audit(req, "FILE_COMPLETE", "SUCCESS", { resourceType: "sequence_file", resourceId: f.id, metadata: { jobId: job.id } });
    res.status(202).json({ fileId: f.id, jobId: job.id, status: "VALIDATING" });
  } catch (e) { next(e); }
});

filesRouter.get("/:id/status", requirePermission("genetics.read"), async (req, res, next) => {
  try {
    const id = z.string().uuid().safeParse(req.params.id);
    if (!id.success) throw notFound("File not found");
    const f = await prisma.sequenceFile.findUnique({ where: { id: id.data } });
    if (!f) throw notFound("File not found");
    const jobs = await prisma.analysisJob.findMany({ where: { inputRefs: { path: ["fileId"], equals: f.id } }, orderBy: { queuedAt: "desc" }, include: { results: true }, take: 5 });
    const latest = jobs.flatMap((j) => j.results).find((r) => r.resultType === "FILE_VALIDATION")?.result as any;
    // Object keys, storage paths and raw content are never returned.
    res.json({
      fileId: f.id, format: f.fileFormat, originalFilename: f.originalFilename, sizeBytes: Number(f.fileSizeBytes), sha256: f.sha256Checksum,
      uploadStatus: f.uploadStatus, malwareScanStatus: f.malwareScanStatus,
      jobs: jobs.map((j) => ({ id: j.id, type: j.jobType, status: j.status, errorCode: j.errorCode, queuedAt: j.queuedAt, finishedAt: j.finishedAt })),
      validation: latest ? { qc: latest.qc, interpretable: latest.interpretable, limitations: latest.limitations, referenceGenomeInferred: latest.reference_genome_inferred, processedAt: latest.processed_at } : null,
    });
  } catch (e) { next(e); }
});
