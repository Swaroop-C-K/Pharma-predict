import type { Request } from "express";
import { prisma } from "../db.js";

const FORBIDDEN_KEYS = /pass|token|secret|hash|sequence|csrf/i;
function scrub(meta: Record<string, unknown> | undefined) {
  if (!meta) return undefined;
  return Object.fromEntries(Object.entries(meta).filter(([k]) => !FORBIDDEN_KEYS.test(k))) as any;
}

export async function audit(
  req: Request,
  action: string,
  outcome: "SUCCESS" | "FAILURE" | "DENIED",
  opts: { resourceType?: string; resourceId?: string; actorId?: string | null; metadata?: Record<string, unknown> } = {},
) {
  try {
    await prisma.auditLog.create({
      data: {
        actorId: opts.actorId ?? req.user?.id ?? null, action, outcome,
        resourceType: opts.resourceType, resourceId: opts.resourceId,
        correlationId: req.correlationId, metadata: scrub(opts.metadata),
      },
    });
  } catch (e) {
    console.error(`[${req.correlationId}] audit write failed`);
  }
}
