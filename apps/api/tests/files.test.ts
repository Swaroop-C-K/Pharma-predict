import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { prisma } from "../src/db.js";
import { storage } from "../src/common/storage.js";
import { cleanup, login, makeUser } from "./helpers.js";

const RUN = crypto.randomUUID().slice(0, 8).toUpperCase();
const STUDY = `TESTF-${RUN}`;
const workerDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../bioinformatics-worker");
const { app, close } = createApp({ loginRateLimitMax: 1000 });
const sha = (b: Buffer | string) => crypto.createHash("sha256").update(b).digest("hex");
let admin: any, researcher: any, A: Awaited<ReturnType<typeof login>>, R: Awaited<ReturnType<typeof login>>;
let part: { id: string }, partNoConsent: { id: string }, partWithdrawn: { id: string }, sourceId: string, kbPos: number;
const testIds: string[] = [], fileIds: string[] = [];

const GRCH = { GRCh38: { 10: 133797422, 22: 50818468 }, GRCh37: { 10: 135534747, 22: 51304566 } } as const;
const vcf = (build: "GRCh38" | "GRCh37", pos: number) =>
  ["##fileformat=VCFv4.2", ...Object.entries(GRCH[build]).map(([c, l]) => `##contig=<ID=${c},length=${l}>`), '##FORMAT=<ID=GT,Number=1,Type=String,Description="Genotype">',
   "#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tSYN-1", `10\t${pos}\t.\tA\tG\t60\tPASS\t.\tGT\t0/1`].join("\n") + "\n";

async function newTest(participantId: string, referenceGenome: "GRCh38" | "GRCh37" = "GRCh38") {
  const t = await prisma.geneticTest.create({ data: { participantId, testType: "VCF", referenceGenome, sourceId } });
  testIds.push(t.id); return t.id;
}
async function mkParticipant(code: string, consent: "GIVEN" | "WITHDRAWN" | null) {
  const p = await prisma.participant.create({ data: { studyCode: STUDY, participantCode: code, isSynthetic: true, dataSourceId: sourceId } });
  if (consent) await prisma.consentRecord.create({ data: { participantId: p.id, consentVersion: "T", consentTextHash: "t", consentStatus: consent, consentTimestamp: new Date() } });
  return p;
}
const init = (g: any, testId: string, name: string, content: Buffer | string, fmt = "VCF") =>
  g.agent.post("/api/v1/files/upload-init").set("x-csrf-token", g.csrf).send({ geneticTestId: testId, fileFormat: fmt, originalFilename: name, fileSizeBytes: Buffer.byteLength(content), sha256: sha(content) });
const put = (g: any, id: string, content: Buffer | string) =>
  g.agent.put(`/api/v1/files/${id}/content`).set("x-csrf-token", g.csrf).set("Content-Type", "application/octet-stream").send(Buffer.from(content));
const complete = (g: any, id: string) => g.agent.post("/api/v1/files/upload-complete").set("x-csrf-token", g.csrf).send({ fileId: id });
async function upload(g: any, testId: string, name: string, content: string) {
  const i = await init(g, testId, name, content); fileIds.push(i.body.fileId);
  expect(i.status).toBe(201); expect((await put(g, i.body.fileId, content)).status).toBe(200);
  const c = await complete(g, i.body.fileId); expect(c.status).toBe(202); return { fileId: i.body.fileId as string, jobId: c.body.jobId as string };
}
const synthVcf = (a1: string, a2: string, ...flags: string[]) =>
  spawnSync("python", ["-m", "pgx_worker.make_synthetic_vcf", a1, a2, ...flags], { cwd: workerDir, env: { ...process.env, PYTHONPATH: path.join(workerDir, "src") }, encoding: "utf8" }).stdout;
const runWorker = () => spawnSync("python", ["-m", "pgx_worker", "--once"], { cwd: workerDir, env: { ...process.env, PYTHONPATH: path.join(workerDir, "src") }, encoding: "utf8" });

beforeAll(async () => {
  admin = await makeUser("ADMIN"); researcher = await makeUser("RESEARCHER");
  A = await login(app, admin.email); R = await login(app, researcher.email);
  sourceId = (await prisma.dataSource.create({ data: { sourceName: "TESTF", accessionOrStudyId: STUDY, isSynthetic: true } })).id;
  part = await mkParticipant("P1", "GIVEN"); partNoConsent = await mkParticipant("P2", null); partWithdrawn = await mkParticipant("P3", "WITHDRAWN");
  const gene = await prisma.gene.findUniqueOrThrow({ where: { symbol: "CYP2C19" } });
  const site = await prisma.kbVariantSite.findFirstOrThrow({ where: { grch38Position: { not: null }, geneId: gene.id } });
  kbPos = Number(/g\.(\d+)/.exec(site.grch38Position!)![1]);
});
afterAll(async () => {
  const files = await prisma.sequenceFile.findMany({ where: { geneticTestId: { in: testIds } } });
  for (const f of files) for (const k of [`quarantine/${f.id}`, `validated/${f.id}`, `rejected/${f.id}`]) await storage.remove(k);
  const jobs = await prisma.analysisJob.findMany({ where: { OR: fileIds.map((id) => ({ inputRefs: { path: ["fileId"], equals: id } })) }, select: { id: true } });
  await prisma.analysisJob.deleteMany({ where: { id: { in: jobs.map((j) => j.id) } } });
  await prisma.auditLog.deleteMany({ where: { resourceId: { in: [...fileIds, ...testIds, ...jobs.map((j) => j.id)] } } });
  await prisma.sequenceFile.deleteMany({ where: { geneticTestId: { in: testIds } } });
  await prisma.geneticTest.deleteMany({ where: { participant: { studyCode: STUDY } } });
  await prisma.consentRecord.deleteMany({ where: { participant: { studyCode: STUDY } } });
  await prisma.participant.deleteMany({ where: { studyCode: STUDY } });
  await prisma.dataSource.deleteMany({ where: { accessionOrStudyId: STUDY } });
  await prisma.auditLog.deleteMany({ where: { action: { in: ["GENETIC_TEST_CREATE"] }, actorId: admin.id } });
  await cleanup(); await prisma.$disconnect(); await close();
});

describe("upload-init guards", () => {
  it("is limited to staff who may write participant data", async () => {
    const tid = await newTest(part.id);
    expect((await init(R, tid, "a.vcf", "##fileformat=VCFv4.2\n")).status).toBe(403);
    const anon = (await import("supertest")).default.agent(app);
    const { body: c } = await anon.get("/api/v1/auth/csrf");
    expect((await anon.post("/api/v1/files/upload-init").set("x-csrf-token", c.csrfToken).send({})).status).toBe(401);
    expect((await anon.get(`/api/v1/files/${crypto.randomUUID()}/status`)).status).toBe(401);
  });
  it("rejects wrong extension, bad checksum format, oversize, unknown test", async () => {
    const tid = await newTest(part.id);
    expect((await init(A, tid, "a.exe", "x")).status).toBe(400);
    expect((await init(A, tid, "a.vcf", "x", "FASTQ")).status).toBe(400); // .vcf is not a FASTQ extension
    expect((await A.agent.post("/api/v1/files/upload-init").set("x-csrf-token", A.csrf).send({ geneticTestId: tid, fileFormat: "VCF", originalFilename: "a.vcf", fileSizeBytes: 5, sha256: "zz" })).status).toBe(400);
    expect((await A.agent.post("/api/v1/files/upload-init").set("x-csrf-token", A.csrf).send({ geneticTestId: tid, fileFormat: "VCF", originalFilename: "a.vcf", fileSizeBytes: 1024 ** 4, sha256: "a".repeat(64) })).status).toBe(413);
    expect((await init(A, crypto.randomUUID(), "a.vcf", "x")).status).toBe(404);
  });
  it("enforces consent state: none or withdrawn blocks genetic file attachment", async () => {
    expect((await init(A, await newTest(partNoConsent.id), "a.vcf", "##fileformat=VCFv4.2\n")).status).toBe(403);
    expect((await init(A, await newTest(partWithdrawn.id), "a.vcf", "##fileformat=VCFv4.2\n")).status).toBe(403);
    expect(await prisma.auditLog.findFirst({ where: { action: "FILE_UPLOAD_INIT", outcome: "DENIED" } })).not.toBeNull();
  });
  it("stores only a sanitised display name and a server-generated storage key", async () => {
    const tid = await newTest(part.id); const c = "##fileformat=VCFv4.2\n";
    const i = await init(A, tid, "../../etc/pass wd<script>.vcf", c); fileIds.push(i.body.fileId);
    const f = await prisma.sequenceFile.findUniqueOrThrow({ where: { id: i.body.fileId } });
    expect(f.originalFilename).toBe("pass_wd_script_.vcf");
    expect(f.storageObjectKey).toBe(`quarantine/${f.id}`);
    expect(f.uploadStatus).toBe("PENDING");
  });
});

describe("upload content", () => {
  it("rejects wrong content-type, mismatched length and mismatched checksum, and allows a retry", async () => {
    const tid = await newTest(part.id); const c = "##fileformat=VCFv4.2\n";
    const i = await init(A, tid, "a.vcf", c); fileIds.push(i.body.fileId);
    const id = i.body.fileId;
    expect((await A.agent.put(`/api/v1/files/${id}/content`).set("x-csrf-token", A.csrf).set("Content-Type", "text/plain").send(c)).status).toBe(415);
    expect((await put(A, id, c + "extra bytes")).status).toBe(400); // longer than declared
    const bad = await put(A, id, "X".repeat(c.length)); // right length, wrong hash
    expect(bad.status).toBe(422); expect(bad.body.error.code).toBe("CHECKSUM_MISMATCH");
    expect(fs.existsSync(storage.resolve(`quarantine/${id}`))).toBe(false); // bad bytes are not kept
    expect((await prisma.sequenceFile.findUniqueOrThrow({ where: { id } })).uploadStatus).toBe("PENDING");
    expect((await put(A, id, c)).status).toBe(200); // retry with correct bytes
  });
  it("cannot be completed early or uploaded twice; concurrent uploads: one wins", async () => {
    const tid = await newTest(part.id); const c = "##fileformat=VCFv4.2\n";
    const i = await init(A, tid, "a.vcf", c); fileIds.push(i.body.fileId); const id = i.body.fileId;
    expect((await complete(A, id)).status).toBe(409);
    const [x, y] = await Promise.all([put(A, id, c), put(A, id, c)]);
    expect([x.status, y.status].sort()).toEqual([200, 409]);
    expect((await put(A, id, c)).status).toBe(409);
  });
  it("moves a file with the wrong content signature to rejected/ and never queues a job", async () => {
    const tid = await newTest(part.id); const c = "this is not a vcf at all\n";
    const i = await init(A, tid, "a.vcf", c); fileIds.push(i.body.fileId); await put(A, i.body.fileId, c);
    const r = await complete(A, i.body.fileId);
    expect(r.status).toBe(422); expect(r.body.error.code).toBe("CONTENT_SIGNATURE_MISMATCH");
    const f = await prisma.sequenceFile.findUniqueOrThrow({ where: { id: i.body.fileId } });
    expect(f.uploadStatus).toBe("REJECTED"); expect(fs.existsSync(storage.resolve(`rejected/${f.id}`))).toBe(true);
    expect(await prisma.analysisJob.count({ where: { inputRefs: { path: ["fileId"], equals: f.id } } })).toBe(0);
  });
});

describe("end to end with the Python worker", () => {
  it("accepts a good GRCh38 VCF: queued -> VALIDATED, result carries provenance and limitations", async () => {
    const tid = await newTest(part.id, "GRCh38");
    const { fileId, jobId } = await upload(A, tid, "good.vcf", vcf("GRCh38", kbPos));
    expect((await R.agent.get(`/api/v1/files/${fileId}/status`)).body.uploadStatus).toBe("VALIDATING"); // researchers may read status
    const w = runWorker(); expect(w.status, w.stderr).toBe(0);
    const s = await R.agent.get(`/api/v1/files/${fileId}/status`);
    expect(s.body.uploadStatus).toBe("VALIDATED");
    expect(s.body.validation.qc.status).toMatch(/PASSED|LIMITED/);
    expect(s.body.validation.interpretable).toBe(true);
    expect(s.body.validation.referenceGenomeInferred).toBe("GRCh38");
    expect(s.body.validation.limitations.join(" ")).toMatch(/CYP2D6 copy-number/);
    expect(JSON.stringify(s.body)).not.toMatch(/quarantine|validated\/|storage-private/); // no storage paths leak
    const job = await R.agent.get(`/api/v1/genetics/analysis-jobs/${jobId}`);
    expect(job.body.status).toBe("SUCCEEDED"); expect(job.body.pipeline.name).toBe("file-validation"); expect(job.body.referenceDataVersions.kb_sources.length).toBeGreaterThan(0);
    expect(fs.existsSync(storage.resolve(`validated/${fileId}`))).toBe(true); expect(fs.existsSync(storage.resolve(`quarantine/${fileId}`))).toBe(false);
    expect((await prisma.geneticTest.findUniqueOrThrow({ where: { id: tid } })).qualityStatus).toMatch(/PASSED|LIMITED/);
    const g = await R.agent.get(`/api/v1/genetics/participants/${part.id}`);
    expect(g.status).toBe(200); expect(g.body.geneticTests.some((t: any) => t.files.some((f: any) => f.id === fileId && f.uploadStatus === "VALIDATED"))).toBe(true);
  });
  it("rejects a GRCh37 file declared as GRCh38 (build mismatch) and flags the genetic test as failed", async () => {
    const tid = await newTest(part.id, "GRCh38");
    const { fileId } = await upload(A, tid, "wrongbuild.vcf", vcf("GRCh37", kbPos));
    runWorker();
    const s = await A.agent.get(`/api/v1/files/${fileId}/status`);
    expect(s.body.uploadStatus).toBe("REJECTED");
    expect(s.body.validation.qc.errors.map((e: any) => e.code)).toContain("BUILD_MISMATCH");
    expect(s.body.validation.interpretable).toBe(false);
    expect((await prisma.geneticTest.findUniqueOrThrow({ where: { id: tid } })).qualityStatus).toBe("FAILED");
    expect(fs.existsSync(storage.resolve(`rejected/${fileId}`))).toBe(true);
  });
  it("re-runs a job on demand, but not while one is already active, and only for jobs.trigger roles", async () => {
    const tid = await newTest(part.id);
    const { fileId } = await upload(A, tid, "again.vcf", vcf("GRCh38", kbPos)); runWorker();
    expect((await R.agent.post("/api/v1/genetics/analysis-jobs").set("x-csrf-token", R.csrf).send({ fileId, jobType: "FILE_VALIDATE" })).status).toBe(403);
    const bad = (body: object) => A.agent.post("/api/v1/genetics/analysis-jobs").set("x-csrf-token", A.csrf).send({ fileId, ...body });
    expect((await bad({ jobType: "FILE_VALIDATE", missingSitePolicy: "UNKNOWN" })).status).toBe(400); // policy only applies to interpretation
    expect((await bad({ jobType: "VCF_INTERPRET", missingSitePolicy: "GUESS" })).status).toBe(400);
    const r1 = await A.agent.post("/api/v1/genetics/analysis-jobs").set("x-csrf-token", A.csrf).send({ fileId, jobType: "FILE_VALIDATE" });
    expect(r1.status).toBe(202);
    expect((await A.agent.post("/api/v1/genetics/analysis-jobs").set("x-csrf-token", A.csrf).send({ fileId, jobType: "FILE_VALIDATE" })).status).toBe(409);
    runWorker();
    expect((await A.agent.get(`/api/v1/genetics/analysis-jobs/${r1.body.jobId}`)).body.status).toBe("SUCCEEDED");
  });
  it("interprets a validated synthetic VCF end to end (API -> real worker -> API) and never calls CYP2D6", async () => {
    const tid = await newTest(part.id);
    const text = synthVcf("*1", "*2");
    expect(text).toContain("##fileformat=VCFv4.2");
    const { fileId } = await upload(A, tid, "star12.vcf", text); runWorker();
    expect((await A.agent.get(`/api/v1/files/${fileId}/status`)).body.uploadStatus).toBe("VALIDATED");
    expect((await R.agent.post("/api/v1/genetics/analysis-jobs").set("x-csrf-token", R.csrf).send({ fileId, jobType: "VCF_INTERPRET" })).status).toBe(403);
    const r = await A.agent.post("/api/v1/genetics/analysis-jobs").set("x-csrf-token", A.csrf).send({ fileId, jobType: "VCF_INTERPRET" });
    expect(r.status).toBe(202); runWorker();
    const job = (await R.agent.get(`/api/v1/genetics/analysis-jobs/${r.body.jobId}`)).body;
    expect(job.status).toBe("SUCCEEDED"); expect(job.pipeline.name).toBe("vcf-star-allele-interpretation");
    expect(job.results[0].result.genes.CYP2C19.diplotype).toBe("*1/*2");
    const g = (await R.agent.get(`/api/v1/genetics/participants/${part.id}`)).body;
    const interp = g.geneticTests.find((t: any) => t.id === tid).interpretations;
    const c19 = interp.find((i: any) => i.gene.symbol === "CYP2C19"), d6 = interp.find((i: any) => i.gene.symbol === "CYP2D6");
    expect(c19).toMatchObject({ diplotype: "*1/*2", starAllele1: expect.any(String), confidenceStatus: "HIGH", phenotype: "CYP2C19 Intermediate Metabolizer" });
    expect(d6).toMatchObject({ diplotype: null, phenotype: null, confidenceStatus: "UNRESOLVED" });
    expect(d6.limitations).toContain("NO_COPY_NUMBER_EVIDENCE");
  });
  it("refuses interpretation of a file that is not a validated VCF", async () => {
    const tid = await newTest(part.id, "GRCh38");
    const { fileId } = await upload(A, tid, "mismatch.vcf", vcf("GRCh37", kbPos)); runWorker(); // rejected by validation
    const r = await A.agent.post("/api/v1/genetics/analysis-jobs").set("x-csrf-token", A.csrf).send({ fileId, jobType: "VCF_INTERPRET" });
    expect(r.status).toBe(409);
  });
  it("creates genetic tests only for existing participants", async () => {
    const ok = await A.agent.post("/api/v1/genetic-tests").set("x-csrf-token", A.csrf).send({ participantId: part.id, testType: "VCF", referenceGenome: "GRCh38" });
    expect(ok.status).toBe(201); testIds.push(ok.body.id);
    expect((await A.agent.post("/api/v1/genetic-tests").set("x-csrf-token", A.csrf).send({ participantId: crypto.randomUUID(), testType: "VCF" })).status).toBe(404);
    expect((await R.agent.post("/api/v1/genetic-tests").set("x-csrf-token", R.csrf).send({ participantId: part.id, testType: "VCF" })).status).toBe(403);
  });
});
