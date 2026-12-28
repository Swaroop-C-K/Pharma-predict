import argon2 from "argon2";
import crypto from "node:crypto";
import request from "supertest";
import { prisma } from "../src/db.js";

export const PW = "CorrectHorse9Battery";
const created: string[] = [];

export async function makeUser(role: "SUPER_ADMIN" | "ADMIN" | "RESEARCHER", opts: { active?: boolean } = {}) {
  const r = await prisma.role.findUniqueOrThrow({ where: { name: role } });
  const email = `test-${crypto.randomUUID()}@pgx.test`;
  const u = await prisma.user.create({
    data: { email, displayName: `Test ${role}`, roleId: r.id, isActive: opts.active ?? true, passwordHash: await argon2.hash(PW, { type: argon2.argon2id }) },
  });
  created.push(u.id);
  return { id: u.id, email };
}
export function trackUser(id: string) { created.push(id); }

export async function cleanup() {
  await prisma.auditLog.deleteMany({ where: { actorId: { in: created } } });
  await prisma.auditLog.deleteMany({ where: { resourceId: { in: created } } });
  await prisma.user.deleteMany({ where: { id: { in: created } } });
}

// Logs in with a persistent cookie jar; returns the agent plus its CSRF token.
export async function login(app: any, email: string, password = PW) {
  const agent = request.agent(app);
  const { body: c } = await agent.get("/api/v1/auth/csrf");
  const res = await agent.post("/api/v1/auth/login").set("x-csrf-token", c.csrfToken).send({ email, password });
  return { agent, res, csrf: (res.body.csrfToken ?? c.csrfToken) as string };
}
