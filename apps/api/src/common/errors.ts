import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";

export class HttpError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) {
    super(message);
  }
}
export const badRequest = (msg: string, details?: unknown) => new HttpError(400, "BAD_REQUEST", msg, details);
export const unauthorized = (msg = "Authentication required") => new HttpError(401, "UNAUTHENTICATED", msg);
export const forbidden = (msg = "You do not have permission to perform this action") => new HttpError(403, "FORBIDDEN", msg);
export const notFound = (msg = "Not found") => new HttpError(404, "NOT_FOUND", msg);
export const conflict = (msg: string) => new HttpError(409, "CONFLICT", msg);

// Uniform error shape: { error: { code, message, details?, correlationId } }
export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  const correlationId = req.correlationId;
  if (err instanceof ZodError) {
    return res.status(400).json({
      error: { code: "VALIDATION_ERROR", message: "Request validation failed", correlationId,
        details: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })) },
    });
  }
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details, correlationId } });
  }
  if ((err as any)?.type === "entity.parse.failed") {
    return res.status(400).json({ error: { code: "BAD_JSON", message: "Malformed JSON body", correlationId } });
  }
  // Never leak internals/stack/DB details to clients; log server-side with the correlation id only.
  console.error(`[${correlationId}] unhandled error:`, (err as Error)?.name, (err as Error)?.message);
  return res.status(500).json({ error: { code: "INTERNAL_ERROR", message: "An unexpected error occurred", correlationId } });
}
