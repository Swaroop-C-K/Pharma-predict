import { z } from "zod";

// Strict everywhere: any field not listed (e.g. name, date of birth, address) is rejected, not stored.
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD").refine((s) => {
  const d = new Date(`${s}T00:00:00Z`);
  return !isNaN(d.getTime()) && d.toISOString().startsWith(s) && d.getTime() <= Date.now();
}, "Must be a real date that is not in the future");
const code = z.string().trim().min(1).max(40).regex(/^[A-Za-z0-9_.-]+$/, "Letters, digits, . _ - only").transform((s) => s.toUpperCase());
const text = (n = 200) => z.string().trim().min(1).max(n);

export const participantSchema = z.object({
  studyCode: code,
  participantCode: code, // pseudonymous; never a name or national ID
  ageAtCollection: z.number().int().min(0).max(120).optional(),
  sexRecorded: z.enum(["F", "M", "Other", "Unknown"]).optional(),
  region: z.enum(["North India", "South India", "Other", "Unknown"]).optional(),
  dietCategory: z.enum(["Vegetarian", "Non-vegetarian", "Mixed", "Unknown"]).optional(),
}).strict();

export const diagnosisSchema = z.object({
  diseaseName: text(),
  diagnosisDate: isoDate.optional(),
  baselineSeverity: z.number().min(0).max(10000).optional(),
  severityScale: text(100).optional(),
}).strict().refine((d) => d.baselineSeverity === undefined || !!d.severityScale, { path: ["severityScale"], message: "Required when baseline severity is given" });

export const treatmentSchema = z.object({
  medicationName: text(),
  doseValue: z.number().positive().max(100000).optional(),
  doseUnit: z.enum(["mg", "mcg", "g", "mL", "IU"]).optional(),
  route: z.enum(["oral", "IV", "IM", "SC", "topical", "other"]).optional(),
  frequency: z.enum(["daily", "twice daily", "three times daily", "weekly", "as needed", "other"]).optional(),
  startDate: isoDate.optional(),
  endDate: isoDate.optional(),
  adherenceMeasure: z.number().min(0).max(1).optional(),
  adherenceMethod: text(100).optional(),
  concomitantMedsRecorded: z.boolean().nullable().optional(), // null/absent = unknown, never "no"
  cypInhibitorOrInducerPresent: z.boolean().nullable().optional(),
}).strict()
  .refine((t) => t.doseValue === undefined || !!t.doseUnit, { path: ["doseUnit"], message: "Required when a dose is given" })
  .refine((t) => t.adherenceMeasure === undefined || !!t.adherenceMethod, { path: ["adherenceMethod"], message: "Required when adherence is given" });

export const responseSchema = z.object({
  assessmentDate: isoDate.optional(),
  baselineMeasure: z.number().min(-1e6).max(1e6).optional(),
  followupMeasure: z.number().min(-1e6).max(1e6).optional(),
  scaleName: text(100).optional(),
  responseCategory: z.enum(["IMPROVED", "UNCHANGED", "WORSENED", "UNKNOWN"]),
  // undefined/null = adverse effects not assessed; [] = assessed, none observed
  adverseEffects: z.array(z.object({ term: text(), severity: z.enum(["mild", "moderate", "severe"]).optional() }).strict()).max(50).nullable().optional(),
  severity: z.enum(["mild", "moderate", "severe"]).optional(),
  assessorType: z.enum(["patient-reported", "clinician", "researcher"]).optional(),
}).strict().refine((r) => (r.baselineMeasure === undefined && r.followupMeasure === undefined) || !!r.scaleName, { path: ["scaleName"], message: "Required when measurements are given" });

export const geneticsSchema = z.object({
  testType: z.enum(["SEQUENCING", "GENOTYPING", "REPORT", "VCF"]),
  platform: text(100).optional(),
  sampleType: text(100).optional(),
  referenceGenome: z.enum(["GRCh37", "GRCh38"]).optional(),
  laboratoryOrDataset: text(200).optional(),
  datasetAccession: text(100).optional(),
}).strict();

export const consentSchema = z.object({
  version: text(60),
  confirmed: z.literal(true, { errorMap: () => ({ message: "Consent must be confirmed" }) }),
  collectorAuthorized: z.literal(true, { errorMap: () => ({ message: "Collector must confirm they are authorised to submit" }) }),
}).strict();

export const submissionBodySchema = z.object({
  collectorCode: text(60),
  captchaToken: z.string().min(1).max(4096),
  dataOrigin: z.enum(["SYNTHETIC", "REAL"]),
  participant: participantSchema,
  diagnosis: diagnosisSchema,
  treatment: treatmentSchema,
  response: responseSchema,
  genetics: geneticsSchema.optional(),
  consent: consentSchema,
}).strict();

// What is stored in staging: the body minus the CAPTCHA token and collector secret.
export const storedPayloadSchema = submissionBodySchema.omit({ captchaToken: true, collectorCode: true });
export type StoredPayload = z.infer<typeof storedPayloadSchema>;
export type SubmissionBody = z.infer<typeof submissionBodySchema>;
