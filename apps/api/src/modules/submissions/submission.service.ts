import crypto from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "../../db.js";
import { HttpError } from "../../common/errors.js";
import { statusFor, summaryOf, validateSubmission, type ValidationResult } from "./submission.validation.js";

type Tx = Prisma.TransactionClient;
const d = (s?: string) => (s ? new Date(`${s}T00:00:00Z`) : undefined);

// Test seam only: lets a test force a failure part-way through a bulk commit to prove rollback.
export const hooks: { beforeApproveItem?: (index: number) => void } = {};

export class ApprovalBlocked extends HttpError {
  constructor(public validation: ValidationResult, code = "APPROVAL_BLOCKED") {
    super(422, code, "Submission cannot be approved", { errors: validation.errors, duplicate: validation.duplicate });
  }
}

// Moves one staged submission into the normalised research tables. MUST run inside a transaction.
export async function approveInTx(tx: Tx, submissionId: string, reviewerId: string, index = 0) {
  const sub = await tx.submission.findUnique({ where: { id: submissionId } });
  if (!sub) throw new HttpError(404, "NOT_FOUND", "Submission not found");
  // Optimistic concurrency: only one reviewer can move a submission out of an open state.
  const claimed = await tx.submission.updateMany({
    where: { id: submissionId, status: { in: ["PENDING", "DUPLICATE_REVIEW", "VALIDATION_FAILED"] } },
    data: { status: "APPROVED", reviewedById: reviewerId, reviewedAt: new Date() },
  });
  if (claimed.count === 0) throw new HttpError(409, "CONFLICT", `Submission is ${sub.status}, not open for approval`);

  const v = await validateSubmission(tx, sub.payload, { submissionId, createdAt: sub.createdAt });
  if (v.errors.length || v.duplicate?.kind === "EXISTING_PARTICIPANT" || !v.payload || !v.refs) throw new ApprovalBlocked(v);
  hooks.beforeApproveItem?.(index);

  const p = v.payload;
  const synthetic = p.dataOrigin === "SYNTHETIC";
  let source = await tx.dataSource.findFirst({ where: { sourceName: "Research submission portal", accessionOrStudyId: p.participant.studyCode, isSynthetic: synthetic } });
  source ??= await tx.dataSource.create({
    data: { sourceName: "Research submission portal", accessionOrStudyId: p.participant.studyCode, sourceVersionRelease: "portal-v1", isSynthetic: synthetic,
            accessDate: new Date(), importedById: reviewerId, cohortDescription: synthetic ? "Synthetic records entered through the portal" : "Records entered by authorised collectors",
            processingNotes: "Entered via submission form; reviewed and approved by a staff member." },
  });

  const participant = await tx.participant.create({
    data: { studyCode: p.participant.studyCode, participantCode: p.participant.participantCode, ageAtCollection: p.participant.ageAtCollection,
            sexRecorded: p.participant.sexRecorded, region: p.participant.region, dietCategory: p.participant.dietCategory, isSynthetic: synthetic, dataSourceId: source.id },
  });
  await tx.consentRecord.create({
    data: { participantId: participant.id, submissionId, consentVersion: p.consent.version,
            // Placeholder: hash of the version label until the approved consent text file is supplied (OPEN_DECISIONS #10).
            consentTextHash: crypto.createHash("sha256").update(p.consent.version).digest("hex"),
            consentStatus: "GIVEN", consentTimestamp: sub.createdAt, consentMethod: "collector-attested", personObtaining: sub.collectorCode },
  });
  const dx = await tx.participantDiagnosis.create({
    data: { participantId: participant.id, diseaseId: v.refs.diseaseId, diagnosisDate: d(p.diagnosis.diagnosisDate),
            baselineSeverity: p.diagnosis.baselineSeverity, severityScale: p.diagnosis.severityScale, sourceId: source.id },
  });
  const t = p.treatment;
  const treatment = await tx.treatmentRecord.create({
    data: { participantId: participant.id, medicationId: v.refs.medicationId, doseValue: t.doseValue, doseUnit: t.doseUnit, route: t.route, frequency: t.frequency,
            startDate: d(t.startDate), endDate: d(t.endDate), adherenceMeasure: t.adherenceMeasure, adherenceMethod: t.adherenceMethod,
            indicationDiagnosisId: dx.id, concomitantMedsRecorded: t.concomitantMedsRecorded ?? null, cypInhibitorOrInducerPresent: t.cypInhibitorOrInducerPresent ?? null, sourceId: source.id },
  });
  const r = p.response;
  await tx.therapeuticResponse.create({
    data: { treatmentId: treatment.id, assessmentDate: d(r.assessmentDate), baselineMeasure: r.baselineMeasure, followupMeasure: r.followupMeasure, scaleName: r.scaleName,
            responseCategory: r.responseCategory, adverseEffects: r.adverseEffects == null ? undefined : r.adverseEffects, severity: r.severity, assessorType: r.assessorType, sourceId: source.id },
  });
  if (p.genetics) {
    await tx.geneticTest.create({
      data: { participantId: participant.id, testType: p.genetics.testType, platform: p.genetics.platform, sampleType: p.genetics.sampleType,
              referenceGenome: p.genetics.referenceGenome, laboratoryOrDataset: p.genetics.laboratoryOrDataset ?? p.genetics.datasetAccession,
              qualityStatus: "PENDING", sourceId: source.id },
    });
  }
  // Staging holds no second uncontrolled copy of approved data.
  await tx.submission.update({
    where: { id: submissionId },
    data: { payload: { redacted: true, note: "Moved to normalised tables on approval", studyCode: p.participant.studyCode, participantCode: p.participant.participantCode },
            validationSummary: summaryOf(v) as any, retainUntil: null },
  });
  return { participantId: participant.id };
}

export async function approveOne(submissionId: string, reviewerId: string) {
  try {
    return await prisma.$transaction((tx) => approveInTx(tx, submissionId, reviewerId), { timeout: 30000 });
  } catch (e) {
    // The transaction rolled back (so status is unchanged); record the reason for the reviewer.
    if (e instanceof ApprovalBlocked) {
      const sub = await prisma.submission.findUnique({ where: { id: submissionId } });
      if (sub && ["PENDING", "DUPLICATE_REVIEW", "VALIDATION_FAILED"].includes(sub.status))
        await prisma.submission.update({ where: { id: submissionId }, data: { status: statusFor(e.validation), validationSummary: summaryOf(e.validation) as any } });
    }
    throw e;
  }
}

export type BulkClass = "valid" | "invalid" | "duplicate" | "not_eligible";
export interface BulkItem { id: string; reference?: string; class: BulkClass; reasons: string[] }

// Classifies every selected submission without writing anything.
export async function classifyBulk(ids: string[]): Promise<BulkItem[]> {
  const subs = await prisma.submission.findMany({ where: { id: { in: ids } }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] });
  const byId = new Map(subs.map((s) => [s.id, s]));
  const seen = new Set<string>();
  const out: BulkItem[] = [];
  for (const id of ids) {
    const s = byId.get(id);
    if (!s) { out.push({ id, class: "not_eligible", reasons: ["Submission not found"] }); continue; }
    if (s.status === "DUPLICATE_REVIEW") { out.push({ id, reference: s.submissionReference, class: "duplicate", reasons: ["Held for duplicate review; resolve individually"] }); continue; }
    if (s.status === "VALIDATION_FAILED") {
      // Shown as invalid with current reasons; even if it would now pass, it is reviewed individually, never in bulk.
      const v = await validateSubmission(prisma, s.payload, { submissionId: s.id, createdAt: s.createdAt });
      out.push({ id, reference: s.submissionReference, class: "invalid", reasons: v.errors.length ? v.errors.map((e) => `${e.code}: ${e.message}`) : ["Failed validation earlier; approve individually after review"] });
      continue;
    }
    if (s.status !== "PENDING") { out.push({ id, reference: s.submissionReference, class: "not_eligible", reasons: [`Status is ${s.status}; only PENDING records can be bulk approved`] }); continue; }
    const v = await validateSubmission(prisma, s.payload, { submissionId: s.id, createdAt: s.createdAt });
    const key = v.payload ? `${v.payload.participant.studyCode}|${v.payload.participant.participantCode}` : null;
    if (v.errors.length) out.push({ id, reference: s.submissionReference, class: "invalid", reasons: v.errors.map((e) => `${e.code}: ${e.message}`) });
    else if (v.duplicate) out.push({ id, reference: s.submissionReference, class: "duplicate", reasons: [v.duplicate.message] });
    else if (key && seen.has(key)) out.push({ id, reference: s.submissionReference, class: "duplicate", reasons: ["Same participant appears twice in this selection"] });
    else { if (key) seen.add(key); out.push({ id, reference: s.submissionReference, class: "valid", reasons: [] }); }
  }
  return out;
}

// All valid submissions commit together or not at all; everything else stays in staging untouched.
export async function commitBulk(items: BulkItem[], reviewerId: string) {
  const valid = items.filter((i) => i.class === "valid");
  const approved = await prisma.$transaction(async (tx) => {
    const done: string[] = [];
    for (let i = 0; i < valid.length; i++) { await approveInTx(tx, valid[i].id, reviewerId, i); done.push(valid[i].id); }
    return done;
  }, { timeout: 120000 });
  return approved;
}
