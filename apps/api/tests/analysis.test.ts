import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { prisma } from "../src/db.js";
import { cleanup, login, makeUser } from "./helpers.js";

const workerDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../bioinformatics-worker");
const { app, close } = createApp({ loginRateLimitMax: 1000 });
let A: Awaited<ReturnType<typeof login>>, R: Awaited<ReturnType<typeof login>>;
const jobIds: string[] = [];
const runWorker = () => spawnSync("python", ["-m", "pgx_worker", "--once"], { cwd: workerDir, env: { ...process.env, PYTHONPATH: path.join(workerDir, "src") }, encoding: "utf8" });
const post = (g: any, b: object) => g.agent.post("/api/v1/analysis/stats-jobs").set("x-csrf-token", g.csrf).send(b);

beforeAll(async () => { const a = await makeUser("ADMIN"), r = await makeUser("RESEARCHER"); A = await login(app, a.email); R = await login(app, r.email); });
afterAll(async () => {
  await prisma.auditLog.deleteMany({ where: { resourceId: { in: jobIds } } });
  await prisma.analysisJob.deleteMany({ where: { id: { in: jobIds } } });
  await cleanup(); await prisma.$disconnect(); await close();
});

describe("statistics analyses", () => {
  it("lists only approved genes, medications and endpoints", async () => {
    const o = await R.agent.get("/api/v1/analysis/options");
    expect(o.status).toBe(200); expect(o.body.genes).toEqual(expect.arrayContaining(["CYP2C19", "CYP2D6"]));
    expect(o.body.medications).toContain("clopidogrel"); expect(o.body.endpoints).toContain("RESPONSE_IMPROVED");
  });
  it("serves a cohort overview with denominators, no cell under 5, and the synthetic label", async () => {
    const o = await R.agent.get("/api/v1/analysis/overview");
    expect(o.status).toBe(200);
    expect(o.body.participants.total).toBeGreaterThanOrEqual(300);
    expect(o.body.participants.synthetic + o.body.participants.real).toBe(o.body.participants.total);
    const g = o.body.genes.CYP2C19;
    expect(g.denominator).toBeGreaterThan(0); expect(g.methods).toContain("SYNTHETIC_ASSIGNED");
    for (const x of g.resolved) expect(typeof x.n === "string" ? x.n : x.n >= 5).toBeTruthy();
    expect(o.body.genes.CYP2D6.unresolved).not.toBe(0);
    expect(o.body.medications.clopidogrel.denominator).toBeGreaterThan(0);
    const anon = (await import("supertest")).default.agent(app);
    expect((await anon.get("/api/v1/analysis/overview")).status).toBe(401);
  });
  it("compares the public cohort with gnomAD per CPIC site, with masking and provenance", async () => {
    const r = await R.agent.get("/api/v1/analysis/reference-frequencies?gene=CYP2C19");
    expect(r.status).toBe(200); expect(r.body.cohort.people).toBeGreaterThan(400);
    const site = r.body.sites.find((s: any) => s.rsid === "rs4244285");
    expect(site.gnomad.sas.af).toBeGreaterThan(0.25); expect(site.gnomad.sas.af).toBeLessThan(0.4);
    expect(site.observed.af).toBeGreaterThan(0.25); expect(Math.abs(site.observed.af - site.gnomad.sas.af)).toBeLessThan(0.08); // independent sources agree within sampling noise
    expect(r.body.sources[0].name).toBe("gnomAD");
    for (const s of r.body.sites) if (s.observed && typeof s.observed.ac === "string") expect(s.observed.af).toBeNull();
    expect((await R.agent.get("/api/v1/analysis/reference-frequencies?gene=NOPE")).status).toBe(400);
    expect((await R.agent.get("/api/v1/analysis/reference-frequencies?gene=CYP2C19&extra=1")).status).toBe(400);
  });
  it("serves box-plot distributions by phenotype: consistent whiskers and outliers, no group under 5, validated input", async () => {
    const r = await R.agent.get("/api/v1/analysis/distribution?gene=CYP2C19&medication=clopidogrel&measure=change");
    expect(r.status).toBe(200); expect(r.body.groups.length).toBeGreaterThanOrEqual(2);
    for (const g of r.body.groups) {
      expect(g.n).toBeGreaterThanOrEqual(5);
      expect(g.min).toBeLessThanOrEqual(g.whiskerLow); expect(g.whiskerLow).toBeLessThanOrEqual(g.q1); expect(g.q1).toBeLessThanOrEqual(g.median);
      expect(g.median).toBeLessThanOrEqual(g.q3); expect(g.q3).toBeLessThanOrEqual(g.whiskerHigh); expect(g.whiskerHigh).toBeLessThanOrEqual(g.max);
      for (const o of g.outliers) expect(o < g.whiskerLow || o > g.whiskerHigh).toBe(true);
    }
    expect(r.body.notes.join(" ")).toMatch(/disclosure review/);
    for (const m of ["age", "dose", "adherence", "baseline"]) expect((await R.agent.get(`/api/v1/analysis/distribution?gene=CYP2C19&medication=clopidogrel&measure=${m}`)).status).toBe(200);
    expect((await R.agent.get("/api/v1/analysis/distribution?gene=CYP2C19&medication=clopidogrel&measure=bogus")).status).toBe(400);
    expect((await R.agent.get("/api/v1/analysis/distribution?gene=NOPE")).status).toBe(400);
    expect((await R.agent.get("/api/v1/analysis/distribution?medication=made-up")).status).toBe(400);
    const anon = (await import("supertest")).default.agent(app);
    expect((await anon.get("/api/v1/analysis/distribution")).status).toBe(401);
  });
  it("only jobs.trigger roles can start an analysis, and bad input is refused", async () => {
    const ok = { gene: "CYP2C19", medication: "clopidogrel", endpoint: "RESPONSE_IMPROVED" };
    expect((await post(R, ok)).status).toBe(403);
    expect((await post(A, { ...ok, gene: "CYP3A4" })).status).toBe(400);
    expect((await post(A, { ...ok, medication: "made-up-drug" })).status).toBe(400);
    expect((await post(A, { ...ok, endpoint: "SURVIVAL" })).status).toBe(400);
    expect((await post(A, { ...ok, minCell: 3 })).status).toBe(400); // disclosure floor
    expect((await post(A, { ...ok, extra: 1 })).status).toBe(400);
    const anon = (await import("supertest")).default.agent(app);
    expect((await anon.get("/api/v1/analysis/results")).status).toBe(401);
  });
  it("runs end to end on the seeded synthetic cohort and exposes the full result contract", async () => {
    const r = await post(A, { gene: "CYP2C19", medication: "clopidogrel", endpoint: "RESPONSE_IMPROVED" });
    expect(r.status).toBe(202); jobIds.push(r.body.jobId); runWorker();
    const job = (await R.agent.get(`/api/v1/genetics/analysis-jobs/${r.body.jobId}`)).body;
    expect(job.status).toBe("SUCCEEDED");
    const list = await R.agent.get("/api/v1/analysis/results");
    const item = list.body.data.find((x: any) => x.jobId === r.body.jobId);
    expect(item).toMatchObject({ status: "OK", dataOrigin: "SYNTHETIC", analysis: { gene: "CYP2C19", medication: "clopidogrel", min_cell: 5 } });
    const full = (await R.agent.get(`/api/v1/analysis/results/${item.id}`)).body.result;
    for (const k of ["n", "missingness", "method", "limitations", "provenance", "exclusions", "groups", "contrasts", "omnibus", "model", "multiplicity"]) expect(full).toHaveProperty(k);
    expect(full.n.analysed).toBeGreaterThan(50);
    expect(full.limitations.join(" ")).toMatch(/Associations only/); expect(full.limitations.join(" ")).toMatch(/Synthetic data/);
    expect(full.contrasts.every((c: any) => c.or_ci95.length === 2 && typeof c.p_adjusted_bh === "number")).toBe(true);
    for (const g of full.groups) expect(g.n).toBeGreaterThanOrEqual(5);
    expect((await R.agent.get("/api/v1/analysis/results/not-a-uuid")).status).toBe(404);
  });
  it("reports CYP2D6 with unresolved genotypes as excluded, not guessed", async () => {
    const r = await post(A, { gene: "CYP2D6", medication: "codeine", endpoint: "RESPONSE_IMPROVED" });
    jobIds.push(r.body.jobId); runWorker();
    const item = (await R.agent.get("/api/v1/analysis/results")).body.data.find((x: any) => x.jobId === r.body.jobId);
    const full = (await R.agent.get(`/api/v1/analysis/results/${item.id}`)).body.result;
    const step = full.exclusions.find((s: any) => s.step === "GENOTYPE_NOT_RESOLVED");
    expect(step.n_excluded).toBeGreaterThan(0);
  });
});
