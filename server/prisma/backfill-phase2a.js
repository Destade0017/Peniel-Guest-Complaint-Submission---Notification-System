import "dotenv/config";
import { pathToFileURL } from "node:url";
import prisma from "../src/db/prisma.js";

/**
 * M4a: Controlled one-time approved backfill (Q-16 + MIG-1).
 * - Q-16: Only SUBMITTED complaints with non-null departmentKey are returned to Management review,
 *         preserving existing suggestedDepartmentKey via COALESCE.
 *         IN_PROGRESS, CLOSED, and other statuses are NOT modified.
 * - MIG-1: Existing ComplaintUpdate rows with NULL visibility are set to GUEST_VISIBLE.
 *
 * Supports --dry-run to inspect exact affected row counts without modifying data.
 */
export async function runPhase2aBackfill({ db = prisma, dryRun = false } = {}) {
  const [submittedCandidates] = await db.$queryRaw`
    SELECT COUNT(*)::int AS count
    FROM "Complaint"
    WHERE "status" = 'SUBMITTED'::"ComplaintStatus"
      AND "departmentKey" IS NOT NULL
  `;

  const [nullVisibilityCandidates] = await db.$queryRaw`
    SELECT COUNT(*)::int AS count
    FROM "ComplaintUpdate"
    WHERE "visibility" IS NULL
  `;

  if (dryRun) {
    return {
      dryRun: true,
      submittedComplaintsToUpdate: submittedCandidates.count,
      complaintUpdatesToUpdate: nullVisibilityCandidates.count,
      submittedComplaintsUpdated: 0,
      complaintUpdatesUpdated: 0,
    };
  }

  const result = await db.$transaction(async (tx) => {
    const submittedUpdated = await tx.$executeRaw`
      UPDATE "Complaint"
      SET "suggestedDepartmentKey" = COALESCE("suggestedDepartmentKey", "departmentKey"),
          "departmentKey" = NULL
      WHERE "status" = 'SUBMITTED'::"ComplaintStatus"
        AND "departmentKey" IS NOT NULL
    `;

    const updatesUpdated = await tx.$executeRaw`
      UPDATE "ComplaintUpdate"
      SET "visibility" = 'GUEST_VISIBLE'::"UpdateVisibility"
      WHERE "visibility" IS NULL
    `;

    return {
      submittedUpdated: Number(submittedUpdated),
      updatesUpdated: Number(updatesUpdated),
    };
  });

  return {
    dryRun: false,
    submittedComplaintsToUpdate: submittedCandidates.count,
    complaintUpdatesToUpdate: nullVisibilityCandidates.count,
    submittedComplaintsUpdated: result.submittedUpdated,
    complaintUpdatesUpdated: result.updatesUpdated,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dryRun = process.argv.includes("--dry-run");
  runPhase2aBackfill({ dryRun })
    .then((summary) => {
      console.log(JSON.stringify({ step: "M4a", ...summary }, null, 2));
    })
    .catch((err) => {
      console.error(err);
      process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
}
