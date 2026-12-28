import { PrismaClient } from "@prisma/client";
import argon2 from "argon2";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import "dotenv/config";

const prisma = new PrismaClient();
const here = path.dirname(fileURLToPath(import.meta.url));
const CPIC = path.resolve(here, "../../../database/reference/cpic/json");
const readJson = <T>(gene: string, f: string): T => JSON.parse(fs.readFileSync(path.join(CPIC, gene, f), "utf8"));

// Deterministic PRNG so the synthetic cohort is reproducible
function mulberry32(a: number) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const SEED = 20261227;
const rand = mulberry32(SEED);

const starNum = (a: string) => parseInt(a.replace("*", ""), 10);
const diplotypeKey = (a: string, b: string) => (starNum(a) <= starNum(b) ? `${a}/${b}` : `${b}/${a}`);

// SEED_MODE=reference: roles, genes and the CPIC knowledge base only (safe for any environment).
// SEED_MODE=demo: also demo logins and the synthetic cohort. Defaults to demo outside production, reference in production.
const MODE = (process.env.SEED_MODE ?? (process.env.NODE_ENV === "production" ? "reference" : "demo")) as "demo" | "reference";
async function seedRoles() {
  for (const name of ["SUPER_ADMIN", "ADMIN", "RESEARCHER"]) await prisma.role.upsert({ where: { name }, update: {}, create: { name } });
}
function demoPassword(name: string): string {
  const v = process.env[name];
  if (v) return v;
  if (process.env.NODE_ENV === "production") throw new Error(`${name} must be set explicitly to seed demo logins in production`);
  return "devpass_local_only"; // local development only
}
async function seedRolesAndUsers() {
  await seedRoles();
  const sa = await prisma.role.findUniqueOrThrow({ where: { name: "SUPER_ADMIN" } });
  const ad = await prisma.role.findUniqueOrThrow({ where: { name: "ADMIN" } });
  const mk = async (email: string, displayName: string, roleId: string, pw: string) =>
    prisma.user.upsert({
      where: { email },
      update: {},
      create: { email, displayName, roleId, passwordHash: await argon2.hash(pw, { type: argon2.argon2id }) },
    });
  await mk("superadmin@example.test", "Demo Super Admin", sa.id, demoPassword("SEED_SUPERADMIN_PASSWORD"));
  await mk("admin@example.test", "Demo Admin", ad.id, demoPassword("SEED_ADMIN_PASSWORD"));
}

async function seedGenes() {
  const out: Record<string, { id: string }> = {};
  for (const symbol of ["CYP2C19", "CYP2D6"]) {
    const maps = readJson<{ source: string; code_type: string; code: string }[]>(symbol, "gene_resource_mappings.json");
    const get = (s: string, t: string) => maps.find((m) => m.source === s && m.code_type === t)?.code;
    const data = { hgncId: get("HGNC", "HGNC ID"), ncbiGeneId: get("NCBI", "Gene ID"), ensemblId: get("Ensembl", "Ensembl ID"), clinpgxId: get("ClinPGx", "ClinPGx ID") };
    out[symbol] = await prisma.gene.upsert({ where: { symbol }, update: data, create: { symbol, ...data } });
  }
  return out;
}

async function seedKnowledgeBase(symbol: string, geneId: string) {
  const prov = readJson<any>(symbol, "PROVENANCE.json");
  const version = `${symbol} diplotype table generated ${String(prov.diplotype_table_generated_on).slice(0, 10)}; allele defs ${prov.allele_definition_changelog_latest ?? "n/a"}`.slice(0, 250);
  const name = `CPIC/PharmVar ${symbol}`;
  const existing = await prisma.kbSource.findUnique({ where: { name_version: { name, version } } });
  if (existing) return existing;

  const src = await prisma.kbSource.create({
    data: {
      name, url: "https://cpicpgx.org", version, dateAccessed: new Date(prov.converted_at),
      licenceNote: prov.licence_note, fileChecksums: prov.source_files_sha256, reviewStatus: "UNREVIEWED",
    },
  });
  const defs = readJson<any>(symbol, "allele_definitions.json");
  const funcBy = new Map(readJson<any[]>(symbol, "allele_function.json").map((f) => [f.allele, f]));

  await prisma.kbVariantSite.createMany({
    data: defs.variants.map((v: any) => ({
      geneId, sourceId: src.id, col: v.col, name: v.name ?? `col${v.col}`, proteinEffect: v.protein_effect,
      grch38Position: v.grch38_position, rsid: v.rsid,
    })),
  });
  await prisma.kbAllele.createMany({
    data: defs.alleles.map((a: any) => {
      const f = funcBy.get(a.allele);
      return {
        geneId, sourceId: src.id, allele: a.allele, definition: a.definition,
        clinicalFunction: f?.clinical_function ?? null, activityValue: f?.activity_value ?? null, evidenceStrength: f?.strength_of_evidence ?? null,
        // structural = copy-number alleles (name contains 'x', derivable from the data) or CYP2C19 deletions noted in the source's Notes sheet
        isStructural: /x/.test(a.allele) || (symbol === "CYP2C19" && ["*36", "*37"].includes(a.allele)),
      };
    }),
  });
  const dips = readJson<any[]>(symbol, "diplotype_phenotype.json");
  for (let i = 0; i < dips.length; i += 5000)
    await prisma.kbDiplotypePhenotype.createMany({
      data: dips.slice(i, i + 5000).map((d) => ({
        geneId, sourceId: src.id, diplotype: d.diplotype, activityScore: d.activity_score, phenotype: d.phenotype, ehrPriority: d.ehr_priority,
      })),
    });
  await prisma.kbFunctionPair.createMany({
    data: readJson<any[]>(symbol, "function_pair_phenotype.json").map((p) => ({
      geneId, sourceId: src.id, allele1Function: p.allele1_function, allele2Function: p.allele2_function,
      activityValue1: p.activity_value1, activityValue2: p.activity_value2, activityScore: p.activity_score,
      phenotype: p.phenotype, description: p.description,
    })),
  });
  await prisma.kbAlleleFrequency.createMany({
    data: readJson<any[]>(symbol, "allele_frequency.json").map((f) => ({ geneId, sourceId: src.id, allele: f.allele, frequencies: f.frequencies })),
  });
  console.log(`KB imported: ${symbol} (${defs.alleles.length} alleles, ${dips.length} diplotypes)`);
  return src;
}

const DISEASES = ["Major depressive disorder (demo vocabulary)", "Acute coronary syndrome (demo vocabulary)", "Post-operative pain (demo vocabulary)"];
const MEDS = [
  { drugName: "clopidogrel", drugClass: "Antiplatelet", activeIngredient: "clopidogrel" },
  { drugName: "escitalopram", drugClass: "SSRI", activeIngredient: "escitalopram" },
  { drugName: "codeine", drugClass: "Opioid analgesic", activeIngredient: "codeine" },
];

type KbCtx = { geneId: string; sourceId: string; version: string; dips: Map<string, { diplotype: string; phenotype: string; activityScore: string | null }>; draw: () => string };

async function buildKbCtx(symbol: string, geneId: string, src: { id: string; version: string }): Promise<KbCtx> {
  const dips = new Map((await prisma.kbDiplotypePhenotype.findMany({ where: { sourceId: src.id } })).map((d) => [d.diplotype, d]));
  const group = "Central/South Asian"; // CPIC biogeographical group used for generating synthetic genotypes
  const pool = readJson<any[]>(symbol, "allele_frequency.json")
    .map((f) => ({ allele: f.allele as string, p: Number(f.frequencies[group] ?? 0) }))
    .filter((x) => x.p > 0);
  const total = pool.reduce((s, x) => s + x.p, 0);
  const draw = () => { let r = rand() * total; for (const x of pool) { r -= x.p; if (r <= 0) return x.allele; } return pool[0].allele; };
  return { geneId, sourceId: src.id, version: src.version, dips, draw };
}

const lookupDip = (ctx: KbCtx, a: string, b: string) => ctx.dips.get(`${a}/${b}`) ?? ctx.dips.get(`${b}/${a}`);
const isDeterminate = (ph?: string) => !!ph && !/Indeterminate/.test(ph);

async function seedSyntheticCohort(kb: Record<string, KbCtx>) {
  if ((await prisma.participant.count({ where: { isSynthetic: true } })) > 0) return console.log("synthetic cohort exists; skipping");

  const ds = await prisma.dataSource.create({
    data: {
      sourceName: "SYNTHETIC cohort generator", accessionOrStudyId: `SYNTH-${SEED}`, sourceVersionRelease: "v2",
      isSynthetic: true, accessDate: new Date(), licenceOrAccess: "Synthetic; no real persons",
      cohortDescription: "Fully synthetic. Diplotypes sampled from CPIC Central/South Asian allele frequencies (both genes; CYP2D6 includes copy-number alleles, i.e. a CNV-aware assay is simulated). Outcomes use a documented, ARTIFICIAL effect for pipeline testing only.",
      processingNotes: "Generative assumptions (test only, NOT scientific findings): P(improved)=0.70 baseline, 0.55 for Intermediate, 0.35 for Poor metabolizers of the relevant gene (CYP2C19 for clopidogrel/escitalopram, CYP2D6 for codeine); adverse-effect prob 0.12; ~8% outcomes missing.",
    },
  });
  const diseases = await Promise.all(DISEASES.map((d) => prisma.disease.upsert({ where: { diseaseName: d }, update: {}, create: { diseaseName: d } })));
  const meds = await Promise.all(MEDS.map((m) => prisma.medication.upsert({ where: { drugName: m.drugName }, update: {}, create: { ...m, terminologySource: "demo vocabulary" } })));
  const medBy = Object.fromEntries(meds.map((m) => [m.drugName, m]));
  const regions = ["North India", "South India", "Other", "Unknown"];
  const sexes = ["F", "M", "Unknown"];
  const N = 300;
  const stats = { unresolved2C19: 0, unresolved2D6: 0 };

  for (let i = 1; i <= N; i++) {
    const code = `SYN-${String(i).padStart(4, "0")}`;
    const age = 25 + Math.floor(rand() * 55);
    const medName = rand() < 0.45 ? "clopidogrel" : rand() < 0.6 ? "escitalopram" : "codeine";
    const disease = medName === "clopidogrel" ? diseases[1] : medName === "escitalopram" ? diseases[0] : diseases[2];
    const part = await prisma.participant.create({
      data: {
        studyCode: "SYNTH-STUDY", participantCode: code, ageAtCollection: age,
        sexRecorded: sexes[Math.floor(rand() * 3)], region: regions[Math.floor(rand() * 4)],
        dietCategory: rand() < 0.1 ? null : rand() < 0.6 ? "Vegetarian" : "Non-vegetarian", isSynthetic: true, dataSourceId: ds.id,
      },
    });
    await prisma.consentRecord.create({
      data: { participantId: part.id, consentVersion: "SYNTHETIC-1.0", consentTextHash: "synthetic", consentStatus: "GIVEN", consentTimestamp: new Date(), consentMethod: "synthetic" },
    });
    const dx = await prisma.participantDiagnosis.create({
      data: { participantId: part.id, diseaseId: disease.id, baselineSeverity: Math.round((10 + rand() * 20) * 10) / 10, severityScale: "synthetic 0-30", sourceId: ds.id },
    });
    const tr = await prisma.treatmentRecord.create({
      data: {
        participantId: part.id, medicationId: medBy[medName].id, doseValue: medName === "clopidogrel" ? 75 : medName === "escitalopram" ? 10 : 30,
        doseUnit: "mg", route: "oral", frequency: "daily", adherenceMeasure: Math.round((0.6 + rand() * 0.4) * 100) / 100,
        adherenceMethod: "synthetic pill count", indicationDiagnosisId: dx.id,
        concomitantMedsRecorded: rand() < 0.8 ? true : null, cypInhibitorOrInducerPresent: rand() < 0.85 ? rand() < 0.1 : null, sourceId: ds.id,
      },
    });
    const gt = await prisma.geneticTest.create({
      data: { participantId: part.id, testType: "VCF", referenceGenome: "GRCh38", laboratoryOrDataset: "SYNTHETIC", qualityStatus: "PASSED", sourceId: ds.id },
    });

    // Genotype truth per gene -> interpretation via the supplied CPIC diplotype table (never a guessed rule)
    const phen: Record<string, string | undefined> = {};
    for (const symbol of ["CYP2C19", "CYP2D6"]) {
      const ctx = kb[symbol];
      const a1 = ctx.draw(), a2 = ctx.draw();
      const dip = lookupDip(ctx, a1, a2);
      const ok = !!dip && isDeterminate(dip.phenotype);
      phen[symbol] = ok ? dip!.phenotype : undefined;
      if (!ok) symbol === "CYP2C19" ? stats.unresolved2C19++ : stats.unresolved2D6++;
      const score = dip?.activityScore && !isNaN(Number(dip.activityScore)) ? Number(dip.activityScore) : null;
      await prisma.geneticInterpretation.create({
        data: {
          geneticTestId: gt.id, geneId: ctx.geneId, starAllele1: a1, starAllele2: a2, diplotype: dip?.diplotype ?? `${a1}/${a2}`,
          phenotype: ok ? dip!.phenotype : null, functionScore: ok ? score : null,
          interpretationMethod: "SYNTHETIC_ASSIGNED (generator truth + CPIC diplotype table lookup; not called from sequence data)",
          knowledgeBaseVersion: ctx.version, confidenceStatus: ok ? "HIGH" : "UNRESOLVED",
          limitations: ok ? "Synthetic assignment." : dip ? "CPIC table reports Indeterminate for this diplotype; phenotype not inferred." : "Diplotype absent from supplied CPIC table; phenotype not inferred.",
        },
      });
    }

    const relevant = phen[medName === "codeine" ? "CYP2D6" : "CYP2C19"] ?? "";
    const pImp = /Poor/.test(relevant) ? 0.35 : /Intermediate/.test(relevant) ? 0.55 : 0.7;
    const missingOutcome = rand() < 0.08;
    const improved = rand() < pImp;
    const base = Math.round((15 + rand() * 10) * 10) / 10;
    await prisma.therapeuticResponse.create({
      data: {
        treatmentId: tr.id, scaleName: "synthetic 0-30", baselineMeasure: base,
        followupMeasure: missingOutcome ? null : Math.max(0, Math.round((improved ? base * (0.4 + rand() * 0.3) : base * (0.9 + rand() * 0.3)) * 10) / 10),
        responseCategory: missingOutcome ? "UNKNOWN" : improved ? "IMPROVED" : rand() < 0.7 ? "UNCHANGED" : "WORSENED",
        adverseEffects: rand() < 0.1 ? undefined : rand() < 0.12 ? [{ term: "synthetic adverse event", severity: "mild" }] : [],
        assessorType: "researcher", sourceId: ds.id,
      },
    });
  }
  console.log(`synthetic cohort: ${N} participants; unresolved CYP2C19=${stats.unresolved2C19}, CYP2D6=${stats.unresolved2D6}`);
}

async function main() {
  if (MODE === "demo" && process.env.NODE_ENV === "production" && process.env.ALLOW_DEMO_SEED !== "true") throw new Error("Refusing to seed demo logins and synthetic data in production without ALLOW_DEMO_SEED=true");
  if (MODE === "demo") await seedRolesAndUsers(); else await seedRoles();
  const genes = await seedGenes();
  const ctx: Record<string, KbCtx> = {};
  for (const symbol of ["CYP2C19", "CYP2D6"]) {
    const src = await seedKnowledgeBase(symbol, genes[symbol].id);
    ctx[symbol] = await buildKbCtx(symbol, genes[symbol].id, src);
  }
  if (MODE === "demo") await seedSyntheticCohort(ctx);
  console.log(`seed complete (${MODE})`);
}
main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
