import type { NextFunction, Request, Response } from "express";
import { prisma } from "../db.js";
import { forbidden, unauthorized } from "../common/errors.js";
import { can, type Permission } from "../common/permissions.js";
import { audit } from "../common/audit.js";

// Loads the user from the DB on every request so deactivation / role changes take effect immediately.
export async function loadUser(req: Request, _res: Response, next: NextFunction) {
  try {
    const id = req.session.userId;
    if (id) {
      const u = await prisma.user.findUnique({ where: { id }, include: { role: true } });
      if (u && u.isActive) req.user = { id: u.id, email: u.email, displayName: u.displayName, role: u.role.name };
      else req.session.userId = undefined;
    }
    next();
  } catch (e) { next(e); }
}

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  if (!req.user) return next(unauthorized());
  next();
}

export const requirePermission = (perm: Permission) => async (req: Request, _res: Response, next: NextFunction) => {
  if (!req.user) return next(unauthorized());
  if (!can(req.user.role, perm)) {
    await audit(req, "ACCESS_DENIED", "DENIED", { metadata: { permission: perm, path: req.path, method: req.method } });
    return next(forbidden());
  }
  next();
};
