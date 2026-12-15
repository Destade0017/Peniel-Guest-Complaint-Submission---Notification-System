import crypto from "node:crypto";
import { describe, it, expect, beforeEach, afterAll } from "vitest";
import prisma from "../src/db/prisma.js";
import { seedDepartments } from "../prisma/seed-departments.js";
import { cleanTestDatabase } from "./helpers/test-db-cleanup.js";
import { generateTrackingToken } from "../src/utils/tracking-token.js";

describe("M6b — NotificationType.INTERNAL_COMPLAINT_ESCALATED enum migration", () => {
  beforeEach(async () => {
    await cleanTestDatabase(prisma);
  });

  afterAll(async () => {
    await cleanTestDatabase(prisma);
    await prisma.$disconnect();
  });

  it("persists INTERNAL_COMPLAINT_ESCALATED with dedupeKey, rejects duplicate dedupeKey, and keeps M6a triggers active", async () => {
    await seedDepartments();
    const { tokenHash, expiresAt } = generateTrackingToken();

    const complaint = await prisma.complaint.create({
      data: {
        reference: `PEN-20261215-${crypto.randomBytes(3).toString("hex").toUpperCase()}`,
        trackingTokenHash: tokenHash,
        trackingTokenExpiresAt: expiresAt,
        guestName: "Test Guest",
        roomNumber: "A-01",
        block: "ELIM",
        phone: "+2348012345678",
        email: "guest@example.com",
        category: "MAINTENANCE_ELECTRICAL",
        departmentKey: "FACILITY",
        subject: "Escalation test complaint",
        description: "Testing M6b enum persistence and deduplication.",
        status: "IN_PROGRESS",
      },
    });

    const dedupeKey = `escalation:${complaint.id}:2026-12-15T20:40:00.000Z`;

    const created = await prisma.notification.create({
      data: {
        complaintId: complaint.id,
        type: "INTERNAL_COMPLAINT_ESCALATED",
        dedupeKey,
        toEmail: "management@example.com",
        ccEmails: [],
        payload: { escalationReason: "Urgent review requested" },
      },
    });

    expect(created.type).toBe("INTERNAL_COMPLAINT_ESCALATED");
    expect(created.dedupeKey).toBe(dedupeKey);

    // Duplicate dedupeKey must be rejected by PostgreSQL unique index
    await expect(
      prisma.notification.create({
        data: {
          complaintId: complaint.id,
          type: "INTERNAL_COMPLAINT_ESCALATED",
          dedupeKey,
          toEmail: "management@example.com",
          ccEmails: [],
        },
      })
    ).rejects.toThrow();

    // Confirm M6a AuditEvent triggers remain enabled
    const triggers = await prisma.$queryRaw`
      SELECT tgname, tgenabled::text AS enabled
      FROM pg_trigger
      WHERE tgrelid = $$"AuditEvent"$$::regclass AND NOT tgisinternal
      ORDER BY tgname
    `;
    expect(triggers).toEqual([
      { tgname: "AuditEvent_prevent_truncate_trg", enabled: "O" },
      { tgname: "AuditEvent_prevent_update_delete_trg", enabled: "O" },
    ]);
  });
});
