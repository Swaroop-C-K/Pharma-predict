import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../db.js";
import { config } from "../../config.js";
import { HttpError, notFound } from "../../common/errors.js";
import { audit } from "../../common/audit.js";
import { pageArgs, pageResult, paginationSchema } from "../../common/pagination.js";
import { requirePermission } from "../../middleware/auth.js";
import { approveOne, classifyBulk, commitBulk } from "./submission.service.js";

const STATUSES = ["PENDING", "VALIDATION_FAILED", "APPROVED", "REJECTED", "DUPLICATE_REVIEW"] as const;
const idParam = z.string().uuid();
const listQuery = paginationSchema.extend({ status: z.enum(STATUSES).optional() });

export const submissionsAdminRouter = Router();
submissionsAdminRouter.use(requirePermission("submissions.review"));

submissionsAdminRouter.get("/", async (req, res, next) => {
  try {
    const q = listQuery.parse(req.query);
    const where = { status: q.status };
    const [rows, total, byStatus] = await Promise.all([
      prisma.submission.findMany({ where, ...pageArgs(q), orderBy: { createdAt: "desc" } }),
      prisma.submission.count({ where }),
      prisma.submission.groupBy({ by: ["status"], _count: true }),
    ]);
    const data = rows.map((s) => {
      const p = s.payload as any, vs = s.validationSummary as any;
      return { id: s.id, reference: s.submissionReference, status: s.status, studyCode: p?.participant?.studyCode ?? p?.studyCode, participantCode: p?.participant?.participantCode ?? p?.participantCode,
               errors: vs?.errors?.length ?? 0, warnings: vs?.warnings?.length ?? 0, createdAt: s.createdAt, reviewedAt: s.reviewedAt };
    });
    res.json({ ...pageResult(data, total, q), counts: Object.fromEntries(byStatus.map((b) => [b.status, b._count])) });
  } catch (e) { next(e); }
});

// Declared before "/:id" routes so "bulk-approve" is never read as an id.
const bulkBody = z.object({ ids: z.array(idParam).min(1).max(100), confirm: z.boolean().default(false) }).strict();
submissionsAdminRouter.post("/bulk-approve", async (req, res, next) => {
  try {
    const { ids, confirm } = bulkBody.parse(req.body);
    if (new Set(ids).size !== ids.length) throw new HttpError(400, "BAD_REQUEST", "Duplicate ids in selection");
    const items = await classifyBulk(ids); // always re-validated server-side, at preview and again at commit
    const counts = { valid: 0, invalid: 0, duplicate: 0, not_eligible: 0 } as Record<string, number>;
    items.forEach((i) => counts[i.class]++);
    if (!confirm) return res.json({ committed: false, counts, items });

    const approvedIds = await commitBulk(items, req.user!.id);
    for (const id of approvedIds) await audit(req, "SUBMISSION_APPROVE", "SUCCESS", { resourceType: "submission", resourceId: id, metadata: { via: "bulk" } });
    await audit(req, "SUBMISSION_BULK_APPROVE", "SUCCESS", { metadata: { requested: ids.length, ...counts, approved: approvedIds.length } });
    res.json({ committed: true, approvedCount: approvedIds.length, counts, items });
  } catch (e) {
    if (e instanceof HttpError) { next(e); return; }
    await audit(req, "SUBMISSION_BULK_APPROVE", "FAILURE", { metadata: { requested: (req.body?.ids ?? []).length } });
    next(e);
  }
});

submissionsAdminRouter.get("/:id", async (req, res, next) => {
  try {
    const s = await prisma.submission.findUnique({ where: { id: idParam.parse(req.params.id) } });
    if (!s) throw notFound("Submission not found");
    await audit(req, "SUBMISSION_VIEW", "SUCCESS", { resourceType: "submission", resourceId: s.id });
    res.json({ id: s.id, reference: s.submissionReference, status: s.status, payload: s.payload, validationSummary: s.validationSummary,
               rejectionReason: s.rejectionReason, createdAt: s.createdAt, reviewedAt: s.reviewedAt, retainUntil: s.retainUntil });
  } catch (e) { next(e); }
});

submissionsAdminRouter.post("/:id/approve", async (req, res, next) => {
  const id = idParam.safeParse(req.params.id);
  try {
    if (!id.success) throw notFound("Submission not found");
    const { participantId } = await approveOne(id.data, req.user!.id);
    await audit(req, "SUBMISSION_APPROVE", "SUCCESS", { resourceType: "submission", resourceId: id.data, metadata: { via: "single" } });
    res.json({ status: "APPROVED", participantId });
  } catch (e) {
    if (id.success && e instanceof HttpError) await audit(req, "SUBMISSION_APPROVE", "FAILURE", { resourceType: "submission", resourceId: id.data, metadata: { code: e.code } });
    next(e);
  }
});

const rejectBody = z.object({ reason: z.string().trim().min(3).max(500) }).strict();
submissionsAdminRouter.post("/:id/reject", async (req, res, next) => {
  try {
    const id = idParam.parse(req.params.id);
    const { reason } = rejectBody.parse(req.body);
    const done = await prisma.submission.updateMany({
      where: { id, status: { in: ["PENDING", "DUPLICATE_REVIEW", "VALIDATION_FAILED"] } },
      data: { status: "REJECTED", rejectionReason: reason, reviewedById: req.user!.id, reviewedAt: new Date(), retainUntil: new Date(Date.now() + config.STAGING_RETENTION_DAYS * 86400000) },
    });
    if (done.count === 0) {
      if (!(await prisma.submission.findUnique({ where: { id }, select: { id: true } }))) throw notFound("Submission not found");
      throw new HttpError(409, "CONFLICT", "Submission is not open for rejection");
    }
    await audit(req, "SUBMISSION_REJECT", "SUCCESS", { resourceType: "submission", resourceId: id });
    res.json({ status: "REJECTED" });
  } catch (e) { next(e); }
});
