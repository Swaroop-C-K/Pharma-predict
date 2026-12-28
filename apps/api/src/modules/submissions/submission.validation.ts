import type { Prisma, PrismaClient } from "@prisma/client";
import { config, list } from "../../config.js";
import { storedPayloadSchema, type StoredPayload } from "./submission.schema.js";

export type Db = PrismaClient | Prisma.TransactionClient;
export interface Issue { code: string; message: string; field?: string }
export interface ValidationResult {
  errors: Issue[];       // block approval
  warnings: Issue[];     // shown to the reviewer, do not block
  duplicate: null | { kind: "EXISTING_PARTICIPANT" | "EARLIER_SUBMISSION"; message: string };
  payload: StoredPayload | null;
  refs?: { diseaseId: string; medicationId: string };
}

// Re-runnable: the same function is used at intake, at individual approval and in bulk approval,
// always against current vocabularies and current data.
export async function validateSubmission(
  db: Db, raw: unknown, ctx: { submissionId?: string; createdAt?: Date } = {},
): Promise<ValidationResult> {
  const parsed = storedPayloadSchema.safeParse(raw);
  if (!parsed.success) {
    return { errors: parsed.error.issues.map((i) => ({ code: "SCHEMA", message: i.message, field: i.path.join(".") })), warnings: [], duplicate: null, payload: null };
  }
  const p = parsed.data;
  const errors: Issue[] = [], warnings: Issue[] = [];

  if (!list(config.APPROVED_CONSENT_VERSIONS).includes(p.consent.version))
    errors.push({ code: "CONSENT_VERSION_NOT_APPROVED", field: "consent.version", message: `Consent version "${p.consent.version}" is not an approved version` });

  if (p.dataOrigin === "REAL" && config.ALLOW_REAL_DATA !== "true")
    errors.push({ code: "REAL_DATA_DISABLED", field: "dataOrigin", message: "Real human data is disabled until ethics approval is recorded" });

  const [disease, medication] = await Promise.all([
    db.disease.findUnique({ where: { diseaseName: p.diagnosis.diseaseName } }),
    db.medication.findUnique({ where: { drugName: p.treatment.medicationName.toLowerCase() } }),
  ]);
  if (!disease) errors.push({ code: "UNKNOWN_DISEASE", field: "diagnosis.diseaseName", message: `"${p.diagnosis.diseaseName}" is not in the curated disease list` });
  if (!medication) errors.push({ code: "UNKNOWN_MEDICATION", field: "treatment.medicationName", message: `"${p.treatment.medicationName}" is not in the curated medication list` });

  const { startDate, endDate } = p.treatment;
  if (startDate && endDate && endDate < startDate) errors.push({ code: "DATE_ORDER", field: "treatment.endDate", message: "Treatment end date is before the start date" });
  if (startDate && p.response.assessmentDate && p.response.assessmentDate < startDate)
    warnings.push({ code: "ASSESSMENT_BEFORE_TREATMENT", field: "response.assessmentDate", message: "Response assessed before treatment started" });
  if (p.response.responseCategory !== "UNKNOWN" && p.response.followupMeasure === undefined)
    warnings.push({ code: "CATEGORY_WITHOUT_MEASURE", field: "response.followupMeasure", message: "Response category given without a follow-up measurement" });

  if (p.response.responseCategory === "UNKNOWN") warnings.push({ code: "OUTCOME_UNKNOWN", message: "Outcome unknown: record cannot enter an outcome analysis" });
  if (p.response.adverseEffects == null) warnings.push({ code: "ADVERSE_NOT_ASSESSED", message: "Adverse effects not assessed (recorded as unknown, not as none)" });
  if (!p.genetics) warnings.push({ code: "NO_GENETIC_TEST", message: "No genetic test provided: record cannot enter a gene-association analysis" });
  if (p.participant.ageAtCollection === undefined) warnings.push({ code: "AGE_MISSING", field: "participant.ageAtCollection", message: "Age missing" });

  // Duplicate detection. Compared only with earlier submissions so that, of two clashing submissions, only the later one is held.
  let duplicate: ValidationResult["duplicate"] = null;
  const { studyCode, participantCode } = p.participant;
  if (await db.participant.findUnique({ where: { studyCode_participantCode: { studyCode, participantCode } }, select: { id: true } }))
    duplicate = { kind: "EXISTING_PARTICIPANT", message: "A participant with this study and participant code is already approved" };
  else {
    const others = await db.submission.findMany({
      where: { status: { in: ["PENDING", "DUPLICATE_REVIEW", "VALIDATION_FAILED"] }, id: ctx.submissionId ? { not: ctx.submissionId } : undefined,
               payload: { path: ["participant", "studyCode"], equals: studyCode } },
      select: { id: true, createdAt: true, payload: true },
    });
    const clash = others.find((o) => (o.payload as any)?.participant?.participantCode === participantCode &&
      (!ctx.createdAt || o.createdAt < ctx.createdAt || (o.createdAt.getTime() === ctx.createdAt.getTime() && o.id < (ctx.submissionId ?? "~"))));
    if (clash) duplicate = { kind: "EARLIER_SUBMISSION", message: "An earlier submission with the same study and participant code is waiting for review" };
  }
  return { errors, warnings, duplicate, payload: p, refs: disease && medication ? { diseaseId: disease.id, medicationId: medication.id } : undefined };
}

export const statusFor = (v: ValidationResult) => (v.errors.length ? "VALIDATION_FAILED" : v.duplicate ? "DUPLICATE_REVIEW" : "PENDING");
export const summaryOf = (v: ValidationResult) => ({ errors: v.errors, warnings: v.warnings, duplicate: v.duplicate, validatedAt: new Date().toISOString() });
