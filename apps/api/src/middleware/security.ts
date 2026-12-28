import crypto from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { HttpError } from "../common/errors.js";

export function correlationId(req: Request, res: Response, next: NextFunction) {
  req.correlationId = crypto.randomUUID();
  res.setHeader("X-Correlation-Id", req.correlationId);
  next();
}

// Session-bound CSRF token (synchronizer pattern). Required on every state-changing request.
export function ensureCsrfToken(req: Request) {
  if (!req.session.csrfToken) req.session.csrfToken = crypto.randomBytes(32).toString("hex");
  return req.session.csrfToken;
}
const SAFE = new Set(["GET", "HEAD", "OPTIONS"]);
export function csrfProtection(req: Request, _res: Response, next: NextFunction) {
  if (SAFE.has(req.method)) return next();
  const sent = req.header("x-csrf-token");
  const expected = req.session.csrfToken;
  if (!sent || !expected || sent.length !== expected.length ||
      !crypto.timingSafeEqual(Buffer.from(sent), Buffer.from(expected))) {
    return next(new HttpError(403, "CSRF_INVALID", "Missing or invalid CSRF token"));
  }
  next();
}
