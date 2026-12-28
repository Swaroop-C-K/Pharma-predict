import crypto from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { prisma } from "../src/db.js";
import { purgeStaging } from "../src/scripts/purge-staging.js";
import { cleanup, login, makeUser } from "./helpers.js";

const { app, close } = createApp({ loginRateLimitMax: 1000 });
const REF = `SUB-TESTOPS-${crypto.randomUUID().slice(0, 6)}`;
const made: string[] = [], vocabDiseases: string[] = [], vocabMeds: string[] = [];
let S: Awaited<ReturnType<typeof login>>, A: Awaited<ReturnType<typeof login>>, superId: string;
const patch = (g: any, id: string, b: object) => g.agent.patch(`/api/v1/admin/users/${id}`).set("x-csrf-token", g.csrf).send(b);

beforeAll(async () => { const s = await makeUser("SUPER_ADMIN"), a = await makeUser("ADMIN"); superId = s.id; S = await login(app, s.email); A = await login(app, a.email); });
afterAll(async () => {
  await prisma.submission.deleteMany({ where: { submissionReference: { startsWith: REF } } });
  await prisma.auditLog.deleteMany({ where: { OR: [{ resourceId: { in: [...vocabDiseases, ...vocabMeds] } }, { action: "STAGING_PURGE" }] } });
  await prisma.disease.deleteMany({ where: { id: { in: vocabDiseases } } }); await prisma.medication.deleteMany({ where: { id: { in: vocabMeds } } });
  await cleanup(); await prisma.$disconnect(); await close();
});

describe("super admin safeguards", () => {
  // The "last active super admin" check is a second line of defence: through the API the caller is always another active super admin,
  // and self-demotion is refused first. These tests pin the reachable behaviour.
  it("refuses self-demotion and self-deactivation", async () => {
    expect((await patch(S, superId, { role: "ADMIN" })).status).toBe(403);
    expect((await patch(S, superId, { isActive: false })).status).toBe(403);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: superId }, include: { role: true } })).role.name).toBe("SUPER_ADMIN");
  });
  it("allows demoting another super admin while the caller remains, and a deactivated caller loses access at once", async () => {
    const other = await makeUser("SUPER_ADMIN");
    expect((await patch(S, other.id, { role: "ADMIN" })).status).toBe(200);
    const victim = await makeUser("SUPER_ADMIN"); const V = await login(app, victim.email);
    expect((await patch(S, victim.id, { isActive: false })).status).toBe(200);
    expect((await patch(V, other.id, { role: "RESEARCHER" })).status).toBe(401);
  });
});

describe("vocabulary", () => {
  const body = { diseaseName: `Test disease ${crypto.randomUUID().slice(0, 6)}`, approvalReference: "OWNER-2026-01" };
  it("is limited to super admins, needs an approval reference, and is audited", async () => {
    expect((await A.agent.post("/api/v1/admin/vocabulary/diseases").set("x-csrf-token", A.csrf).send(body)).status).toBe(403);
    expect((await S.agent.post("/api/v1/admin/vocabulary/diseases").set("x-csrf-token", S.csrf).send({ diseaseName: "No reference" })).status).toBe(400);
    const ok = await S.agent.post("/api/v1/admin/vocabulary/diseases").set("x-csrf-token", S.csrf).send(body);
    expect(ok.status).toBe(201); vocabDiseases.push(ok.body.id);
    expect((await S.agent.post("/api/v1/admin/vocabulary/diseases").set("x-csrf-token", S.csrf).send(body)).status).toBe(409);
    expect(await prisma.auditLog.count({ where: { action: "VOCABULARY_ADD", resourceId: ok.body.id } })).toBe(1);
    const m = await S.agent.post("/api/v1/admin/vocabulary/medications").set("x-csrf-token", S.csrf).send({ drugName: `testdrug-${crypto.randomUUID().slice(0, 6)}`, approvalReference: "OWNER-2026-01" });
    expect(m.status).toBe(201); vocabMeds.push(m.body.id);
  });
});

describe("staging purge", () => {
  it("deletes only expired REJECTED records, reports open ones, and is a dry run unless confirmed", async () => {
    const past = new Date(Date.now() - 86400000), future = new Date(Date.now() + 86400000);
    const mk = (suffix: string, status: string, retainUntil: Date) => prisma.submission.create({ data: { submissionReference: `${REF}-${suffix}`, payload: { redacted: true }, status, retainUntil } }).then((s) => { made.push(s.id); return s; });
    const oldRej = await mk("A", "REJECTED", past), newRej = await mk("B", "REJECTED", future), oldPending = await mk("C", "PENDING", past), oldApproved = await mk("D", "APPROVED", past);
    const dry = await purgeStaging(new Date(), false);
    expect(dry.dryRun).toBe(true); expect(dry.deleted).toBe(0); expect(dry.expiredRejected).toBeGreaterThanOrEqual(1);
    expect(await prisma.submission.count({ where: { id: oldRej.id } })).toBe(1);
    const real = await purgeStaging(new Date(), true);
    expect(real.deleted).toBe(real.expiredRejected); expect(real.openPastRetention).toBeGreaterThanOrEqual(1);
    expect(await prisma.submission.count({ where: { id: oldRej.id } })).toBe(0);
    for (const s of [newRej, oldPending, oldApproved]) expect(await prisma.submission.count({ where: { id: s.id } })).toBe(1);
  });
});
