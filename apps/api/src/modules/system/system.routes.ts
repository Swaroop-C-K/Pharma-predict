import { Router } from "express";
import { prisma } from "../../db.js";
import { requirePermission } from "../../middleware/auth.js";

export const systemRouter = Router();
systemRouter.get("/health", requirePermission("system.read"), async (_req, res) => {
  let db = "ok";
  try { await prisma.$queryRaw`SELECT 1`; } catch { db = "down"; }
  const [queued, running, failed] = await Promise.all(
    ["QUEUED", "RUNNING", "FAILED"].map((status) => prisma.analysisJob.count({ where: { status } })).map((p) => p.catch(() => -1)),
  );
  res.json({ api: "ok", database: db, jobs: { queued, running, failed } });
});
