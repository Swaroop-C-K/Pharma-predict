// Creates the first super admin from environment variables (never from arguments, so the password stays out of shell history).
//   BOOTSTRAP_EMAIL=you@example.org BOOTSTRAP_PASSWORD='...' npm run bootstrap:superadmin -w apps/api
import argon2 from "argon2";
import { prisma } from "../db.js";

const email = process.env.BOOTSTRAP_EMAIL?.toLowerCase().trim();
const password = process.env.BOOTSTRAP_PASSWORD;
const name = process.env.BOOTSTRAP_NAME?.trim() || "Super Admin";
try {
  if (!email || !password) throw new Error("Set BOOTSTRAP_EMAIL and BOOTSTRAP_PASSWORD");
  if (password.length < 12 || !/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/\d/.test(password)) throw new Error("Password needs 12+ characters with upper-case, lower-case and a digit");
  const role = await prisma.role.upsert({ where: { name: "SUPER_ADMIN" }, update: {}, create: { name: "SUPER_ADMIN" } });
  if (await prisma.user.findUnique({ where: { email } })) throw new Error("A user with this email already exists");
  const u = await prisma.user.create({ data: { email, displayName: name, roleId: role.id, passwordHash: await argon2.hash(password, { type: argon2.argon2id }) } });
  await prisma.auditLog.create({ data: { action: "BOOTSTRAP_SUPERADMIN", outcome: "SUCCESS", resourceType: "user", resourceId: u.id } });
  console.log("super admin created");
} catch (e) {
  console.error((e as Error).message);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
