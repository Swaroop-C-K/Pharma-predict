import { Router } from "express";
import argon2 from "argon2";
import { z } from "zod";
import { prisma } from "../../db.js";
import { conflict, notFound, badRequest, forbidden } from "../../common/errors.js";
import { audit } from "../../common/audit.js";
import { paginationSchema, pageArgs, pageResult } from "../../common/pagination.js";
import { requirePermission } from "../../middleware/auth.js";

const roleEnum = z.enum(["SUPER_ADMIN", "ADMIN", "RESEARCHER"]);
const password = z.string().min(12, "Password must be at least 12 characters").max(128)
  .refine((p) => /[a-z]/.test(p) && /[A-Z]/.test(p) && /\d/.test(p), "Password needs upper-case, lower-case and a digit");
const createSchema = z.object({ email: z.string().email().max(254), displayName: z.string().trim().min(1).max(100), role: roleEnum, password });
const patchSchema = z.object({
  displayName: z.string().trim().min(1).max(100).optional(),
  role: roleEnum.optional(), isActive: z.boolean().optional(), password: password.optional(),
}).strict().refine((o) => Object.keys(o).length > 0, "No fields to update");

// Never return password hashes.
const publicUser = (u: any) => ({ id: u.id, email: u.email, displayName: u.displayName, role: u.role.name, isActive: u.isActive, createdAt: u.createdAt, updatedAt: u.updatedAt });

export const usersRouter = Router();
usersRouter.use(requirePermission("users.manage"));

usersRouter.get("/", async (req, res, next) => {
  try {
    const p = paginationSchema.parse(req.query);
    const [rows, total] = await Promise.all([
      prisma.user.findMany({ ...pageArgs(p), orderBy: { createdAt: "asc" }, include: { role: true } }),
      prisma.user.count(),
    ]);
    res.json(pageResult(rows.map(publicUser), total, p));
  } catch (e) { next(e); }
});

usersRouter.post("/", async (req, res, next) => {
  try {
    const b = createSchema.parse(req.body);
    const email = b.email.toLowerCase();
    if (await prisma.user.findUnique({ where: { email } })) throw conflict("A user with this email already exists");
    const role = await prisma.role.findUniqueOrThrow({ where: { name: b.role } });
    const u = await prisma.user.create({
      data: { email, displayName: b.displayName, roleId: role.id, passwordHash: await argon2.hash(b.password, { type: argon2.argon2id }) },
      include: { role: true },
    });
    await audit(req, "USER_CREATE", "SUCCESS", { resourceType: "user", resourceId: u.id, metadata: { role: b.role } });
    res.status(201).json(publicUser(u));
  } catch (e) { next(e); }
});

usersRouter.patch("/:id", async (req, res, next) => {
  try {
    const id = z.string().uuid().parse(req.params.id);
    const b = patchSchema.parse(req.body);
    const target = await prisma.user.findUnique({ where: { id }, include: { role: true } });
    if (!target) throw notFound("User not found");

    const demoting = b.role !== undefined && b.role !== target.role.name;
    const deactivating = b.isActive === false && target.isActive;
    if (id === req.user!.id && (demoting || deactivating)) throw forbidden("You cannot demote or deactivate your own account");
    if (target.role.name === "SUPER_ADMIN" && (demoting || deactivating)) {
      const others = await prisma.user.count({ where: { isActive: true, role: { name: "SUPER_ADMIN" }, id: { not: id } } });
      if (others === 0) throw badRequest("Cannot remove or deactivate the last active super admin");
    }
    const data: any = {};
    if (b.displayName) data.displayName = b.displayName;
    if (b.isActive !== undefined) data.isActive = b.isActive;
    if (b.role) data.roleId = (await prisma.role.findUniqueOrThrow({ where: { name: b.role } })).id;
    if (b.password) data.passwordHash = await argon2.hash(b.password, { type: argon2.argon2id });
    const u = await prisma.user.update({ where: { id }, data, include: { role: true } });
    await audit(req, "USER_UPDATE", "SUCCESS", { resourceType: "user", resourceId: id, metadata: { fields: Object.keys(b), newRole: b.role, isActive: b.isActive } });
    res.json(publicUser(u));
  } catch (e) { next(e); }
});
