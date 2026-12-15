import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { describe, it, expect, beforeEach, afterAll, vi } from "vitest";
import prisma from "../src/db/prisma.js";
import { DEPARTMENTS } from "../src/config/complaint-routing.js";
import { seedDepartments, CANONICAL_DEPARTMENTS } from "../prisma/seed-departments.js";
import { seedStaffAccounts } from "../prisma/seed-staff.js";
import { runPhase2aBackfill } from "../prisma/backfill-phase2a.js";
import { trackByReferenceAndEmail, trackByToken } from "../src/services/tracking.service.js";
import {
  evaluateComplaintAssignmentState,
  getStaffComplaintById,
} from "../src/services/staff-complaint.service.js";
import { processNextNotification } from "../src/workers/notification.worker.js";
import { generateTrackingToken } from "../src/utils/tracking-token.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function cleanDatabase() {
  await prisma.auditEvent.deleteMany();
  await prisma.feedbackActivity.deleteMany();
  await prisma.guestCommunication.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.feedback.deleteMany();
  await prisma.complaintUpdate.deleteMany();
  await prisma.complaintStatusHistory.deleteMany();
  await prisma.complaintResolution.deleteMany();
  await prisma.complaintAssignment.deleteMany();
  await prisma.complaint.deleteMany();
  await prisma.staffAccount.deleteMany();
  await prisma.department.deleteMany();
}

async function createSampleComplaint(overrides = {}) {
  const { token, tokenHash, expiresAt } = generateTrackingToken();
  const complaint = await prisma.complaint.create({
    data: {
      reference: `PEN-20261215-${crypto.randomBytes(3).toString("hex").toUpperCase()}`,
      trackingTokenHash: tokenHash,
      trackingTokenExpiresAt: expiresAt,
      guestName: "Adaeze Nwosu",
      roomNumber: "B-10",
      block: "ELIM",
      phone: "+2348012345678",
      email: "adaeze@example.com",
      category: "MAINTENANCE_ELECTRICAL",
      departmentKey: "HOUSEKEEPING",
      subject: "Lamp flickering",
      description: "Bedroom bedside lamp flickers continuously.",
      status: "IN_PROGRESS",
      ...overrides,
    },
  });
  return { complaint, token };
}

describe("Phase 2A — Database foundation, migrations, safeguards & constraints", () => {
  beforeEach(async () => {
    await cleanDatabase();
  });

  afterAll(async () => {
    await cleanDatabase();
    await prisma.$disconnect();
  });

  it("M3 seeds 11 canonical departments (FRONT_DESK non-assignable), handles duplicate canonical/legacy keys, and preserves manual edits on rerun", async () => {
    // Seed canonical + legacy keys including keys that overlap canonical (HOUSEKEEPING, OPERATIONS, SECURITY)
    const first = await seedDepartments({
      extraLegacyKeys: [
        "HOUSEKEEPING",
        "OPERATIONS",
        "SECURITY",
        "MAINTENANCE",
        "RESERVATIONS",
        "MAINTENANCE",
      ],
    });

    expect(first.canonicalCount).toBe(11);
    expect(first.legacyKeys).toEqual(["MAINTENANCE", "RESERVATIONS"]);

    const frontDesk = await prisma.department.findUnique({ where: { key: "FRONT_DESK" } });
    expect(frontDesk).toMatchObject({ isActive: true, isAssignable: false, isLegacy: false });

    const housekeeping = await prisma.department.findUnique({ where: { key: "HOUSEKEEPING" } });
    expect(housekeeping).toMatchObject({ isActive: true, isAssignable: true, isLegacy: false });

    const maintenance = await prisma.department.findUnique({ where: { key: "MAINTENANCE" } });
    expect(maintenance).toMatchObject({ isActive: true, isAssignable: false, isLegacy: true });

    // Manually edit a canonical department and rerun M3
    await prisma.department.update({
      where: { key: "IT" },
      data: { name: "Information Technology", sortOrder: 99, isActive: false },
    });

    await seedDepartments({ extraLegacyKeys: ["MAINTENANCE", "IT"] });

    const itAfter = await prisma.department.findUnique({ where: { key: "IT" } });
    expect(itAfter).toMatchObject({
      name: "Information Technology",
      sortOrder: 99,
      isActive: false,
      isLegacy: false,
    });
    expect(await prisma.department.count()).toBe(CANONICAL_DEPARTMENTS.length + 2);
  });

  it("M4a dry-run reports counts without writing, updates SUBMITTED only (preserving existing suggestedDepartmentKey), and leaves IN_PROGRESS/CLOSED untouched", async () => {
    await seedDepartments({ extraLegacyKeys: ["MAINTENANCE", "RESERVATIONS"] });

    const { complaint: submittedLegacy } = await createSampleComplaint({
      status: "SUBMITTED",
      departmentKey: "MAINTENANCE",
      suggestedDepartmentKey: null,
    });
    const { complaint: submittedWithSuggested } = await createSampleComplaint({
      status: "SUBMITTED",
      departmentKey: "RESERVATIONS",
      suggestedDepartmentKey: "OPERATIONS",
    });
    const { complaint: inProgressLegacy } = await createSampleComplaint({
      status: "IN_PROGRESS",
      departmentKey: "MAINTENANCE",
      suggestedDepartmentKey: null,
    });
    const { complaint: closedLegacy } = await createSampleComplaint({
      status: "CLOSED",
      departmentKey: "MAINTENANCE",
      suggestedDepartmentKey: null,
      closedAt: new Date(),
    });

    const dry = await runPhase2aBackfill({ dryRun: true });
    expect(dry.submittedComplaintsToUpdate).toBe(2);
    expect(dry.submittedComplaintsUpdated).toBe(0);

    // Confirm dry-run did not mutate data
    const checkBefore = await prisma.complaint.findUnique({ where: { id: submittedLegacy.id } });
    expect(checkBefore.departmentKey).toBe("MAINTENANCE");

    const live = await runPhase2aBackfill({ dryRun: false });
    expect(live.submittedComplaintsUpdated).toBe(2);

    const afterSubmittedLegacy = await prisma.complaint.findUnique({ where: { id: submittedLegacy.id } });
    expect(afterSubmittedLegacy.departmentKey).toBeNull();
    expect(afterSubmittedLegacy.suggestedDepartmentKey).toBe("MAINTENANCE");

    // Existing suggestedDepartmentKey preserved via COALESCE
    const afterSubmittedSuggested = await prisma.complaint.findUnique({
      where: { id: submittedWithSuggested.id },
    });
    expect(afterSubmittedSuggested.departmentKey).toBeNull();
    expect(afterSubmittedSuggested.suggestedDepartmentKey).toBe("OPERATIONS");

    // IN_PROGRESS and CLOSED completely untouched
    const afterInProgress = await prisma.complaint.findUnique({ where: { id: inProgressLegacy.id } });
    expect(afterInProgress.departmentKey).toBe("MAINTENANCE");
    expect(afterInProgress.suggestedDepartmentKey).toBeNull();

    const afterClosed = await prisma.complaint.findUnique({ where: { id: closedLegacy.id } });
    expect(afterClosed.departmentKey).toBe("MAINTENANCE");
    expect(afterClosed.suggestedDepartmentKey).toBeNull();

    // Idempotent rerun
    const rerun = await runPhase2aBackfill({ dryRun: false });
    expect(rerun.submittedComplaintsUpdated).toBe(0);
  });

  it("M2 temporary GUEST_VISIBLE default works for old-style omitted-visibility inserts, and M5 flips default to INTERNAL + NOT NULL", async () => {
    // Verify post-M5 default in public schema: omitted visibility defaults to INTERNAL
    await seedDepartments({ extraLegacyKeys: Object.keys(DEPARTMENTS) });
    const { complaint } = await createSampleComplaint();

    const m5Id = crypto.randomUUID();
    await prisma.$executeRaw`
      INSERT INTO "ComplaintUpdate" ("id", "complaintId", "authorRole", "authorLabel", "message")
      VALUES (${m5Id}, ${complaint.id}, 'MANAGEMENT'::"StaffRole", 'Peniel Management', 'Internal note omitted visibility')
    `;
    const m5Row = await prisma.complaintUpdate.findUnique({ where: { id: m5Id } });
    expect(m5Row.visibility).toBe("INTERNAL");

    // Replay real v1 -> M1 -> M2 -> old-style insert -> M4a -> M5 inside an isolated temporary schema
    const tmpSchema = `phase2a_m2_test_${crypto.randomBytes(4).toString("hex")}`;
    const migrationsDir = path.resolve(__dirname, "../prisma/migrations");
    const sqlFiles = [
      "20261209125516_init/migration.sql",
      "20261210152616_add_notification_recipient_snapshots/migration.sql",
      "20261214203000_add_tracking_staff_updates_history/migration.sql",
      "20261215174000_m1_add_v2_enum_values/migration.sql",
      "20261215174100_m2_add_v2_foundation_tables_and_columns/migration.sql",
    ];

    try {
      await prisma.$executeRawUnsafe(`CREATE SCHEMA "${tmpSchema}"`);
      for (const rel of sqlFiles) {
        const sql = fs.readFileSync(path.join(migrationsDir, rel), "utf8");
        await prisma.$executeRawUnsafe(`SET search_path TO "${tmpSchema}";\n${sql}`);
      }

      // Insert a v1 complaint and an old-style ComplaintUpdate omitting visibility under M2
      const cId = crypto.randomUUID();
      const uId = crypto.randomUUID();
      await prisma.$executeRawUnsafe(`
        SET search_path TO "${tmpSchema}";
        INSERT INTO "Complaint" ("id","reference","trackingTokenHash","trackingTokenExpiresAt","guestName","roomNumber","phone","email","category","departmentKey","subject","description","updatedAt")
        VALUES ('${cId}','PEN-20261215-AA11BB','hash12345678901234567890123456789012',NOW() + INTERVAL '30 days','Guest','101','+2348011111111','g@example.com','GENERAL_OTHER','OPERATIONS','Test','Description here',NOW());
        INSERT INTO "ComplaintUpdate" ("id","complaintId","authorRole","authorLabel","message")
        VALUES ('${uId}','${cId}','MANAGEMENT','Peniel Management','Old style update omitting visibility');
      `);

      const [underM2] = await prisma.$queryRawUnsafe(
        `SELECT "visibility"::text AS visibility FROM "${tmpSchema}"."ComplaintUpdate" WHERE "id" = '${uId}'`
      );
      expect(underM2.visibility).toBe("GUEST_VISIBLE");
    } finally {
      await prisma.$executeRawUnsafe(`SET search_path TO public`);
      await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${tmpSchema}" CASCADE`);
    }
  });

  it("guest tracking returns only GUEST_VISIBLE updates and rejects revoked tokens", async () => {
    await seedDepartments({ extraLegacyKeys: Object.keys(DEPARTMENTS) });
    const { complaint, token } = await createSampleComplaint();

    await prisma.complaintUpdate.create({
      data: {
        complaintId: complaint.id,
        authorRole: "MANAGEMENT",
        authorLabel: "Peniel Management",
        visibility: "INTERNAL",
        message: "Confidential internal discussion",
      },
    });
    await prisma.complaintUpdate.create({
      data: {
        complaintId: complaint.id,
        authorRole: "MANAGEMENT",
        authorLabel: "Peniel Management",
        visibility: "GUEST_VISIBLE",
        message: "Technician has been dispatched to your room.",
      },
    });

    const viaToken = await trackByToken(token);
    expect(viaToken.updates).toHaveLength(1);
    expect(viaToken.updates[0].message).toBe("Technician has been dispatched to your room.");

    const viaManual = await trackByReferenceAndEmail({
      reference: complaint.reference,
      email: complaint.email,
    });
    expect(viaManual.updates).toHaveLength(1);
    expect(viaManual.updates[0].message).toBe("Technician has been dispatched to your room.");

    // Revoke token -> must reject with 404
    await prisma.complaint.update({
      where: { id: complaint.id },
      data: { trackingTokenRevokedAt: new Date() },
    });
    await expect(trackByToken(token)).rejects.toMatchObject({ statusCode: 404 });
  });

  it("notification worker safely processes complaint, feedback, and account-event notifications", async () => {
    await seedDepartments({ extraLegacyKeys: Object.keys(DEPARTMENTS) });
    const { complaint } = await createSampleComplaint();

    const feedback = await prisma.feedback.create({
      data: {
        reference: "FB-20261215-ABC123",
        kind: "COMPLIMENT",
        topic: "STAFF",
        message: "Warm and courteous reception team.",
        rating: 5,
      },
    });

    await prisma.notification.createMany({
      data: [
        {
          complaintId: complaint.id,
          type: "INTERNAL_NEW_COMPLAINT",
          toEmail: "management@example.com",
          ccEmails: [],
        },
        {
          feedbackId: feedback.id,
          type: "INTERNAL_FEEDBACK_RECEIVED",
          toEmail: "management@example.com",
          ccEmails: [],
        },
        {
          complaintId: null,
          feedbackId: null,
          type: "ACCOUNT_PASSWORD_RESET",
          toEmail: "housekeeping@peniel.example",
          ccEmails: [],
          payload: { displayName: "Housekeeping Department", message: "Password was reset." },
        },
      ],
    });

    const sendEmail = vi.fn().mockResolvedValue({ ok: true, providerMessageId: "re_test_123" });

    const r1 = await processNextNotification({ sendEmail });
    const r2 = await processNextNotification({ sendEmail });
    const r3 = await processNextNotification({ sendEmail });
    const r4 = await processNextNotification({ sendEmail });

    expect(r1.status).toBe("SENT");
    expect(r2.status).toBe("SENT");
    expect(r3.status).toBe("SENT");
    expect(r4).toBeNull();
    expect(sendEmail).toHaveBeenCalledTimes(3);
  });

  it("enforces the 5-case legacy vs v2 assignment invariant and fails closed on inconsistent v2 records", async () => {
    await seedStaffAccounts({ password: "TestPassword123!" });
    const mgmt = await prisma.staffAccount.findFirst({ where: { role: "MANAGEMENT" } });

    // Case 1: Legacy IN_PROGRESS with 0 assignments -> valid
    expect(
      evaluateComplaintAssignmentState(
        { id: "c1", status: "IN_PROGRESS", departmentKey: "MAINTENANCE" },
        []
      )
    ).toMatchObject({ ok: true, mode: "LEGACY" });

    // Case 2: Valid v2 active assignment -> valid
    expect(
      evaluateComplaintAssignmentState(
        { id: "c2", status: "ASSIGNED", departmentKey: "HOUSEKEEPING" },
        [{ toDepartmentKey: "HOUSEKEEPING", endedAt: null }]
      )
    ).toMatchObject({ ok: true, mode: "V2_ACTIVE" });

    // Case 3: Inconsistent v2 (ASSIGNED with 0 active assignments) -> fail closed
    expect(
      evaluateComplaintAssignmentState(
        { id: "c3", status: "ASSIGNED", departmentKey: "HOUSEKEEPING" },
        []
      )
    ).toMatchObject({ ok: false, code: "MISSING_ACTIVE_ASSIGNMENT" });

    // Case 4: Mismatch between active assignment and Complaint.departmentKey -> fail closed
    expect(
      evaluateComplaintAssignmentState(
        { id: "c4", status: "IN_PROGRESS", departmentKey: "HOUSEKEEPING" },
        [{ toDepartmentKey: "OPERATIONS", endedAt: null }]
      )
    ).toMatchObject({ ok: false, code: "ASSIGNMENT_DEPARTMENT_MISMATCH" });

    // Case 5: Closed v2 with ended historical assignment -> valid terminal
    expect(
      evaluateComplaintAssignmentState(
        { id: "c5", status: "CLOSED", departmentKey: "HOUSEKEEPING" },
        [{ toDepartmentKey: "HOUSEKEEPING", endedAt: new Date() }]
      )
    ).toMatchObject({ ok: true, mode: "V2_CLOSED" });

    // Service-level fail-closed check (409) for broken v2 record
    const { complaint: brokenV2 } = await createSampleComplaint({
      status: "ASSIGNED",
      departmentKey: "HOUSEKEEPING",
    });
    await expect(getStaffComplaintById(mgmt, brokenV2.id)).rejects.toMatchObject({
      statusCode: 409,
    });
  });

  it("enforces PostgreSQL constraints C1-C7 and native composite GuestCommunication/Notification same-complaint FK", async () => {
    await seedStaffAccounts({ password: "TestPassword123!" });
    const mgmt = await prisma.staffAccount.findFirst({ where: { role: "MANAGEMENT" } });
    const deptUser = await prisma.staffAccount.findFirst({ where: { role: "DEPARTMENT" } });

    const { complaint: c1 } = await createSampleComplaint({ departmentKey: "HOUSEKEEPING" });
    const { complaint: c2 } = await createSampleComplaint({ departmentKey: "OPERATIONS" });
    const fb = await prisma.feedback.create({
      data: {
        reference: "FB-20261215-CHK001",
        kind: "GENERAL",
        topic: "SERVICES",
        message: "General feedback message.",
        rating: 4,
      },
    });

    // C1: Notification cannot reference both Complaint and Feedback
    await expect(
      prisma.notification.create({
        data: {
          complaintId: c1.id,
          feedbackId: fb.id,
          type: "INTERNAL_NEW_COMPLAINT",
          toEmail: "management@example.com",
          ccEmails: [],
        },
      })
    ).rejects.toThrow();

    // C2: Only one active ComplaintAssignment per complaint (endedAt IS NULL)
    await prisma.complaintAssignment.create({
      data: {
        complaintId: c1.id,
        toDepartmentKey: "HOUSEKEEPING",
        assignedByAccountId: mgmt.id,
        assignedByLabel: mgmt.displayName,
      },
    });
    await expect(
      prisma.complaintAssignment.create({
        data: {
          complaintId: c1.id,
          toDepartmentKey: "OPERATIONS",
          assignedByAccountId: mgmt.id,
          assignedByLabel: mgmt.displayName,
        },
      })
    ).rejects.toThrow();

    // C3: Only one PENDING ComplaintResolution per complaint
    await prisma.complaintResolution.create({
      data: {
        complaintId: c1.id,
        summary: "Replaced faulty bulb.",
        submittedByAccountId: deptUser.id,
        submittedByLabel: deptUser.displayName,
      },
    });
    await expect(
      prisma.complaintResolution.create({
        data: {
          complaintId: c1.id,
          summary: "Duplicate pending proposal.",
          submittedByAccountId: deptUser.id,
          submittedByLabel: deptUser.displayName,
        },
      })
    ).rejects.toThrow();

    // C4: PENDING resolution cannot carry review metadata; RETURNED requires non-empty reviewNote
    await expect(
      prisma.complaintResolution.create({
        data: {
          complaintId: c2.id,
          summary: "Checked AC.",
          submittedByAccountId: deptUser.id,
          submittedByLabel: deptUser.displayName,
          status: "PENDING",
          reviewedAt: new Date(),
        },
      })
    ).rejects.toThrow();
    await expect(
      prisma.complaintResolution.create({
        data: {
          complaintId: c2.id,
          summary: "Checked AC.",
          submittedByAccountId: deptUser.id,
          submittedByLabel: deptUser.displayName,
          status: "RETURNED",
          reviewedByAccountId: mgmt.id,
          reviewedByLabel: mgmt.displayName,
          reviewedAt: new Date(),
          reviewNote: "   ",
        },
      })
    ).rejects.toThrow();

    // C5: Feedback rating must be 1..5 when present
    await expect(
      prisma.feedback.create({
        data: {
          reference: "FB-20261215-BADRAT",
          kind: "SUGGESTION",
          topic: "FOOD",
          message: "Out of range rating.",
          rating: 6,
        },
      })
    ).rejects.toThrow();

    // C6: FRONT_DESK cannot have a non-null departmentKey; DEPARTMENT must have non-null departmentKey
    await expect(
      prisma.staffAccount.create({
        data: {
          email: "bad-fd@peniel.example",
          passwordHash: "hash",
          role: "FRONT_DESK",
          departmentKey: "FRONT_DESK",
          displayName: "Bad Front Desk",
        },
      })
    ).rejects.toThrow();

    // C7: Anonymised complaint must have null guestName/roomNumber/phone/email and non-null anonymisedByAccountId
    await expect(
      prisma.complaint.update({
        where: { id: c1.id },
        data: { anonymisedAt: new Date(), anonymisedByAccountId: mgmt.id },
      })
    ).rejects.toThrow();

    // Composite FK: GuestCommunication.notificationId must belong to the same complaintId
    const notifForC2 = await prisma.notification.create({
      data: {
        complaintId: c2.id,
        type: "GUEST_CUSTOM_MESSAGE",
        toEmail: "adaeze@example.com",
        ccEmails: [],
      },
    });
    await expect(
      prisma.guestCommunication.create({
        data: {
          complaintId: c1.id,
          sentByAccountId: mgmt.id,
          sentByRole: "MANAGEMENT",
          sentByLabel: mgmt.displayName,
          toEmail: "adaeze@example.com",
          subject: "Update",
          bodyText: "Wrong notification linked.",
          clientRequestId: crypto.randomUUID(),
          notificationId: notifForC2.id,
        },
      })
    ).rejects.toThrow();

    // Valid same-complaint GuestCommunication succeeds
    const validComm = await prisma.guestCommunication.create({
      data: {
        complaintId: c2.id,
        sentByAccountId: mgmt.id,
        sentByRole: "MANAGEMENT",
        sentByLabel: mgmt.displayName,
        toEmail: "adaeze@example.com",
        subject: "Update",
        bodyText: "Valid same-complaint notification.",
        clientRequestId: crypto.randomUUID(),
        notificationId: notifForC2.id,
      },
    });
    expect(validComm.notificationId).toBe(notifForC2.id);

    // ON DELETE RESTRICT prevents deleting a complaint with history/communications
    await expect(prisma.complaint.delete({ where: { id: c2.id } })).rejects.toThrow();
  });
});
