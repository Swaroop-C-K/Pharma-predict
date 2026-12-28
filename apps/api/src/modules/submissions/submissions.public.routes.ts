import crypto from "node:crypto";
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { prisma } from "../../db.js";
import { config, list } from "../../config.js";
import { HttpError, forbidden } from "../../common/errors.js";
import { audit } from "../../common/audit.js";
import type { CaptchaVerifier } from "../../common/captcha.js";
import { submissionBodySchema } from "./submission.schema.js";
import { statusFor, summaryOf, validateSubmission } from "./submission.validation.js";

const collectorOk = (code: string) =>
  list(config.COLLECTOR_CODES).some((c) => c.length === code.length && crypto.timingSafeEqual(Buffer.from(c), Buffer.from(code)));
const newReference = () => `SUB-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;

export function submissionsPublicRouter(captcha: CaptchaVerifier, max = config.SUBMISSION_RATE_LIMIT_MAX) {
  const r = Router();
  const limiter = rateLimit({
    windowMs: 60 * 60 * 1000, limit: max, standardHeaders: true, legacyHeaders: false,
    handler: (_req, _res, next) => next(new HttpError(429, "RATE_LIMITED", "Too many submissions from this address. Try again later.")),
  });

  // Public vocabulary for the form drop-downs: names only, no participant data.
  r.get("/vocabulary", async (_req, res, next) => {
    try {
      const [diseases, medications] = await Promise.all([
        prisma.disease.findMany({ select: { diseaseName: true }, orderBy: { diseaseName: "asc" } }),
        prisma.medication.findMany({ select: { drugName: true, drugClass: true }, orderBy: { drugName: "asc" } }),
      ]);
      res.json({ diseases: diseases.map((d) => d.diseaseName), medications, consentVersions: list(config.APPROVED_CONSENT_VERSIONS) });
    } catch (e) { next(e); }
  });

  r.post("/", limiter, async (req, res, next) => {
    try {
      const body = submissionBodySchema.parse(req.body); // unknown/identifying fields are rejected here
      if (!(await captcha(body.captchaToken, req.ip))) throw new HttpError(400, "CAPTCHA_FAILED", "CAPTCHA verification failed");
      if (!collectorOk(body.collectorCode)) { await audit(req, "SUBMISSION_RECEIVED", "DENIED", { metadata: { reason: "unknown_collector" } }); throw forbidden("Not authorised to submit"); }

      const { captchaToken: _c, collectorCode, ...payload } = body;
      const v = await validateSubmission(prisma, payload);
      const status = statusFor(v);
      const sub = await prisma.submission.create({
        data: {
          submissionReference: newReference(), collectorCode, payload: payload as any, status, validationSummary: summaryOf(v) as any,
          retainUntil: new Date(Date.now() + config.STAGING_RETENTION_DAYS * 86400000),
        },
      });
      await audit(req, "SUBMISSION_RECEIVED", "SUCCESS", { resourceType: "submission", resourceId: sub.id, metadata: { reference: sub.submissionReference, intakeStatus: status } });
      // The submitter learns only that it was received. Status, duplicate matches and reviewer notes are never echoed back.
      res.status(201).json({ reference: sub.submissionReference, status: "RECEIVED", message: "Your submission was received and is awaiting review. It is not part of the research dataset until approved." });
    } catch (e) { next(e); }
  });
  return r;
}
