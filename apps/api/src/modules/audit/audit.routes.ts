import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../db.js";
import { paginationSchema, pageArgs, pageResult } from "../../common/pagination.js";
import { requirePermission } from "../../middleware/auth.js";

const q = paginationSchema.extend({
  action: z.string().max(100).optional(), outcome: z.enum(["SUCCESS", "FAILURE", "DENIED"]).optional(), actorId: z.string().uuid().optional(),
});
export const auditRouter = Router();
auditRouter.get("/", requirePermission("audit.read"), async (req, res, next) => {
  try {
    const p = q.parse(req.query);
    const where = { action: p.action, outcome: p.outcome, actorId: p.actorId };
    const [rows, total] = await Promise.all([
      prisma.auditLog.findMany({ where, ...pageArgs(p), orderBy: { createdAt: "desc" } }),
      prisma.auditLog.count({ where }),
    ]);
    res.json(pageResult(rows, total, p));
  } catch (e) { next(e); }
});
