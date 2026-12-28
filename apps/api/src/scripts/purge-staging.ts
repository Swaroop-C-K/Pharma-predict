// Deletes staged submissions whose retention date has passed. Only REJECTED records are deleted automatically.
// Open records (pending, duplicate, validation failed) past retention are reported, never silently deleted: a person decides.
//   npm run purge:staging -w apps/api            (dry run unless PURGE_CONFIRM=yes)
import { prisma } from "../db.js";

export async function purgeStaging(now = new Date(), confirm = false) {
  const expiredRejected = await prisma.submission.findMany({ where: { status: "REJECTED", retainUntil: { lt: now } }, select: { id: true } });
  const openPastRetention = await prisma.submission.count({ where: { status: { in: ["PENDING", "DUPLICATE_REVIEW", "VALIDATION_FAILED"] }, retainUntil: { lt: now } } });
  let deleted = 0;
  if (confirm && expiredRejected.length) {
    deleted = (await prisma.submission.deleteMany({ where: { id: { in: expiredRejected.map((s) => s.id) } } })).count;
    await prisma.auditLog.create({ data: { action: "STAGING_PURGE", outcome: "SUCCESS", metadata: { deleted, openPastRetention } } });
  }
  return { expiredRejected: expiredRejected.length, deleted, openPastRetention, dryRun: !confirm };
}

if (import.meta.url === `file://${process.argv[1].replace(/\\/g, "/")}` || process.argv[1]?.endsWith("purge-staging.ts")) {
  purgeStaging(new Date(), process.env.PURGE_CONFIRM === "yes").then((r) => { console.log(JSON.stringify(r)); }).catch((e) => { console.error(e.message); process.exitCode = 1; }).finally(() => prisma.$disconnect());
}
