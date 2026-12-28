import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../db.js";
import { conflict } from "../../common/errors.js";
import { audit } from "../../common/audit.js";
import { requirePermission } from "../../middleware/auth.js";

// Diseases and medications are owner-approved lists (project rule: nothing is added without approval), so only a super admin may change them.
const disease = z.object({ diseaseName: z.string().trim().min(2).max(200), diseaseCode: z.string().trim().max(50).optional(), terminologySystem: z.string().trim().max(50).optional() }).strict();
const medication = z.object({ drugName: z.string().trim().min(2).max(100), drugClass: z.string().trim().max(100).optional(), activeIngredient: z.string().trim().max(100).optional(),
  drugCode: z.string().trim().max(50).optional(), terminologySource: z.string().trim().max(100).optional(), approvalReference: z.string().trim().min(3).max(200) }).strict();

export const vocabularyRouter = Router();
vocabularyRouter.use(requirePermission("vocabulary.manage"));

vocabularyRouter.post("/diseases", async (req, res, next) => {
  try {
    const b = disease.extend({ approvalReference: z.string().trim().min(3).max(200) }).strict().parse(req.body);
    const { approvalReference, ...data } = b;
    if (await prisma.disease.findUnique({ where: { diseaseName: data.diseaseName } })) throw conflict("This disease is already in the list");
    const d = await prisma.disease.create({ data });
    await audit(req, "VOCABULARY_ADD", "SUCCESS", { resourceType: "disease", resourceId: d.id, metadata: { approvalReference } });
    res.status(201).json(d);
  } catch (e) { next(e); }
});

vocabularyRouter.post("/medications", async (req, res, next) => {
  try {
    const { approvalReference, ...data } = medication.parse(req.body);
    if (await prisma.medication.findUnique({ where: { drugName: data.drugName } })) throw conflict("This medication is already in the list");
    const m = await prisma.medication.create({ data });
    await audit(req, "VOCABULARY_ADD", "SUCCESS", { resourceType: "medication", resourceId: m.id, metadata: { approvalReference } });
    res.status(201).json(m);
  } catch (e) { next(e); }
});
