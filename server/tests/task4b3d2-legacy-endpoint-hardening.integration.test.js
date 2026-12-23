import bcrypt from "bcryptjs";
import request from "supertest";
import { describe, it, expect, beforeEach, afterAll } from "vitest";
import app from "../src/app.js";
import prisma from "../src/db/prisma.js";
import { seedDepartments } from "../prisma/seed-departments.js";
import { seedStaffAccounts } from "../prisma/seed-staff.js";
import {
  addComplaintProgressUpdate,
  updateComplaintStatus,
} from "../src/services/staff-complaint.service.js";
import { TERMINAL_TRACKING_TOKEN_TTL_DAYS } from "../src/utils/tracking-token.js";
import { cleanTestDatabase } from "./helpers/test-db-cleanup.js";

const DAY_MS = 24 * 60 * 60 * 1000;

async function loginAs(email, password = "TestPassword123!") {
  const res = await request(app).post("/api/v1/auth/login").send({ email, password });
  expect(res.status).toBe(200);
  return res.body.data.token;
}

describe("Task 4B-3D-2 — Legacy Endpoint Hardening (PATCH /status & POST /updates)", () => {
  let mgmt;
  let frontDesk;
  let facilityAcct;
  let hkAcct;
  let mgmtToken;
  let frontDeskToken;
  let facilityToken;
  let hkToken;

  beforeEach(async () => {
    await cleanTestDatabase(prisma);
    await seedDepartments({
      extraLegacyKeys: ["MAINTENANCE", "RESERVATIONS", "FINANCE", "FACILITIES"],
    });
    await seedStaffAccounts({ password: "TestPassword123!" });

    const passwordHash = await bcrypt.hash("TestPassword123!", 10);
    frontDesk = await prisma.staffAccount.create({
      data: {
        email: "frontdesk@peniel.example",
        passwordHash,
        role: "FRONT_DESK",
        departmentKey: null,
        displayName: "Front Desk",
        isActive: true,
      },
    });
    facilityAcct = await prisma.staffAccount.create({
      data: {
        email: "facility@peniel.example",
        passwordHash,
        role: "DEPARTMENT",
        departmentKey: "FACILITY",
        displayName: "Facility Department",
        isActive: true,
      },
    });

    mgmt = await prisma.staffAccount.findUnique({ where: { email: "management@peniel.example" } });
    hkAcct = await prisma.staffAccount.findUnique({
      where: { email: "housekeeping@peniel.example" },
    });

    mgmtToken = await loginAs("management@peniel.example");
    frontDeskToken = await loginAs("frontdesk@peniel.example");
    facilityToken = await loginAs("facility@peniel.example");
    hkToken = await loginAs("housekeeping@peniel.example");
  });

  afterAll(async () => {
    await cleanTestDatabase(prisma);
    await prisma.$disconnect();
  });

  async function submitFreshComplaint() {
    const res = await request(app).post("/api/v1/complaints").send({
      guestName: "Adaeze Nwosu",
      roomNumber: "E-210",
      block: "EBENEZER",
      phone: "+2348012345678",
      email: "adaeze@example.com",
      category: "MAINTENANCE_FACILITIES",
      subject: "Bathroom mirror light flickering",
      description: "The vanity light above the bathroom mirror flickers intermittently.",
    });
    expect(res.status).toBe(201);
    const complaint = await prisma.complaint.findUnique({
      where: { reference: res.body.data.reference },
    });
    return {
      complaintId: complaint.id,
      reference: complaint.reference,
      trackingToken: res.body.data.trackingToken,
    };
  }

  describe("1. Legacy PATCH /api/v1/staff/complaints/:id/status hardening", () => {
    it("blocks prohibited transitions, non-Management roles, and non-legacy RESOLVED complaints", async () => {
      const { complaintId } = await submitFreshComplaint();

      // SUBMITTED -> IN_PROGRESS rejected (400)
      expect(
        (
          await request(app)
            .patch(`/api/v1/staff/complaints/${complaintId}/status`)
            .set("Authorization", `Bearer ${mgmtToken}`)
            .send({ status: "IN_PROGRESS" })
        ).status
      ).toBe(400);

      // Any transition to retired RESOLVED rejected (400)
      expect(
        (
          await request(app)
            .patch(`/api/v1/staff/complaints/${complaintId}/status`)
            .set("Authorization", `Bearer ${mgmtToken}`)
            .send({ status: "RESOLVED", resolutionSummary: "Bypass attempt" })
        ).status
      ).toBe(400);

      // SUBMITTED -> CLOSED rejected (409)
      expect(
        (
          await request(app)
            .patch(`/api/v1/staff/complaints/${complaintId}/status`)
            .set("Authorization", `Bearer ${mgmtToken}`)
            .send({ status: "CLOSED" })
        ).status
      ).toBe(409);

      // DEPARTMENT and FRONT_DESK denied (403)
      expect(
        (
          await request(app)
            .patch(`/api/v1/staff/complaints/${complaintId}/status`)
            .set("Authorization", `Bearer ${facilityToken}`)
            .send({ status: "CLOSED" })
        ).status
      ).toBe(403);
      expect(
        (
          await request(app)
            .patch(`/api/v1/staff/complaints/${complaintId}/status`)
            .set("Authorization", `Bearer ${frontDeskToken}`)
            .send({ status: "CLOSED" })
        ).status
      ).toBe(403);

      // RESOLVED record WITH a ComplaintAssignment is rejected (409)
      const { complaintId: withAssignId } = await submitFreshComplaint();
      await prisma.complaint.update({
        where: { id: withAssignId },
        data: { status: "RESOLVED", departmentKey: "FACILITY", resolutionSummary: "Fixed" },
      });
      await prisma.complaintAssignment.create({
        data: {
          complaintId: withAssignId,
          toDepartmentKey: "FACILITY",
          assignedByAccountId: mgmt.id,
          assignedByLabel: mgmt.displayName,
          endedAt: null,
        },
      });
      expect(
        (
          await request(app)
            .patch(`/api/v1/staff/complaints/${withAssignId}/status`)
            .set("Authorization", `Bearer ${mgmtToken}`)
            .send({ status: "CLOSED" })
        ).status
      ).toBe(409);

      // RESOLVED record WITH a ComplaintResolution is rejected (409)
      const { complaintId: withResId } = await submitFreshComplaint();
      await prisma.complaint.update({
        where: { id: withResId },
        data: { status: "RESOLVED", departmentKey: "MAINTENANCE", resolutionSummary: "Fixed" },
      });
      await prisma.complaintResolution.create({
        data: {
          complaintId: withResId,
          summary: "Fixed light fixture.",
          submittedByAccountId: facilityAcct.id,
          submittedByLabel: facilityAcct.displayName,
          status: "PENDING",
        },
      });
      expect(
        (
          await request(app)
            .patch(`/api/v1/staff/complaints/${withResId}/status`)
            .set("Authorization", `Bearer ${mgmtToken}`)
            .send({ status: "CLOSED" })
        ).status
      ).toBe(409);

      // REJECTED and CLOSED complaints cannot be reopened
      await request(app)
        .post(`/api/v1/staff/complaints/${complaintId}/reject`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .send({ reason: "Duplicate report" });
      expect(
        (
          await request(app)
            .patch(`/api/v1/staff/complaints/${complaintId}/status`)
            .set("Authorization", `Bearer ${mgmtToken}`)
            .send({ status: "IN_PROGRESS" })
        ).status
      ).toBe(400);
      expect(
        (
          await request(app)
            .patch(`/api/v1/staff/complaints/${complaintId}/status`)
            .set("Authorization", `Bearer ${mgmtToken}`)
            .send({ status: "CLOSED" })
        ).status
      ).toBe(409);
    });

    it("permits Management legacy RESOLVED -> CLOSED exception with 30-day expiry, audit rollback, concurrency guard, and zero guest emails", async () => {
      const { complaintId } = await submitFreshComplaint();

      // Historical legacy RESOLVED record (0 assignments, 0 resolutions)
      await prisma.complaint.update({
        where: { id: complaintId },
        data: {
          status: "RESOLVED",
          departmentKey: "MAINTENANCE",
          resolutionSummary: "Legacy electrician replaced LED driver.",
          resolvedAt: new Date(Date.now() - 3600 * 1000),
        },
      });

      // Audit failure rolls back legacy closure
      await expect(
        updateComplaintStatus(
          mgmt,
          complaintId,
          { status: "CLOSED" },
          {
            auditRecorder: async () => {
              throw new Error("Simulated legacy close audit failure");
            },
          }
        )
      ).rejects.toThrow("Simulated legacy close audit failure");

      const afterRollback = await prisma.complaint.findUnique({ where: { id: complaintId } });
      expect(afterRollback.status).toBe("RESOLVED");
      expect(afterRollback.closedAt).toBeNull();
      expect(afterRollback.version).toBe(1);

      // Concurrent legacy closure attempts: exactly one succeeds (200), one gets 409
      const notifCountBefore = await prisma.notification.count({ where: { complaintId } });
      const beforeClose = Date.now();
      const [closeA, closeB] = await Promise.all([
        request(app)
          .patch(`/api/v1/staff/complaints/${complaintId}/status`)
          .set("Authorization", `Bearer ${mgmtToken}`)
          .set("X-Request-Id", "req-legacy-close-1")
          .send({ status: "CLOSED", note: "Closing historical resolved ticket." }),
        request(app)
          .patch(`/api/v1/staff/complaints/${complaintId}/status`)
          .set("Authorization", `Bearer ${mgmtToken}`)
          .set("X-Request-Id", "req-legacy-close-2")
          .send({ status: "CLOSED" }),
      ]);

      expect([closeA.status, closeB.status].sort()).toEqual([200, 409]);

      const closed = await prisma.complaint.findUnique({ where: { id: complaintId } });
      expect(closed.status).toBe("CLOSED");
      expect(closed.closedAt).toBeTruthy();
      expect(closed.version).toBe(2);

      const expiryMs = closed.trackingTokenExpiresAt.getTime();
      expect(expiryMs).toBeGreaterThanOrEqual(
        beforeClose + TERMINAL_TRACKING_TOKEN_TTL_DAYS * DAY_MS - 5000
      );
      expect(expiryMs).toBeLessThanOrEqual(
        Date.now() + TERMINAL_TRACKING_TOKEN_TTL_DAYS * DAY_MS + 5000
      );

      // Zero fabricated assignments/resolutions and zero new guest notifications
      expect(await prisma.complaintAssignment.count({ where: { complaintId } })).toBe(0);
      expect(await prisma.complaintResolution.count({ where: { complaintId } })).toBe(0);
      expect(await prisma.notification.count({ where: { complaintId } })).toBe(notifCountBefore);

      // Exactly one COMPLAINT_CLOSED audit event
      const closeAudits = await prisma.auditEvent.findMany({
        where: { entityId: complaintId, action: "COMPLAINT_CLOSED" },
      });
      expect(closeAudits).toHaveLength(1);
      expect(closeAudits[0].metadata).toMatchObject({
        fromStatus: "RESOLVED",
        toStatus: "CLOSED",
        legacyClosure: true,
        version: 2,
      });
    });
  });

  describe("2. Hardened POST /api/v1/staff/complaints/:id/updates", () => {
    it("enforces role visibility boundaries, terminal communication rules, safe projections, zero auto-emails, and audit rollback", async () => {
      const { complaintId, trackingToken } = await submitFreshComplaint();

      // Assign to FACILITY and start work
      await request(app)
        .post(`/api/v1/staff/complaints/${complaintId}/assign`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .send({ departmentKey: "FACILITY" });
      await request(app)
        .post(`/api/v1/staff/complaints/${complaintId}/start-work`)
        .set("Authorization", `Bearer ${facilityToken}`);

      const notifCountBefore = await prisma.notification.count({ where: { complaintId } });

      // All DEPARTMENT POST /updates calls are rejected with 403 (INTERNAL retired per COMM-7)
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/complaints/${complaintId}/updates`)
            .set("Authorization", `Bearer ${hkToken}`)
            .send({ message: "Housekeeping cannot note here." })
        ).status
      ).toBe(403);

      expect(
        (
          await request(app)
            .post(`/api/v1/staff/complaints/${complaintId}/updates`)
            .set("Authorization", `Bearer ${facilityToken}`)
            .send({ visibility: "GUEST_VISIBLE", message: "Trying to message guest directly." })
        ).status
      ).toBe(403);

      expect(
        (
          await request(app)
            .post(`/api/v1/staff/complaints/${complaintId}/updates`)
            .set("Authorization", `Bearer ${facilityToken}`)
            .send({ message: "Omitted visibility internal note must be retired." })
        ).status
      ).toBe(403);

      expect(
        (
          await request(app)
            .post(`/api/v1/staff/complaints/${complaintId}/updates`)
            .set("Authorization", `Bearer ${facilityToken}`)
            .send({ visibility: "INTERNAL", message: "Explicit internal note must be retired." })
        ).status
      ).toBe(403);

      // Front Desk & Management are rejected with 400 (errors.visibility) when omitting visibility or requesting INTERNAL
      const fdOmitted = await request(app)
        .post(`/api/v1/staff/complaints/${complaintId}/updates`)
        .set("Authorization", `Bearer ${frontDeskToken}`)
        .send({ message: "Omitted visibility should fail." });
      expect(fdOmitted.status).toBe(400);
      expect(fdOmitted.body.errors?.visibility).toBeTruthy();

      const fdInternal = await request(app)
        .post(`/api/v1/staff/complaints/${complaintId}/updates`)
        .set("Authorization", `Bearer ${frontDeskToken}`)
        .send({ visibility: "INTERNAL", message: "Explicit internal note should fail." });
      expect(fdInternal.status).toBe(400);
      expect(fdInternal.body.errors?.visibility).toBeTruthy();

      const mgmtInternal = await request(app)
        .post(`/api/v1/staff/complaints/${complaintId}/updates`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .send({ visibility: "INTERNAL", message: "Management internal note should fail." });
      expect(mgmtInternal.status).toBe(400);
      expect(mgmtInternal.body.errors?.visibility).toBeTruthy();

      // Seed historical INTERNAL rows directly to verify guest tracking never leaks them
      const deptInternalText = "DEPT_INTERNAL_SECRET: Ordered replacement transformer.";
      const fdInternalText = "FD_INTERNAL_SECRET: Guest called reception.";
      await prisma.complaintUpdate.createMany({
        data: [
          {
            complaintId,
            authorAccountId: facilityAcct.id,
            authorRole: "DEPARTMENT",
            authorLabel: facilityAcct.displayName,
            visibility: "INTERNAL",
            kind: "NOTE",
            message: deptInternalText,
          },
          {
            complaintId,
            authorAccountId: frontDesk.id,
            authorRole: "FRONT_DESK",
            authorLabel: frontDesk.displayName,
            visibility: "INTERNAL",
            kind: "NOTE",
            message: fdInternalText,
          },
        ],
      });

      // Audit failure rolls back GUEST_VISIBLE update creation
      await expect(
        addComplaintProgressUpdate(
          mgmt,
          complaintId,
          { visibility: "GUEST_VISIBLE", message: "This update must roll back cleanly." },
          {
            auditRecorder: async () => {
              throw new Error("Simulated update audit failure");
            },
          }
        )
      ).rejects.toThrow("Simulated update audit failure");
      expect(await prisma.complaintUpdate.count({ where: { complaintId } })).toBe(2);

      // Front Desk CAN post GUEST_VISIBLE updates (safe projection omits authorAccountId/phone/email)
      const fdPublicText = "Front Desk update: our technician is replacing the vanity light today.";
      const fdPublic = await request(app)
        .post(`/api/v1/staff/complaints/${complaintId}/updates`)
        .set("Authorization", `Bearer ${frontDeskToken}`)
        .set("X-Request-Id", "req-upd-fd")
        .send({ visibility: "GUEST_VISIBLE", message: fdPublicText });
      expect(fdPublic.status).toBe(201);
      expect(fdPublic.body.data.visibility).toBe("GUEST_VISIBLE");
      expect(fdPublic.body.data.authorAccountId).toBeUndefined();
      expect(fdPublic.body.data.phone).toBeUndefined();
      expect(fdPublic.body.data.email).toBeUndefined();

      // Close complaint via v2 workflow
      await request(app)
        .post(`/api/v1/staff/complaints/${complaintId}/resolutions`)
        .set("Authorization", `Bearer ${facilityToken}`)
        .send({ summary: "Replaced vanity light fixture and tested." });
      await request(app)
        .post(`/api/v1/staff/complaints/${complaintId}/resolutions/approve`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .send({});

      // Department cannot add updates to CLOSED complaint (403)
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/complaints/${complaintId}/updates`)
            .set("Authorization", `Bearer ${facilityToken}`)
            .send({ message: "Trying to note after close." })
        ).status
      ).toBe(403);

      // Management & Front Desk CAN post GUEST_VISIBLE updates on CLOSED complaint without reopening it (WF-4)
      const mgmtPostCloseText = "Management follow-up: please let us know if anything else arises.";
      const mgmtPostClose = await request(app)
        .post(`/api/v1/staff/complaints/${complaintId}/updates`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .send({ visibility: "GUEST_VISIBLE", message: mgmtPostCloseText });
      expect(mgmtPostClose.status).toBe(201);

      // Front Desk INTERNAL on CLOSED complaint is rejected (400)
      const fdPostClose = await request(app)
        .post(`/api/v1/staff/complaints/${complaintId}/updates`)
        .set("Authorization", `Bearer ${frontDeskToken}`)
        .send({ visibility: "INTERNAL", message: "Post-close courtesy call logged." });
      expect(fdPostClose.status).toBe(400);

      expect((await prisma.complaint.findUnique({ where: { id: complaintId } })).status).toBe(
        "CLOSED"
      );

      // Management & Front Desk CAN also post GUEST_VISIBLE updates on REJECTED complaint without reopening it
      const { complaintId: rejectedId } = await submitFreshComplaint();
      await request(app)
        .post(`/api/v1/staff/complaints/${rejectedId}/reject`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .send({ reason: "Internal duplicate reason" });

      expect(
        (
          await request(app)
            .post(`/api/v1/staff/complaints/${rejectedId}/updates`)
            .set("Authorization", `Bearer ${frontDeskToken}`)
            .send({
              visibility: "GUEST_VISIBLE",
              message: "We are handling this under your existing active reference.",
            })
        ).status
      ).toBe(201);
      expect((await prisma.complaint.findUnique({ where: { id: rejectedId } })).status).toBe(
        "REJECTED"
      );

      // Zero automatic GUEST_* emails queued from any POST /updates call
      const guestProgressNotifs = await prisma.notification.count({
        where: {
          complaintId,
          type: { in: ["GUEST_PROGRESS_UPDATE", "GUEST_STATUS_UPDATE", "GUEST_CLOSED"] },
        },
      });
      expect(guestProgressNotifs).toBe(0);
      // Only INTERNAL_RESOLUTION_SUBMITTED was added after notifCountBefore (not from updates)
      expect(await prisma.notification.count({ where: { complaintId } })).toBe(
        notifCountBefore + 1
      );

      // Guest tracking sees ONLY the 2 GUEST_VISIBLE updates and zero seeded historical INTERNAL notes
      const trackRes = await request(app).get(`/api/v1/tracking/token/${trackingToken}`);
      expect(trackRes.status).toBe(200);
      expect(trackRes.body.data.updates.map((u) => u.message)).toEqual([
        fdPublicText,
        mgmtPostCloseText,
      ]);
      expect(JSON.stringify(trackRes.body)).not.toContain("DEPT_INTERNAL_SECRET");
      expect(JSON.stringify(trackRes.body)).not.toContain("FD_INTERNAL_SECRET");

      // Audit events recorded for the 2 committed GUEST_VISIBLE updates on complaintId, without message bodies
      const updateAudits = await prisma.auditEvent.findMany({
        where: { entityId: complaintId, action: "COMPLAINT_UPDATE_ADDED" },
      });
      expect(updateAudits).toHaveLength(2);
      expect(JSON.stringify(updateAudits)).not.toContain("DEPT_INTERNAL_SECRET");
    });
  });
});
