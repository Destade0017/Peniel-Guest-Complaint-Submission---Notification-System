import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { describe, it, expect, beforeEach, afterAll } from "vitest";
import prisma from "../src/db/prisma.js";
import { seedStaffAccounts } from "../prisma/seed-staff.js";
import { cleanTestDatabase } from "./helpers/test-db-cleanup.js";
import { generateTrackingToken } from "../src/utils/tracking-token.js";

async function createComplaint(overrides = {}) {
  const { tokenHash, expiresAt } = generateTrackingToken();
  return prisma.complaint.create({
    data: {
      reference: `PEN-20261215-${crypto.randomBytes(3).toString("hex").toUpperCase()}`,
      trackingTokenHash: tokenHash,
      trackingTokenExpiresAt: expiresAt,
      guestName: "Test Guest",
      roomNumber: "A-10",
      block: "ELIM",
      phone: "+2348012345678",
      email: "guest@example.com",
      category: "MAINTENANCE_ELECTRICAL",
      departmentKey: "FACILITY",
      subject: "M6c test complaint",
      description: "Testing operational complaint schema fields.",
      status: "IN_PROGRESS",
      ...overrides,
    },
  });
}

describe("M6c — Operational complaint fields, escalation integrity & nullable tracking expiry", () => {
  beforeEach(async () => {
    await cleanTestDatabase(prisma);
  });

  afterAll(async () => {
    await cleanTestDatabase(prisma);
    await prisma.$disconnect();
  });

  it("defaults awaitingGuestCommunication to false, toggles true/false, accepts NULL trackingTokenExpiresAt, and preserves existing timestamps", async () => {
    await seedStaffAccounts({ password: "TestPassword123!" });

    const fixedExpiry = new Date("2027-03-15T12:00:00.000Z");
    const withTimestamp = await createComplaint({ trackingTokenExpiresAt: fixedExpiry });
    expect(withTimestamp.awaitingGuestCommunication).toBe(false);
    expect(withTimestamp.trackingTokenExpiresAt.toISOString()).toBe(fixedExpiry.toISOString());

    const toggled = await prisma.complaint.update({
      where: { id: withTimestamp.id },
      data: { awaitingGuestCommunication: true },
    });
    expect(toggled.awaitingGuestCommunication).toBe(true);
    expect(toggled.trackingTokenExpiresAt.toISOString()).toBe(fixedExpiry.toISOString());

    const cleared = await prisma.complaint.update({
      where: { id: withTimestamp.id },
      data: { awaitingGuestCommunication: false },
    });
    expect(cleared.awaitingGuestCommunication).toBe(false);

    // NULL trackingTokenExpiresAt accepted cleanly at DB level
    const nullExpiry = await createComplaint({ trackingTokenExpiresAt: null });
    expect(nullExpiry.trackingTokenExpiresAt).toBeNull();
    expect(nullExpiry.awaitingGuestCommunication).toBe(false);
  });

  it("enforces escalation actor FKs (ON DELETE RESTRICT) and Complaint_escalation_integrity_chk", async () => {
    await seedStaffAccounts({ password: "TestPassword123!" });
    const mgmt = await prisma.staffAccount.findFirst({ where: { role: "MANAGEMENT" } });
    const frontDesk = await prisma.staffAccount.create({
      data: {
        email: "frontdesk@peniel.example",
        passwordHash: await bcrypt.hash("FrontDeskPass2026!", 10),
        role: "FRONT_DESK",
        departmentKey: null,
        displayName: "Front Desk",
        isActive: true,
      },
    });

    const complaint = await createComplaint();
    const now = new Date();

    // Valid escalation request without acknowledgement
    const escalated = await prisma.complaint.update({
      where: { id: complaint.id },
      data: {
        escalationRequestedAt: now,
        escalationReason: "Guest requested urgent Management attention.",
        escalationRequestedByAccountId: frontDesk.id,
      },
      include: { escalationRequestedBy: true, escalationAcknowledgedBy: true },
    });
    expect(escalated.escalationRequestedBy.id).toBe(frontDesk.id);
    expect(escalated.escalationAcknowledgedAt).toBeNull();
    expect(escalated.escalationAcknowledgedBy).toBeNull();

    // Valid acknowledged escalation
    const acked = await prisma.complaint.update({
      where: { id: complaint.id },
      data: {
        escalationAcknowledgedAt: new Date(now.getTime() + 60_000),
        escalationAcknowledgedByAccountId: mgmt.id,
      },
      include: { escalationAcknowledgedBy: true },
    });
    expect(acked.escalationAcknowledgedBy.id).toBe(mgmt.id);

    // Referenced StaffAccount cannot be deleted (ON DELETE RESTRICT)
    await expect(prisma.staffAccount.delete({ where: { id: frontDesk.id } })).rejects.toThrow();
    await expect(prisma.staffAccount.delete({ where: { id: mgmt.id } })).rejects.toThrow();

    // Invalid StaffAccount reference rejected by FK
    const c2 = await createComplaint();
    await expect(
      prisma.complaint.update({
        where: { id: c2.id },
        data: {
          escalationRequestedAt: now,
          escalationReason: "Invalid actor FK",
          escalationRequestedByAccountId: "00000000-0000-0000-0000-000000000000",
        },
      })
    ).rejects.toThrow();

    // Partial escalation states & blank/whitespace reasons rejected by Complaint_escalation_integrity_chk
    const invalidStates = [
      // Reason without timestamp/actor
      { escalationReason: "Orphan reason" },
      // Timestamp without reason/actor
      { escalationRequestedAt: now },
      // Blank / whitespace-only reason
      {
        escalationRequestedAt: now,
        escalationReason: "   ",
        escalationRequestedByAccountId: frontDesk.id,
      },
      // Acknowledged without requested
      {
        escalationAcknowledgedAt: now,
        escalationAcknowledgedByAccountId: mgmt.id,
      },
      // Acknowledged timestamp without acknowledger account
      {
        escalationRequestedAt: now,
        escalationReason: "Valid reason",
        escalationRequestedByAccountId: frontDesk.id,
        escalationAcknowledgedAt: now,
        escalationAcknowledgedByAccountId: null,
      },
    ];

    for (const badData of invalidStates) {
      await expect(
        prisma.complaint.update({ where: { id: c2.id }, data: badData })
      ).rejects.toThrow(/Complaint_escalation_integrity_chk/i);
    }
  });

  it("preserves existing C7 anonymisation, Department FKs, M6a AuditEvent triggers, and M6b 15 NotificationType values", async () => {
    await seedStaffAccounts({ password: "TestPassword123!" });
    const mgmt = await prisma.staffAccount.findFirst({ where: { role: "MANAGEMENT" } });
    const c = await createComplaint();

    // C7 anonymisation integrity still enforced
    await expect(
      prisma.complaint.update({
        where: { id: c.id },
        data: { anonymisedAt: new Date(), anonymisedByAccountId: mgmt.id },
      })
    ).rejects.toThrow(/Complaint_anonymisation_integrity_chk/i);

    // Department FK still enforced
    await expect(
      prisma.complaint.update({
        where: { id: c.id },
        data: { departmentKey: "NON_EXISTENT_DEPT" },
      })
    ).rejects.toThrow();

    // M6a triggers still enabled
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

    // M6b NotificationType still has all 15 values
    const [enumInfo] = await prisma.$queryRaw`
      SELECT count(*)::int AS total,
             bool_or(e.enumlabel = $$INTERNAL_COMPLAINT_ESCALATED$$) AS has_escalated
      FROM pg_type t JOIN pg_enum e ON t.oid = e.enumtypid
      WHERE t.typname = $$NotificationType$$
    `;
    expect(enumInfo).toEqual({ total: 15, has_escalated: true });
  });
});
