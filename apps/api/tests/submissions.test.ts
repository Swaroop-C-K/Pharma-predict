import crypto from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { prisma } from "../src/db.js";
import { hooks } from "../src/modules/submissions/submission.service.js";
import { cleanup, login, makeUser } from "./helpers.js";

const RUN = crypto.randomUUID().slice(0, 8).toUpperCase();
const STUDY = `TEST-${RUN}`;
const DISEASE = `Test disease ${RUN}`;
const DRUG = `testdrug${RUN.toLowerCase()}`;
const { app, close } = createApp({ loginRateLimitMax: 1000, submissionRateLimitMax: 1000, captcha: async (t) => t === "good" });
const refs: string[] = [];
let n = 0;
let admin: { id: string; email: string }, researcher: { id: string; email: string };

const body = (over: any = {}) => ({
  collectorCode: "DEMO-COLLECTOR", captchaToken: "good", dataOrigin: "SYNTHETIC",
  participant: { studyCode: STUDY, participantCode: `P${String(++n).padStart(4, "0")}`, ageAtCollection: 54, sexRecorded: "F", region: "South India", dietCategory: "Vegetarian" },
  diagnosis: { diseaseName: DISEASE, baselineSeverity: 21, severityScale: "synthetic 0-30" },
  treatment: { medicationName: DRUG, doseValue: 75, doseUnit: "mg", route: "oral", frequency: "daily", startDate: "2026-01-10", adherenceMeasure: 0.9, adherenceMethod: "pill count" },
  response: { assessmentDate: "2026-03-10", baselineMeasure: 21, followupMeasure: 12, scaleName: "synthetic 0-30", responseCategory: "IMPROVED", adverseEffects: [] },
  genetics: { testType: "VCF", referenceGenome: "GRCh38", laboratoryOrDataset: "SYNTHETIC" },
  consent: { version: "SYNTHETIC-1.0", confirmed: true, collectorAuthorized: true },
  ...over,
});

async function anon() { const a = request.agent(app); const { body: c } = await a.get("/api/v1/auth/csrf"); return { a, csrf: c.csrfToken as string }; }
async function submit(b: any) {
  const { a, csrf } = await anon();
  const res = await a.post("/api/v1/submissions").set("x-csrf-token", csrf).send(b);
  if (res.status === 201) refs.push(res.body.reference);
  return res;
}
const bySubRef = (ref: string) => prisma.submission.findUniqueOrThrow({ where: { submissionReference: ref } });

beforeAll(async () => {
  await prisma.disease.create({ data: { diseaseName: DISEASE } });
  await prisma.medication.create({ data: { drugName: DRUG, drugClass: "test" } });
  admin = await makeUser("ADMIN"); researcher = await makeUser("RESEARCHER");
});
afterEach(() => { hooks.beforeApproveItem = undefined; });
afterAll(async () => {
  const subs = await prisma.submission.findMany({ where: { OR: [{ submissionReference: { in: refs } }, { payload: { path: ["studyCode"], equals: STUDY } }] }, select: { id: true } });
  const subIds = subs.map((s) => s.id);
  const parts = await prisma.participant.findMany({ where: { studyCode: STUDY }, select: { id: true } });
  await prisma.auditLog.deleteMany({ where: { resourceId: { in: subIds } } });
  await prisma.consentRecord.deleteMany({ where: { OR: [{ participantId: { in: parts.map((p) => p.id) } }, { submissionId: { in: subIds } }] } });
  await prisma.participant.deleteMany({ where: { studyCode: STUDY } });
  await prisma.dataSource.deleteMany({ where: { accessionOrStudyId: STUDY } });
  await prisma.submission.deleteMany({ where: { id: { in: subIds } } });
  await prisma.auditLog.deleteMany({ where: { action: "SUBMISSION_BULK_APPROVE", actorId: admin.id } });
  await prisma.medication.deleteMany({ where: { drugName: DRUG } });
  await prisma.disease.deleteMany({ where: { diseaseName: DISEASE } });
  await cleanup(); await prisma.$disconnect(); await close();
});

describe("public intake", () => {
  it("requires the CSRF form token", async () => {
    expect((await request(app).post("/api/v1/submissions").send(body())).status).toBe(403);
  });
  it("rejects a failed CAPTCHA", async () => {
    const r = await submit(body({ captchaToken: "bad" }));
    expect(r.status).toBe(400); expect(r.body.error.code).toBe("CAPTCHA_FAILED");
  });
  it("rejects unknown collector codes", async () => {
    expect((await submit(body({ collectorCode: "NOPE" }))).status).toBe(403);
  });
  it("rejects direct identifiers (name, DOB) instead of storing them", async () => {
    const b = body(); (b.participant as any).name = "Jane Doe"; (b.participant as any).dateOfBirth = "1980-01-01";
    const r = await submit(b);
    expect(r.status).toBe(400);
    expect(JSON.stringify(r.body)).not.toContain("Jane");
  });
  it("rejects real human data while ALLOW_REAL_DATA=false (stored as failed, cannot be approved)", async () => {
    const r = await submit(body({ dataOrigin: "REAL" }));
    expect(r.status).toBe(201);
    const s = await bySubRef(r.body.reference);
    expect(s.status).toBe("VALIDATION_FAILED");
    expect((s.validationSummary as any).errors.map((e: any) => e.code)).toContain("REAL_DATA_DISABLED");
  });
  it("enforces structural rules: dose needs a unit, bad dates, consent must be true", async () => {
    const b1 = body(); delete (b1.treatment as any).doseUnit;
    expect((await submit(b1)).status).toBe(400);
    expect((await submit(body({ response: { ...body().response, assessmentDate: "2999-01-01" } }))).status).toBe(400);
    expect((await submit(body({ consent: { version: "SYNTHETIC-1.0", confirmed: false, collectorAuthorized: true } }))).status).toBe(400);
  });
  it("accepts a valid submission, stages it as PENDING and reveals nothing but the reference", async () => {
    const r = await submit(body());
    expect(r.status).toBe(201);
    expect(Object.keys(r.body).sort()).toEqual(["message", "reference", "status"]);
    expect(r.body.status).toBe("RECEIVED");
    const s = await bySubRef(r.body.reference);
    expect(s.status).toBe("PENDING");
    expect(JSON.stringify(s.payload)).not.toContain("good"); // CAPTCHA token not stored
    expect(JSON.stringify(s.payload)).not.toContain("DEMO-COLLECTOR");
    expect(s.retainUntil).not.toBeNull();
    expect(await prisma.participant.count({ where: { studyCode: STUDY } })).toBe(0); // staging only
  });
  it("flags unknown medication / unapproved consent version as VALIDATION_FAILED", async () => {
    const m = await bySubRef((await submit(body({ treatment: { ...body().treatment, medicationName: "notadrug" } }))).body.reference);
    expect(m.status).toBe("VALIDATION_FAILED");
    const c = await bySubRef((await submit(body({ consent: { version: "OLD-0.1", confirmed: true, collectorAuthorized: true } }))).body.reference);
    expect(c.status).toBe("VALIDATION_FAILED");
    expect((c.validationSummary as any).errors[0].code).toBe("CONSENT_VERSION_NOT_APPROVED");
  });
  it("rate limits the public endpoint", async () => {
    const lim = createApp({ submissionRateLimitMax: 2, captcha: async () => false });
    const a = request.agent(lim.app); const { body: c } = await a.get("/api/v1/auth/csrf");
    const codes: number[] = [];
    for (let i = 0; i < 4; i++) codes.push((await a.post("/api/v1/submissions").set("x-csrf-token", c.csrfToken).send(body())).status);
    expect(codes).toEqual([400, 400, 429, 429]);
    await lim.close();
  });
});

describe("duplicates", () => {
  it("holds a later submission with the same participant code, without telling the submitter", async () => {
    const first = body(); const code = first.participant.participantCode;
    const r1 = await submit(first);
    const r2 = await submit(body({ participant: { ...first.participant, participantCode: code } }));
    expect(r2.status).toBe(201);
    expect(r2.body).toEqual({ reference: r2.body.reference, status: "RECEIVED", message: r1.body.message }); // same shape
    expect((await bySubRef(r1.body.reference)).status).toBe("PENDING");
    expect((await bySubRef(r2.body.reference)).status).toBe("DUPLICATE_REVIEW");
  });
});

describe("admin review", () => {
  it("requires auth and the submissions.review permission", async () => {
    const r = await submit(body());
    const { a, csrf } = await anon();
    expect((await a.get("/api/v1/admin/submissions")).status).toBe(401);
    const res = await login(app, researcher.email);
    expect((await res.agent.get("/api/v1/admin/submissions")).status).toBe(403);
    const id = (await bySubRef(r.body.reference)).id;
    expect((await res.agent.post(`/api/v1/admin/submissions/${id}/approve`).set("x-csrf-token", res.csrf)).status).toBe(403);
    expect((await bySubRef(r.body.reference)).status).toBe("PENDING");
    void csrf;
  });
  it("lists with status counts and shows detail", async () => {
    const { agent } = await login(app, admin.email);
    const list = await agent.get("/api/v1/admin/submissions?status=PENDING&pageSize=5");
    expect(list.status).toBe(200);
    expect(list.body.data.every((s: any) => s.status === "PENDING")).toBe(true);
    expect(list.body.counts.PENDING).toBeGreaterThan(0);
    const detail = await agent.get(`/api/v1/admin/submissions/${list.body.data[0].id}`);
    expect(detail.status).toBe(200);
    expect(detail.body.validationSummary).toBeTruthy();
    expect((await agent.get("/api/v1/admin/submissions/not-a-uuid")).status).toBe(400);
  });
  it("approves into the normalised tables, redacts staging, audits, and blocks a second approval", async () => {
    const r = await submit(body()); const s = await bySubRef(r.body.reference);
    const { agent, csrf } = await login(app, admin.email);
    const ok = await agent.post(`/api/v1/admin/submissions/${s.id}/approve`).set("x-csrf-token", csrf);
    expect(ok.status).toBe(200);
    const p = await prisma.participant.findUniqueOrThrow({ where: { id: ok.body.participantId },
      include: { treatments: { include: { responses: true } }, diagnoses: true, geneticTests: true, consents: true, dataSource: true } });
    expect(p.isSynthetic).toBe(true); expect(p.dataSource.isSynthetic).toBe(true);
    expect(p.treatments).toHaveLength(1); expect(p.treatments[0].responses[0].responseCategory).toBe("IMPROVED");
    expect(p.treatments[0].responses[0].adverseEffects).toEqual([]);
    expect(p.geneticTests[0].qualityStatus).toBe("PENDING");
    expect(p.consents[0].consentStatus).toBe("GIVEN");
    const after = await bySubRef(r.body.reference);
    expect(after.status).toBe("APPROVED"); expect(after.reviewedById).toBe(admin.id);
    expect((after.payload as any).redacted).toBe(true); expect(JSON.stringify(after.payload)).not.toContain("Vegetarian");
    expect(await prisma.auditLog.findFirst({ where: { action: "SUBMISSION_APPROVE", resourceId: s.id, actorId: admin.id } })).not.toBeNull();
    expect((await agent.post(`/api/v1/admin/submissions/${s.id}/approve`).set("x-csrf-token", csrf)).status).toBe(409);
    const parts = await agent.get(`/api/v1/participants?studyCode=${STUDY}`);
    expect(parts.body.data.find((x: any) => x.id === p.id).counts.treatments).toBe(1);
  });
  it("keeps adverse effects 'not assessed' as null, not as an empty list", async () => {
    const r = await submit(body({ response: { ...body().response, adverseEffects: undefined } }));
    const { agent, csrf } = await login(app, admin.email);
    const ok = await agent.post(`/api/v1/admin/submissions/${(await bySubRef(r.body.reference)).id}/approve`).set("x-csrf-token", csrf);
    const resp = await prisma.therapeuticResponse.findFirstOrThrow({ where: { treatment: { participantId: ok.body.participantId } } });
    expect(resp.adverseEffects).toBeNull();
  });
  it("re-validates at approval: invalid records are refused and stay in staging until fixed", async () => {
    const drug2 = `late${RUN.toLowerCase()}`;
    const r = await submit(body({ treatment: { ...body().treatment, medicationName: drug2 } }));
    const s = await bySubRef(r.body.reference);
    expect(s.status).toBe("VALIDATION_FAILED");
    const { agent, csrf } = await login(app, admin.email);
    const blocked = await agent.post(`/api/v1/admin/submissions/${s.id}/approve`).set("x-csrf-token", csrf);
    expect(blocked.status).toBe(422);
    expect(blocked.body.error.details.errors[0].code).toBe("UNKNOWN_MEDICATION");
    expect((await bySubRef(r.body.reference)).status).toBe("VALIDATION_FAILED");
    expect(await prisma.participant.count({ where: { studyCode: STUDY, participantCode: (s.payload as any).participant.participantCode } })).toBe(0);
    await prisma.medication.create({ data: { drugName: drug2 } }); // curator adds the drug
    expect((await agent.post(`/api/v1/admin/submissions/${s.id}/approve`).set("x-csrf-token", csrf)).status).toBe(200);
    await prisma.treatmentRecord.deleteMany({ where: { medication: { drugName: drug2 } } });
    await prisma.medication.deleteMany({ where: { drugName: drug2 } });
  });
  it("cannot approve a duplicate of an already-approved participant", async () => {
    const first = body(); const r1 = await submit(first);
    const { agent, csrf } = await login(app, admin.email);
    await agent.post(`/api/v1/admin/submissions/${(await bySubRef(r1.body.reference)).id}/approve`).set("x-csrf-token", csrf);
    const r2 = await submit(body({ participant: first.participant }));
    const dup = await bySubRef(r2.body.reference);
    expect(dup.status).toBe("DUPLICATE_REVIEW");
    const res = await agent.post(`/api/v1/admin/submissions/${dup.id}/approve`).set("x-csrf-token", csrf);
    expect(res.status).toBe(422); expect(res.body.error.details.duplicate.kind).toBe("EXISTING_PARTICIPANT");
    expect(await prisma.participant.count({ where: { studyCode: STUDY, participantCode: first.participant.participantCode } })).toBe(1);
  });
  it("two reviewers approving at once: exactly one wins", async () => {
    const r = await submit(body()); const id = (await bySubRef(r.body.reference)).id;
    const a = await login(app, admin.email); const b = await login(app, admin.email);
    const [x, y] = await Promise.all([
      a.agent.post(`/api/v1/admin/submissions/${id}/approve`).set("x-csrf-token", a.csrf),
      b.agent.post(`/api/v1/admin/submissions/${id}/approve`).set("x-csrf-token", b.csrf),
    ]);
    expect([x.status, y.status].sort()).toEqual([200, 409]);
  });
  it("rejects with a mandatory reason and never reaches the research tables", async () => {
    const r = await submit(body()); const s = await bySubRef(r.body.reference);
    const { agent, csrf } = await login(app, admin.email);
    expect((await agent.post(`/api/v1/admin/submissions/${s.id}/reject`).set("x-csrf-token", csrf).send({})).status).toBe(400);
    expect((await agent.post(`/api/v1/admin/submissions/${s.id}/reject`).set("x-csrf-token", csrf).send({ reason: "Consent form unreadable" })).status).toBe(200);
    const after = await bySubRef(r.body.reference);
    expect(after.status).toBe("REJECTED"); expect(after.rejectionReason).toBe("Consent form unreadable");
    expect(await prisma.participant.count({ where: { studyCode: STUDY, participantCode: (s.payload as any).participant.participantCode } })).toBe(0);
    expect((await agent.post(`/api/v1/admin/submissions/${s.id}/approve`).set("x-csrf-token", csrf)).status).toBe(409);
    expect((await agent.post(`/api/v1/admin/submissions/${s.id}/reject`).set("x-csrf-token", csrf).send({ reason: "again" })).status).toBe(409);
  });
});

describe("bulk approval", () => {
  it("previews, separates valid / invalid / duplicate, and commits only the valid ones", async () => {
    const ok1 = await submit(body()); const ok2 = await submit(body());
    const bad = await submit(body({ treatment: { ...body().treatment, medicationName: "nosuchdrug" } }));
    const dupSrc = body(); const dupA = await submit(dupSrc); const dupB = await submit(body({ participant: dupSrc.participant }));
    const ids = await Promise.all([ok1, ok2, bad, dupA, dupB].map(async (r) => (await bySubRef(r.body.reference)).id));
    const { agent, csrf } = await login(app, admin.email);

    const preview = await agent.post("/api/v1/admin/submissions/bulk-approve").set("x-csrf-token", csrf).send({ ids });
    expect(preview.status).toBe(200); expect(preview.body.committed).toBe(false);
    expect(preview.body.counts).toEqual({ valid: 3, invalid: 1, duplicate: 1, not_eligible: 0 });
    const okCodes = await Promise.all([ok1, ok2].map(async (r) => ((await bySubRef(r.body.reference)).payload as any).participant.participantCode));
    expect(await prisma.participant.count({ where: { studyCode: STUDY, participantCode: { in: okCodes } } })).toBe(0); // preview created nothing
    expect((await bySubRef(ok1.body.reference)).status).toBe("PENDING"); // preview wrote nothing

    const done = await agent.post("/api/v1/admin/submissions/bulk-approve").set("x-csrf-token", csrf).send({ ids, confirm: true });
    expect(done.status).toBe(200); expect(done.body.approvedCount).toBe(3);
    expect((await bySubRef(ok1.body.reference)).status).toBe("APPROVED");
    expect((await bySubRef(ok2.body.reference)).status).toBe("APPROVED");
    expect((await bySubRef(dupA.body.reference)).status).toBe("APPROVED");
    expect((await bySubRef(bad.body.reference)).status).toBe("VALIDATION_FAILED"); // stays in staging
    expect((await bySubRef(dupB.body.reference)).status).toBe("DUPLICATE_REVIEW");
    const summary = await prisma.auditLog.findFirst({ where: { action: "SUBMISSION_BULK_APPROVE", actorId: admin.id, outcome: "SUCCESS" }, orderBy: { createdAt: "desc" } });
    expect((summary!.metadata as any).approved).toBe(3);
  });
  it("rolls back everything if one item fails mid-commit", async () => {
    const a = await submit(body()); const b = await submit(body());
    const ids = [(await bySubRef(a.body.reference)).id, (await bySubRef(b.body.reference)).id];
    const codes = [a, b].map(async (r) => (await bySubRef(r.body.reference)).payload as any);
    const pcodes = (await Promise.all(codes)).map((p) => p.participant.participantCode);
    hooks.beforeApproveItem = (i) => { if (i === 1) throw new Error("simulated failure"); };
    const { agent, csrf } = await login(app, admin.email);
    const res = await agent.post("/api/v1/admin/submissions/bulk-approve").set("x-csrf-token", csrf).send({ ids, confirm: true });
    expect(res.status).toBe(500);
    expect((await bySubRef(a.body.reference)).status).toBe("PENDING");
    expect((await bySubRef(b.body.reference)).status).toBe("PENDING");
    expect(await prisma.participant.count({ where: { studyCode: STUDY, participantCode: { in: pcodes } } })).toBe(0);
  });
  it("is forbidden for researchers, validates input, and skips non-pending records", async () => {
    const r = await login(app, researcher.email);
    expect((await r.agent.post("/api/v1/admin/submissions/bulk-approve").set("x-csrf-token", r.csrf).send({ ids: [crypto.randomUUID()] })).status).toBe(403);
    const { agent, csrf } = await login(app, admin.email);
    expect((await agent.post("/api/v1/admin/submissions/bulk-approve").set("x-csrf-token", csrf).send({ ids: [] })).status).toBe(400);
    expect((await agent.post("/api/v1/admin/submissions/bulk-approve").set("x-csrf-token", csrf).send({ ids: ["x"] })).status).toBe(400);
    const rej = await submit(body()); const id = (await bySubRef(rej.body.reference)).id;
    await agent.post(`/api/v1/admin/submissions/${id}/reject`).set("x-csrf-token", csrf).send({ reason: "not eligible" });
    const p = await agent.post("/api/v1/admin/submissions/bulk-approve").set("x-csrf-token", csrf).send({ ids: [id], confirm: true });
    expect(p.body.counts.not_eligible).toBe(1); expect(p.body.approvedCount).toBe(0);
  });
});
