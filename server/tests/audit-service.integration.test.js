import { describe, it, expect, beforeEach, afterAll } from "vitest";
import bcrypt from "bcryptjs";
import prisma from "../src/db/prisma.js";
import { seedDepartments } from "../prisma/seed-departments.js";
import { seedStaffAccounts } from "../prisma/seed-staff.js";
import { cleanTestDatabase } from "./helpers/test-db-cleanup.js";
import {
  ANONYMOUS_ACTOR,
  AUDIT_ACTIONS,
  AUDIT_ENTITY_TYPES,
  SYSTEM_ACTOR,
  buildStaffActor,
  recordAuditEvent,
  recordStandaloneAuditEvent,
} from "../src/services/audit.service.js";

const TRIGGER_ERROR_PATTERN =
  /AuditEvent records are append-only and cannot be modified, deleted, or truncated/i;

describe("Phase 3B — Central AuditEvent service integration tests", () => {
  beforeEach(async () => {
    await cleanTestDatabase(prisma);
  });

  afterAll(async () => {
    await cleanTestDatabase(prisma);
    await prisma.$disconnect();
  });

  describe("Successful insertion & M6a compatibility", () => {
    it("records AuditEvents for MANAGEMENT, FRONT_DESK, DEPARTMENT, SYSTEM, and ANONYMOUS actors with optional requestId and safe metadata", async () => {
      await seedStaffAccounts({ password: "TestPassword123!" });
      const mgmt = await prisma.staffAccount.findFirst({ where: { role: "MANAGEMENT" } });
      const dept = await prisma.staffAccount.findFirst({ where: { role: "DEPARTMENT" } });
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

      const created = await prisma.$transaction(async (tx) => {
        const e1 = await recordAuditEvent(tx, {
          actor: buildStaffActor(mgmt),
          action: AUDIT_ACTIONS.COMPLAINT_ASSIGNED,
          entityType: AUDIT_ENTITY_TYPES.COMPLAINT,
          entityId: "comp-1",
          metadata: {
            fromDepartmentKey: null,
            toDepartmentKey: "HOUSEKEEPING",
            nested: { level2: { ok: true } },
          },
          requestId: "  req-123  ",
        });

        const e2 = await recordAuditEvent(tx, {
          actor: buildStaffActor(frontDesk),
          action: AUDIT_ACTIONS.GUEST_EMAIL_QUEUED,
          entityType: AUDIT_ENTITY_TYPES.COMPLAINT,
          entityId: "comp-1",
          metadata: { notificationId: "notif-1", visibility: "GUEST_VISIBLE" },
        });

        const e3 = await recordAuditEvent(tx, {
          actor: buildStaffActor(dept),
          action: AUDIT_ACTIONS.COMPLAINT_RESOLUTION_PROPOSED,
          entityType: AUDIT_ENTITY_TYPES.COMPLAINT,
          entityId: "comp-1",
          metadata: { fromStatus: "IN_PROGRESS", toStatus: "RESOLUTION_SUBMITTED" },
          requestId: null,
        });

        const e4 = await recordAuditEvent(tx, {
          actor: SYSTEM_ACTOR,
          action: AUDIT_ACTIONS.COMPLAINT_SUBMITTED,
          entityType: AUDIT_ENTITY_TYPES.COMPLAINT,
          entityId: "comp-1",
        });

        return [e1, e2, e3, e4];
      });

      const e5 = await recordStandaloneAuditEvent({
        actor: ANONYMOUS_ACTOR,
        action: AUDIT_ACTIONS.LOGIN_FAILED,
        entityType: AUDIT_ENTITY_TYPES.STAFF_ACCOUNT,
        entityId: "unknown",
        metadata: { reasonCode: "INVALID_CREDENTIALS" },
        requestId: "req-anon-1",
      });

      expect(created[0]).toMatchObject({
        actorAccountId: mgmt.id,
        actorRole: "MANAGEMENT",
        actorLabel: mgmt.displayName,
        action: "COMPLAINT_ASSIGNED",
        requestId: "req-123",
      });
      expect(created[1]).toMatchObject({
        actorAccountId: frontDesk.id,
        actorRole: "FRONT_DESK",
        actorLabel: "Front Desk",
        requestId: null,
      });
      expect(created[2]).toMatchObject({
        actorAccountId: dept.id,
        actorRole: "DEPARTMENT",
        actorLabel: dept.displayName,
        requestId: null,
      });
      expect(created[3]).toMatchObject({
        actorAccountId: null,
        actorRole: "SYSTEM",
        actorLabel: "System",
      });
      expect(e5).toMatchObject({
        actorAccountId: null,
        actorRole: "ANONYMOUS",
        actorLabel: "Unauthenticated",
        action: "LOGIN_FAILED",
        requestId: "req-anon-1",
      });
      expect(await prisma.auditEvent.count()).toBe(5);

      // Confirm M6a triggers remain active after service INSERTs
      await expect(
        prisma.auditEvent.delete({ where: { id: e5.id } })
      ).rejects.toThrow(TRIGGER_ERROR_PATTERN);
    });
  });

  describe("Transaction enforcement & atomicity", () => {
    it("rejects missing transaction client and rejects the root Prisma client", async () => {
      const payload = {
        actor: SYSTEM_ACTOR,
        action: AUDIT_ACTIONS.COMPLAINT_SUBMITTED,
        entityType: AUDIT_ENTITY_TYPES.COMPLAINT,
        entityId: "comp-tx-err",
      };

      await expect(recordAuditEvent(undefined, payload)).rejects.toThrow(
        /interactive transaction client/i
      );
      await expect(recordAuditEvent(null, payload)).rejects.toThrow(
        /interactive transaction client/i
      );
      await expect(recordAuditEvent(prisma, payload)).rejects.toThrow(
        /not the root Prisma client/i
      );
      expect(await prisma.auditEvent.count()).toBe(0);
    });

    it("rolls back uncommitted audit insert when enclosing transaction fails", async () => {
      await expect(
        prisma.$transaction(async (tx) => {
          await recordAuditEvent(tx, {
            actor: SYSTEM_ACTOR,
            action: AUDIT_ACTIONS.FEEDBACK_SUBMITTED,
            entityType: AUDIT_ENTITY_TYPES.FEEDBACK,
            entityId: "fb-rollback-1",
          });
          throw new Error("Simulated downstream failure");
        })
      ).rejects.toThrow("Simulated downstream failure");

      expect(await prisma.auditEvent.count()).toBe(0);
    });

    it("propagates DB insertion error and rolls back sibling business mutation", async () => {
      await seedDepartments();

      await expect(
        prisma.$transaction(async (tx) => {
          await tx.feedback.create({
            data: {
              reference: "FB-20261215-ROLL01",
              kind: "GENERAL",
              topic: "Services",
              message: "Should be rolled back when audit fails.",
            },
          });

          // Non-existent actorAccountId triggers FK violation on AuditEvent
          await recordAuditEvent(tx, {
            actorAccountId: "00000000-0000-0000-0000-000000000000",
            actorRole: "MANAGEMENT",
            actorLabel: "Ghost Management",
            action: AUDIT_ACTIONS.FEEDBACK_STATUS_CHANGED,
            entityType: AUDIT_ENTITY_TYPES.FEEDBACK,
            entityId: "fb-1",
          });
        })
      ).rejects.toThrow();

      expect(await prisma.feedback.count()).toBe(0);
      expect(await prisma.auditEvent.count()).toBe(0);
    });
  });

  describe("Actor & requestId validation", () => {
    it("rejects invalid actors, invalid role/accountId combinations, and unauthorized ANONYMOUS actions before DB insert", async () => {
      expect(() => buildStaffActor(null)).toThrow(/Valid authenticated staff user/i);
      expect(() => buildStaffActor({ id: "", role: "MANAGEMENT", displayName: "Mgmt" })).toThrow(
        /non-empty user\.id/i
      );
      expect(() => buildStaffActor({ id: "u1", role: "SYSTEM", displayName: "Sys" })).toThrow(
        /Invalid staff actor role/i
      );
      expect(() => buildStaffActor({ id: "u1", role: "DEPARTMENT", displayName: "   " })).toThrow(
        /non-empty user\.displayName/i
      );

      await prisma.$transaction(async (tx) => {
        // Missing actor
        await expect(
          recordAuditEvent(tx, {
            action: AUDIT_ACTIONS.COMPLAINT_SUBMITTED,
            entityType: AUDIT_ENTITY_TYPES.COMPLAINT,
            entityId: "c1",
          })
        ).rejects.toThrow(/Invalid audit actorRole/i);

        // Staff without accountId
        await expect(
          recordAuditEvent(tx, {
            actorAccountId: null,
            actorRole: "DEPARTMENT",
            actorLabel: "Housekeeping",
            action: AUDIT_ACTIONS.COMPLAINT_UPDATE_ADDED,
            entityType: AUDIT_ENTITY_TYPES.COMPLAINT,
            entityId: "c1",
          })
        ).rejects.toThrow(/requires a non-empty actorAccountId/i);

        // Staff without label
        await expect(
          recordAuditEvent(tx, {
            actorAccountId: "acct-1",
            actorRole: "MANAGEMENT",
            actorLabel: " ",
            action: AUDIT_ACTIONS.COMPLAINT_ASSIGNED,
            entityType: AUDIT_ENTITY_TYPES.COMPLAINT,
            entityId: "c1",
          })
        ).rejects.toThrow(/non-empty actorLabel/i);

        // SYSTEM with non-null accountId
        await expect(
          recordAuditEvent(tx, {
            actorAccountId: "acct-1",
            actorRole: "SYSTEM",
            actorLabel: "System",
            action: AUDIT_ACTIONS.COMPLAINT_SUBMITTED,
            entityType: AUDIT_ENTITY_TYPES.COMPLAINT,
            entityId: "c1",
          })
        ).rejects.toThrow(/must have actorAccountId set to null/i);

        // ANONYMOUS with non-null accountId
        await expect(
          recordAuditEvent(tx, {
            actorAccountId: "acct-1",
            actorRole: "ANONYMOUS",
            actorLabel: "Unauthenticated",
            action: AUDIT_ACTIONS.LOGIN_FAILED,
            entityType: AUDIT_ENTITY_TYPES.STAFF_ACCOUNT,
            entityId: "unknown",
          })
        ).rejects.toThrow(/must have actorAccountId set to null/i);

        // ANONYMOUS used for unauthorized action
        await expect(
          recordAuditEvent(tx, {
            actor: ANONYMOUS_ACTOR,
            action: AUDIT_ACTIONS.COMPLAINT_ASSIGNED,
            entityType: AUDIT_ENTITY_TYPES.COMPLAINT,
            entityId: "c1",
          })
        ).rejects.toThrow(/ANONYMOUS actor is not permitted/i);

        // requestId exceeding 100 chars
        await expect(
          recordAuditEvent(tx, {
            actor: SYSTEM_ACTOR,
            action: AUDIT_ACTIONS.COMPLAINT_SUBMITTED,
            entityType: AUDIT_ENTITY_TYPES.COMPLAINT,
            entityId: "c1",
            requestId: "x".repeat(101),
          })
        ).rejects.toThrow(/100 characters or fewer/i);
      });

      expect(await prisma.auditEvent.count()).toBe(0);
    });
  });

  describe("Metadata security & validation", () => {
    it("rejects forbidden keys (top-level, nested, case-insensitive), oversized metadata, excessive nesting, and non-plain objects", async () => {
      const base = {
        actor: SYSTEM_ACTOR,
        action: AUDIT_ACTIONS.COMPLAINT_SUBMITTED,
        entityType: AUDIT_ENTITY_TYPES.COMPLAINT,
        entityId: "c-meta",
      };

      const badMetadatas = [
        { password: "secret" },
        { nested: { token: "abc" } },
        { TRACKINGURL: "https://example.com/track?token=abc" },
        { Email: "guest@example.com" },
        { nested: { Phone: "+2348012345678" } },
        { guestName: "Jane Doe" },
        { description: "Complaint text" },
        { message: "Body text" },
        { big: "a".repeat(4100) },
        { l1: { l2: { l3: { l4: "too deep" } } } },
        ["array-not-plain-object"],
        new Date(),
        { createdAt: new Date() },
      ];

      await prisma.$transaction(async (tx) => {
        for (const metadata of badMetadatas) {
          await expect(recordAuditEvent(tx, { ...base, metadata })).rejects.toThrow();
        }
      });

      // Confirm zero rows were inserted
      expect(await prisma.auditEvent.count()).toBe(0);
    });
  });
});
