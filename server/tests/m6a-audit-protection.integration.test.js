import { describe, it, expect, beforeEach, afterAll } from "vitest";
import prisma from "../src/db/prisma.js";
import { seedStaffAccounts } from "../prisma/seed-staff.js";
import { cleanTestDatabase } from "./helpers/test-db-cleanup.js";

const TRIGGER_ERROR_PATTERN =
  /AuditEvent records are append-only and cannot be modified, deleted, or truncated/i;

describe("Phase 3A — M6a AuditEvent PostgreSQL immutability protection", () => {
  beforeEach(async () => {
    await cleanTestDatabase(prisma);
  });

  afterAll(async () => {
    await cleanTestDatabase(prisma);
    await prisma.$disconnect();
  });

  it("allows valid authenticated, SYSTEM, and ANONYMOUS AuditEvent INSERTs", async () => {
    await seedStaffAccounts({ password: "TestPassword123!" });
    const mgmt = await prisma.staffAccount.findFirst({ where: { role: "MANAGEMENT" } });

    const staffEvent = await prisma.auditEvent.create({
      data: {
        actorAccountId: mgmt.id,
        actorRole: "MANAGEMENT",
        actorLabel: mgmt.displayName,
        action: "COMPLAINT_ASSIGNED",
        entityType: "COMPLAINT",
        entityId: "complaint-1",
        metadata: { toDepartmentKey: "HOUSEKEEPING" },
        requestId: "req-1",
      },
    });

    const systemEvent = await prisma.auditEvent.create({
      data: {
        actorAccountId: null,
        actorRole: "SYSTEM",
        actorLabel: "System",
        action: "COMPLAINT_SUBMITTED",
        entityType: "COMPLAINT",
        entityId: "complaint-1",
      },
    });

    const anonEvent = await prisma.auditEvent.create({
      data: {
        actorAccountId: null,
        actorRole: "ANONYMOUS",
        actorLabel: "Unauthenticated",
        action: "LOGIN_FAILED",
        entityType: "STAFF_ACCOUNT",
        entityId: "unknown",
        requestId: "req-2",
      },
    });

    expect(staffEvent.id).toBeTruthy();
    expect(systemEvent.actorRole).toBe("SYSTEM");
    expect(anonEvent.actorRole).toBe("ANONYMOUS");
    expect(await prisma.auditEvent.count()).toBe(3);
  });

  it("rejects UPDATE, updateMany, DELETE, deleteMany, raw SQL UPDATE/DELETE, and TRUNCATE — even on 0 matching rows — leaving existing records unchanged", async () => {
    const created = await prisma.auditEvent.create({
      data: {
        actorAccountId: null,
        actorRole: "SYSTEM",
        actorLabel: "System",
        action: "INITIAL_EVENT",
        entityType: "COMPLAINT",
        entityId: "complaint-immutable-1",
        metadata: { original: true },
      },
    });

    // Prisma update (matching row)
    await expect(
      prisma.auditEvent.update({
        where: { id: created.id },
        data: { action: "TAMPERED" },
      })
    ).rejects.toThrow(TRIGGER_ERROR_PATTERN);

    // Prisma updateMany (matching row and 0-row probe)
    await expect(
      prisma.auditEvent.updateMany({
        where: { id: created.id },
        data: { action: "TAMPERED" },
      })
    ).rejects.toThrow(TRIGGER_ERROR_PATTERN);

    await expect(
      prisma.auditEvent.updateMany({
        where: { id: "non-existent-id" },
        data: { action: "TAMPERED" },
      })
    ).rejects.toThrow(TRIGGER_ERROR_PATTERN);

    // Prisma delete (matching row)
    await expect(
      prisma.auditEvent.delete({
        where: { id: created.id },
      })
    ).rejects.toThrow(TRIGGER_ERROR_PATTERN);

    // Prisma deleteMany (matching row and 0-row probe)
    await expect(
      prisma.auditEvent.deleteMany({
        where: { id: created.id },
      })
    ).rejects.toThrow(TRIGGER_ERROR_PATTERN);

    await expect(
      prisma.auditEvent.deleteMany({
        where: { id: "non-existent-id" },
      })
    ).rejects.toThrow(TRIGGER_ERROR_PATTERN);

    // Raw SQL UPDATE
    await expect(
      prisma.$executeRaw`UPDATE "AuditEvent" SET "action" = 'RAW_TAMPER' WHERE "id" = ${created.id}`
    ).rejects.toThrow(TRIGGER_ERROR_PATTERN);

    // Raw SQL DELETE
    await expect(
      prisma.$executeRaw`DELETE FROM "AuditEvent" WHERE "id" = ${created.id}`
    ).rejects.toThrow(TRIGGER_ERROR_PATTERN);

    // Raw SQL TRUNCATE
    await expect(
      prisma.$executeRawUnsafe(`TRUNCATE TABLE "AuditEvent"`)
    ).rejects.toThrow(TRIGGER_ERROR_PATTERN);

    // Confirm original record is completely unchanged
    const after = await prisma.auditEvent.findUnique({ where: { id: created.id } });
    expect(after).toMatchObject({
      id: created.id,
      action: "INITIAL_EVENT",
      entityId: "complaint-immutable-1",
      metadata: { original: true },
    });
    expect(await prisma.auditEvent.count()).toBe(1);
  });

  it("rolls back the entire transaction when an AuditEvent mutation is attempted inside prisma.$transaction", async () => {
    const existing = await prisma.auditEvent.create({
      data: {
        actorAccountId: null,
        actorRole: "SYSTEM",
        actorLabel: "System",
        action: "KEEP_ME",
        entityType: "COMPLAINT",
        entityId: "complaint-tx-1",
      },
    });

    await expect(
      prisma.$transaction(async (tx) => {
        await tx.auditEvent.create({
          data: {
            actorAccountId: null,
            actorRole: "SYSTEM",
            actorLabel: "System",
            action: "SHOULD_ROLL_BACK",
            entityType: "COMPLAINT",
            entityId: "complaint-tx-2",
          },
        });
        await tx.auditEvent.delete({ where: { id: existing.id } });
      })
    ).rejects.toThrow(TRIGGER_ERROR_PATTERN);

    // Both the attempted delete and the sibling insert in the failed transaction rolled back
    const all = await prisma.auditEvent.findMany();
    expect(all).toHaveLength(1);
    expect(all[0].id).toBe(existing.id);
    expect(all[0].action).toBe("KEEP_ME");
  });
});
