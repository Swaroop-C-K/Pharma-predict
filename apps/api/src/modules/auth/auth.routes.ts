import { Router } from "express";
import argon2 from "argon2";
import { z } from "zod";
import { rateLimit } from "express-rate-limit";
import { prisma } from "../../db.js";
import { config } from "../../config.js";
import { HttpError, unauthorized } from "../../common/errors.js";
import { audit } from "../../common/audit.js";
import { ensureCsrfToken } from "../../middleware/security.js";
import { requireAuth } from "../../middleware/auth.js";
import { can, ROLE_PERMISSIONS, type RoleName } from "../../common/permissions.js";

const loginSchema = z.object({ email: z.string().email().max(254), password: z.string().min(1).max(256) });
// Verified against when the email is unknown, so response time does not reveal which emails exist.
const DUMMY_HASH = await argon2.hash("not-a-real-password", { type: argon2.argon2id });

export function authRouter(loginMax = config.LOGIN_RATE_LIMIT_MAX) {
  const r = Router();
  const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, limit: loginMax, standardHeaders: true, legacyHeaders: false,
    handler: (req, _res, next) => next(new HttpError(429, "RATE_LIMITED", "Too many login attempts. Try again later.")),
  });

  r.get("/csrf", (req, res) => res.json({ csrfToken: ensureCsrfToken(req) }));

  r.post("/login", loginLimiter, async (req, res, next) => {
    try {
      const { email, password } = loginSchema.parse(req.body);
      const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() }, include: { role: true } });
      const ok = await argon2.verify(user?.passwordHash ?? DUMMY_HASH, password);
      if (!user || !ok || !user.isActive) {
        await audit(req, "LOGIN", "FAILURE", { actorId: user?.id ?? null, metadata: { reason: !user || !ok ? "bad_credentials" : "inactive" } });
        throw unauthorized("Invalid email or password");
      }
      // Prevent session fixation; keep a fresh CSRF token for the new session.
      await new Promise<void>((resolve, reject) => req.session.regenerate((e) => (e ? reject(e) : resolve())));
      req.session.userId = user.id;
      const csrfToken = ensureCsrfToken(req);
      req.user = { id: user.id, email: user.email, displayName: user.displayName, role: user.role.name };
      await audit(req, "LOGIN", "SUCCESS", { resourceType: "user", resourceId: user.id });
      res.json({ user: req.user, csrfToken });
    } catch (e) { next(e); }
  });

  r.post("/logout", requireAuth, async (req, res, next) => {
    try {
      await audit(req, "LOGOUT", "SUCCESS", { resourceType: "user", resourceId: req.user!.id });
      req.session.destroy((err) => {
        if (err) return next(err);
        res.clearCookie("pgx.sid");
        res.status(204).end();
      });
    } catch (e) { next(e); }
  });

  r.get("/me", requireAuth, (req, res) => {
    const role = req.user!.role as RoleName;
    res.json({ user: req.user, permissions: ROLE_PERMISSIONS[role] ?? [], csrfToken: ensureCsrfToken(req) });
  });
  return r;
}
export { can };
