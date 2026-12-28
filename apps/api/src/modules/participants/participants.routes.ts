import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../db.js";
import { pageArgs, pageResult, paginationSchema } from "../../common/pagination.js";
import { requirePermission } from "../../middleware/auth.js";

const q = paginationSchema.extend({ studyCode: z.string().max(40).optional() });
export const participantsRouter = Router();
participantsRouter.get("/", requirePermission("participants.read"), async (req, res, next) => {
  try {
    const p = q.parse(req.query);
    const where = { studyCode: p.studyCode?.toUpperCase() };
    const [rows, total] = await Promise.all([
      prisma.participant.findMany({ where, ...pageArgs(p), orderBy: { createdAt: "desc" },
        include: { _count: { select: { treatments: true, geneticTests: true, diagnoses: true } } } }),
      prisma.participant.count({ where }),
    ]);
    // Pseudonymous codes only; no free-text or identifiers exist in this model.
    res.json(pageResult(rows.map((r) => ({ id: r.id, studyCode: r.studyCode, participantCode: r.participantCode, isSynthetic: r.isSynthetic, ageAtCollection: r.ageAtCollection,
      region: r.region, createdAt: r.createdAt, counts: r._count })), total, p));
  } catch (e) { next(e); }
});
