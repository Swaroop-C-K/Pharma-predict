import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { prisma } from "../src/db.js";
import { cleanup, login, makeUser, PW, trackUser } from "./helpers.js";

const { app, close } = createApp({ loginRateLimitMax: 1000 });
let superA: { id: string; email: string }, admin: { id: string; email: string }, researcher: { id: string; email: string };

beforeAll(async () => {
  superA = await makeUser("SUPER_ADMIN"); admin = await makeUser("ADMIN"); researcher = await makeUser("RESEARCHER");
});
afterAll(async () => { await cleanup(); await prisma.$disconnect(); await close(); });

describe("authentication", () => {
  it("rejects login without a CSRF token", async () => {
    const res = await request(app).post("/api/v1/auth/login").send({ email: admin.email, password: PW });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("CSRF_INVALID");
  });
  it("rejects bad credentials with a generic message and audits it", async () => {
    const { res } = await login(app, admin.email, "wrong-password-123");
    expect(res.status).toBe(401);
    expect(res.body.error.message).toBe("Invalid email or password");
    const unknown = await login(app, "nobody@pgx.test", "whatever12345");
    expect(unknown.res.status).toBe(401);
    expect(unknown.res.body.error.message).toBe(res.body.error.message); // no user enumeration
    const log = await prisma.auditLog.findFirst({ where: { actorId: admin.id, action: "LOGIN", outcome: "FAILURE" } });
    expect(log).not.toBeNull();
  });
  it("logs in, returns /me with permissions, never a password hash", async () => {
    const { agent, res } = await login(app, admin.email);
    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).not.toMatch(/hash|\$argon2/i);
    const me = await agent.get("/api/v1/auth/me");
    expect(me.status).toBe(200);
    expect(me.body.user.role).toBe("ADMIN");
    expect(me.body.permissions).toContain("submissions.review");
    expect(me.body.permissions).not.toContain("users.manage");
  });
  it("sets an HttpOnly, SameSite cookie", async () => {
    const { res } = await login(app, admin.email);
    const cookie = (res.headers["set-cookie"] as unknown as string[]).find((c) => c.startsWith("pgx.sid"))!;
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
  });
  it("requires auth for /me and admin routes", async () => {
    expect((await request(app).get("/api/v1/auth/me")).status).toBe(401);
    expect((await request(app).get("/api/v1/admin/users")).status).toBe(401);
  });
  it("logout destroys the session", async () => {
    const { agent, csrf } = await login(app, admin.email);
    expect((await agent.post("/api/v1/auth/logout").set("x-csrf-token", csrf)).status).toBe(204);
    expect((await agent.get("/api/v1/auth/me")).status).toBe(401);
  });
  it("does not accept a state-changing call with someone else's CSRF token", async () => {
    const a = await login(app, admin.email);
    const b = await login(app, researcher.email);
    const res = await a.agent.post("/api/v1/auth/logout").set("x-csrf-token", b.csrf);
    expect(res.status).toBe(403);
  });
});

describe("authorization / role escalation", () => {
  it("ADMIN and RESEARCHER cannot manage users (direct API call)", async () => {
    for (const u of [admin, researcher]) {
      const { agent, csrf } = await login(app, u.email);
      expect((await agent.get("/api/v1/admin/users")).status).toBe(403);
      const create = await agent.post("/api/v1/admin/users").set("x-csrf-token", csrf)
        .send({ email: "x@pgx.test", displayName: "X", role: "SUPER_ADMIN", password: PW });
      expect(create.status).toBe(403);
      expect((await agent.patch(`/api/v1/admin/users/${u.id}`).set("x-csrf-token", csrf).send({ role: "SUPER_ADMIN" })).status).toBe(403);
    }
    const stillAdmin = await prisma.user.findUniqueOrThrow({ where: { id: admin.id }, include: { role: true } });
    expect(stillAdmin.role.name).toBe("ADMIN");
  });
  it("RESEARCHER cannot read the audit log; ADMIN can", async () => {
    const r = await login(app, researcher.email);
    expect((await r.agent.get("/api/v1/admin/audit-logs")).status).toBe(403);
    const a = await login(app, admin.email);
    expect((await a.agent.get("/api/v1/admin/audit-logs")).status).toBe(200);
  });
  it("denied access is itself audited", async () => {
    const { agent } = await login(app, researcher.email);
    await agent.get("/api/v1/admin/users");
    const log = await prisma.auditLog.findFirst({ where: { actorId: researcher.id, action: "ACCESS_DENIED" } });
    expect(log?.outcome).toBe("DENIED");
  });
  it("only SUPER_ADMIN can read system health", async () => {
    expect((await (await login(app, admin.email)).agent.get("/api/v1/admin/system/health")).status).toBe(403);
    const s = await (await login(app, superA.email)).agent.get("/api/v1/admin/system/health");
    expect(s.status).toBe(200);
    expect(s.body.database).toBe("ok");
  });
});

describe("staff management (SUPER_ADMIN)", () => {
  it("creates a user, validates input, rejects duplicates, audits without secrets", async () => {
    const { agent, csrf } = await login(app, superA.email);
    const email = `new-${Date.now()}@pgx.test`;
    const ok = await agent.post("/api/v1/admin/users").set("x-csrf-token", csrf).send({ email: email.toUpperCase(), displayName: "New", role: "RESEARCHER", password: PW });
    expect(ok.status).toBe(201);
    trackUser(ok.body.id);
    expect(ok.body.email).toBe(email); // normalised to lower-case
    expect(ok.body.passwordHash).toBeUndefined();
    expect((await agent.post("/api/v1/admin/users").set("x-csrf-token", csrf).send({ email, displayName: "Dup", role: "ADMIN", password: PW })).status).toBe(409);
    const weak = await agent.post("/api/v1/admin/users").set("x-csrf-token", csrf).send({ email: `w-${Date.now()}@pgx.test`, displayName: "W", role: "ADMIN", password: "short" });
    expect(weak.status).toBe(400);
    expect(weak.body.error.code).toBe("VALIDATION_ERROR");
    const badRole = await agent.post("/api/v1/admin/users").set("x-csrf-token", csrf).send({ email: `r-${Date.now()}@pgx.test`, displayName: "R", role: "ROOT", password: PW });
    expect(badRole.status).toBe(400);
    const log = await prisma.auditLog.findFirst({ where: { action: "USER_CREATE", resourceId: ok.body.id } });
    expect(log).not.toBeNull();
    expect(JSON.stringify(log!.metadata)).not.toMatch(/password|hash/i);
  });
  it("lists users with pagination and bounds", async () => {
    const { agent } = await login(app, superA.email);
    const res = await agent.get("/api/v1/admin/users?page=1&pageSize=2");
    expect(res.status).toBe(200);
    expect(res.body.data.length).toBeLessThanOrEqual(2);
    expect(res.body.total).toBeGreaterThanOrEqual(3);
    expect(JSON.stringify(res.body)).not.toMatch(/password_?hash|\$argon2/i);
    expect((await agent.get("/api/v1/admin/users?pageSize=5000")).status).toBe(400);
  });
  it("blocks self-deactivation and self-demotion", async () => {
    const { agent, csrf } = await login(app, superA.email);
    expect((await agent.patch(`/api/v1/admin/users/${superA.id}`).set("x-csrf-token", csrf).send({ isActive: false })).status).toBe(403);
    expect((await agent.patch(`/api/v1/admin/users/${superA.id}`).set("x-csrf-token", csrf).send({ role: "ADMIN" })).status).toBe(403);
  });
  it("ignores unknown fields (no mass assignment)", async () => {
    const { agent, csrf } = await login(app, superA.email);
    const res = await agent.patch(`/api/v1/admin/users/${researcher.id}`).set("x-csrf-token", csrf).send({ passwordHash: "x", roleId: "y" });
    expect(res.status).toBe(400);
  });
  it("deactivating a user kills their existing session immediately", async () => {
    const victim = await makeUser("ADMIN");
    const v = await login(app, victim.email);
    expect((await v.agent.get("/api/v1/auth/me")).status).toBe(200);
    const s = await login(app, superA.email);
    const off = await s.agent.patch(`/api/v1/admin/users/${victim.id}`).set("x-csrf-token", s.csrf).send({ isActive: false });
    expect(off.status).toBe(200);
    expect((await v.agent.get("/api/v1/auth/me")).status).toBe(401);
    expect((await login(app, victim.email)).res.status).toBe(401);
  });
  it("role change takes effect on the next request", async () => {
    const target = await makeUser("ADMIN");
    const t = await login(app, target.email);
    expect((await t.agent.get("/api/v1/admin/audit-logs")).status).toBe(200);
    const s = await login(app, superA.email);
    await s.agent.patch(`/api/v1/admin/users/${target.id}`).set("x-csrf-token", s.csrf).send({ role: "RESEARCHER" });
    expect((await t.agent.get("/api/v1/admin/audit-logs")).status).toBe(403);
  });
});

describe("hardening", () => {
  it("returns uniform error JSON with a correlation id and no stack traces", async () => {
    const res = await request(app).get("/api/v1/nope");
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("NOT_FOUND");
    expect(res.body.error.correlationId).toBeTruthy();
    expect(res.headers["x-correlation-id"]).toBe(res.body.error.correlationId);
    expect(res.headers["x-powered-by"]).toBeUndefined();
    const bad = await request(app).post("/api/v1/auth/login").set("Content-Type", "application/json").send("{bad json");
    expect(bad.status).toBe(400);
    expect(JSON.stringify(bad.body)).not.toMatch(/at .*\.ts|node_modules/);
  });
  it("rate limits login attempts", async () => {
    const limited = createApp({ loginRateLimitMax: 3 });
    const agent = request.agent(limited.app);
    const { body } = await agent.get("/api/v1/auth/csrf");
    const codes: number[] = [];
    for (let i = 0; i < 5; i++) codes.push((await agent.post("/api/v1/auth/login").set("x-csrf-token", body.csrfToken).send({ email: "rl@pgx.test", password: "nope-nope-nope" })).status);
    expect(codes).toEqual([401, 401, 401, 429, 429]);
    await limited.close();
  });
});
