import bcrypt from "bcryptjs";
import request from "supertest";
import { describe, it, expect, beforeEach, afterAll } from "vitest";
import app from "../src/app.js";
import prisma from "../src/db/prisma.js";
import { seedDepartments } from "../prisma/seed-departments.js";
import { seedStaffAccounts } from "../prisma/seed-staff.js";
import { resolveDepartmentRecipients } from "../src/config/complaint-routing.js";
import {
  assignComplaintToDepartment,
  reassignComplaintToDepartment,
  rejectSubmittedComplaint,
} from "../src/services/staff-complaint.service.js";
import { TERMINAL_TRACKING_TOKEN_TTL_DAYS } from "../src/utils/tracking-token.js";
import { cleanTestDatabase } from "./helpers/test-db-cleanup.js";

const DAY_MS = 24 * 60 * 60 * 1000;

async function loginAs(email, password = "TestPassword123!") {
  const res = await request(app).post("/api/v1/auth/login").send({ email, password });
  expect(res.status).toBe(200);
  return res.body.data.token;
}

describe("Task 4B-3C — Management Assignment, Reassignment & Rejection", () => {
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
      roomNumber: "B-14",
      block: "ELIM",
      phone: "+2348012345678",
      email: "adaeze@example.com",
      category: "MAINTENANCE_FACILITIES",
      subject: "Bathroom exhaust fan noisy",
      description: "The bathroom exhaust fan makes a loud vibrating noise whenever switched on.",
    });
    expect(res.status).toBe(201);
    const complaint = await prisma.complaint.findUnique({
      where: { reference: res.body.data.reference },
    });
    return {
      complaint,
      reference: res.body.data.reference,
      trackingToken: res.body.data.trackingToken,
    };
  }

  describe("1. Initial assignment (SUBMITTED -> ASSIGNED)", () => {
    it("assigns a SUBMITTED complaint, increments version, writes history/audit/notification, and rejects invalid attempts", async () => {
      const { complaint } = await submitFreshComplaint();
      expect(complaint.status).toBe("SUBMITTED");
      expect(complaint.departmentKey).toBeNull();
      expect(complaint.version).toBe(1);

      // Non-Management roles rejected
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/complaints/${complaint.id}/assign`)
            .set("Authorization", `Bearer ${facilityToken}`)
            .send({ departmentKey: "FACILITY" })
        ).status
      ).toBe(403);
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/complaints/${complaint.id}/assign`)
            .set("Authorization", `Bearer ${frontDeskToken}`)
            .send({ departmentKey: "FACILITY" })
        ).status
      ).toBe(403);
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/complaints/${complaint.id}/assign`)
            .send({ departmentKey: "FACILITY" })
        ).status
      ).toBe(401);

      // Direct service call enforces Management role
      await expect(
        assignComplaintToDepartment(facilityAcct, complaint.id, { departmentKey: "FACILITY" })
      ).rejects.toMatchObject({ statusCode: 403 });

      // Rejects unknown, legacy, FRONT_DESK, and inactive departments
      for (const badDept of ["UNKNOWN_DEPT", "MAINTENANCE", "FRONT_DESK"]) {
        const res = await request(app)
          .post(`/api/v1/staff/complaints/${complaint.id}/assign`)
          .set("Authorization", `Bearer ${mgmtToken}`)
          .send({ departmentKey: badDept });
        expect(res.status).toBe(400);
      }

      await prisma.department.update({
        where: { key: "LAUNDRY" },
        data: { isActive: false },
      });
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/complaints/${complaint.id}/assign`)
            .set("Authorization", `Bearer ${mgmtToken}`)
            .send({ departmentKey: "LAUNDRY" })
        ).status
      ).toBe(400);

      // Valid assignment (without mandatory reason)
      const assignRes = await request(app)
        .post(`/api/v1/staff/complaints/${complaint.id}/assign`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .set("X-Request-Id", "req-assign-1")
        .send({ departmentKey: "FACILITY" });

      expect(assignRes.status).toBe(200);
      expect(assignRes.body.data.status).toBe("ASSIGNED");
      expect(assignRes.body.data.departmentKey).toBe("FACILITY");
      expect(assignRes.body.data.version).toBe(2);
      expect(assignRes.body.data.assignments).toHaveLength(1);
      expect(assignRes.body.data.assignments[0]).toMatchObject({
        fromDepartmentKey: null,
        toDepartmentKey: "FACILITY",
        endedAt: null,
      });
      expect(assignRes.body.data.trackingTokenHash).toBeUndefined();

      // Already-assigned complaint cannot be assigned again
      const repeatAssign = await request(app)
        .post(`/api/v1/staff/complaints/${complaint.id}/assign`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .send({ departmentKey: "HOUSEKEEPING" });
      expect(repeatAssign.status).toBe(409);

      // Verify status history, audit event, and department outbox notification
      const history = await prisma.complaintStatusHistory.findMany({
        where: { complaintId: complaint.id },
        orderBy: { createdAt: "asc" },
      });
      expect(history.map((h) => h.toStatus)).toEqual(["SUBMITTED", "ASSIGNED"]);

      const audits = await prisma.auditEvent.findMany({
        where: { entityId: complaint.id, action: "COMPLAINT_ASSIGNED" },
      });
      expect(audits).toHaveLength(1);
      expect(audits[0]).toMatchObject({
        actorAccountId: mgmt.id,
        actorRole: "MANAGEMENT",
        requestId: "req-assign-1",
      });
      expect(audits[0].metadata).toMatchObject({
        fromStatus: "SUBMITTED",
        toStatus: "ASSIGNED",
        departmentKey: "FACILITY",
        version: 2,
      });

      const expectedRecipients = resolveDepartmentRecipients("FACILITY");
      const assignNotifs = await prisma.notification.findMany({
        where: { complaintId: complaint.id, type: "INTERNAL_COMPLAINT_ASSIGNED" },
      });
      expect(assignNotifs).toHaveLength(1);
      expect(assignNotifs[0].toEmail).toBe(expectedRecipients.to);
      expect(assignNotifs[0].ccEmails).toEqual(expectedRecipients.cc);
    });
  });

  describe("2. Reassignment (ASSIGNED / IN_PROGRESS -> ASSIGNED)", () => {
    it("reassigns from ASSIGNED and IN_PROGRESS, ends prior assignment, revokes old dept access, and blocks same-dept or pending-resolution reassignment", async () => {
      const { complaint } = await submitFreshComplaint();

      // Initial assign to FACILITY
      const assignRes = await request(app)
        .post(`/api/v1/staff/complaints/${complaint.id}/assign`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .send({ departmentKey: "FACILITY" });
      expect(assignRes.status).toBe(200);

      // Non-Management cannot reassign
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/complaints/${complaint.id}/reassign`)
            .set("Authorization", `Bearer ${facilityToken}`)
            .send({ departmentKey: "HOUSEKEEPING", reason: "Wrong team" })
        ).status
      ).toBe(403);
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/complaints/${complaint.id}/reassign`)
            .set("Authorization", `Bearer ${frontDeskToken}`)
            .send({ departmentKey: "HOUSEKEEPING", reason: "Wrong team" })
        ).status
      ).toBe(403);

      // Same-department reassignment rejected
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/complaints/${complaint.id}/reassign`)
            .set("Authorization", `Bearer ${mgmtToken}`)
            .send({ departmentKey: "FACILITY", reason: "Still facility" })
        ).status
      ).toBe(400);

      // Missing reason rejected
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/complaints/${complaint.id}/reassign`)
            .set("Authorization", `Bearer ${mgmtToken}`)
            .send({ departmentKey: "HOUSEKEEPING", reason: "   " })
        ).status
      ).toBe(400);

      // Reassign from ASSIGNED: FACILITY -> HOUSEKEEPING
      const reassign1 = await request(app)
        .post(`/api/v1/staff/complaints/${complaint.id}/reassign`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .set("X-Request-Id", "req-reassign-1")
        .send({ departmentKey: "HOUSEKEEPING", reason: "Housekeeping inspection first" });

      expect(reassign1.status).toBe(200);
      expect(reassign1.body.data.status).toBe("ASSIGNED");
      expect(reassign1.body.data.departmentKey).toBe("HOUSEKEEPING");
      expect(reassign1.body.data.version).toBe(3);
      expect(reassign1.body.data.assignments).toHaveLength(2);
      expect(reassign1.body.data.assignments[0].endedAt).toBeTruthy();
      expect(reassign1.body.data.assignments[1]).toMatchObject({
        fromDepartmentKey: "FACILITY",
        toDepartmentKey: "HOUSEKEEPING",
        endedAt: null,
      });

      // Previous department (FACILITY) immediately loses access (404), new department (HOUSEKEEPING) gains access (200)
      expect(
        (
          await request(app)
            .get(`/api/v1/staff/complaints/${complaint.id}`)
            .set("Authorization", `Bearer ${facilityToken}`)
        ).status
      ).toBe(404);
      expect(
        (
          await request(app)
            .get(`/api/v1/staff/complaints/${complaint.id}`)
            .set("Authorization", `Bearer ${hkToken}`)
        ).status
      ).toBe(200);

      // Simulate IN_PROGRESS and reassign HOUSEKEEPING -> SECURITY
      await prisma.complaint.update({
        where: { id: complaint.id },
        data: { status: "IN_PROGRESS" },
      });

      const reassign2 = await request(app)
        .post(`/api/v1/staff/complaints/${complaint.id}/reassign`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .send({ departmentKey: "SECURITY", reason: "Safety review needed" });

      expect(reassign2.status).toBe(200);
      expect(reassign2.body.data.status).toBe("ASSIGNED");
      expect(reassign2.body.data.departmentKey).toBe("SECURITY");
      expect(reassign2.body.data.version).toBe(4);
      expect(reassign2.body.data.assignments).toHaveLength(3);
      expect(reassign2.body.data.assignments[1].endedAt).toBeTruthy();
      expect(reassign2.body.data.assignments[2].endedAt).toBeNull();

      // Verify notifications queued only for the newly assigned departments (FACILITY, HOUSEKEEPING, SECURITY in order)
      const assignNotifs = await prisma.notification.findMany({
        where: { complaintId: complaint.id, type: "INTERNAL_COMPLAINT_ASSIGNED" },
        orderBy: { createdAt: "asc" },
      });
      expect(assignNotifs.map((n) => n.toEmail)).toEqual([
        resolveDepartmentRecipients("FACILITY").to,
        resolveDepartmentRecipients("HOUSEKEEPING").to,
        resolveDepartmentRecipients("SECURITY").to,
      ]);

      // Reassignment during pending resolution review is rejected (409)
      await prisma.complaint.update({
        where: { id: complaint.id },
        data: { status: "RESOLUTION_SUBMITTED" },
      });
      await prisma.complaintResolution.create({
        data: {
          complaintId: complaint.id,
          summary: "Checked safety issue.",
          submittedByAccountId: hkAcct.id,
          submittedByLabel: hkAcct.displayName,
          status: "PENDING",
        },
      });

      const duringResolution = await request(app)
        .post(`/api/v1/staff/complaints/${complaint.id}/reassign`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .send({ departmentKey: "FACILITY", reason: "Try reassign during review" });
      expect(duringResolution.status).toBe(409);
    });

    it("reassigns a legacy IN_PROGRESS complaint with zero prior assignment rows without fabricating history", async () => {
      const { complaint } = await submitFreshComplaint();
      await prisma.complaint.update({
        where: { id: complaint.id },
        data: { status: "IN_PROGRESS", departmentKey: "MAINTENANCE" },
      });

      const res = await request(app)
        .post(`/api/v1/staff/complaints/${complaint.id}/reassign`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .send({ departmentKey: "FACILITY", reason: "Migrate active legacy ticket to Facility" });

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe("ASSIGNED");
      expect(res.body.data.departmentKey).toBe("FACILITY");
      expect(res.body.data.assignments).toHaveLength(1);
      expect(res.body.data.assignments[0]).toMatchObject({
        fromDepartmentKey: "MAINTENANCE",
        toDepartmentKey: "FACILITY",
        endedAt: null,
      });
    });
  });

  describe("3. Rejection (SUBMITTED -> REJECTED)", () => {
    it("rejects SUBMITTED complaints with private reason, sets 30-day terminal expiry, sends no emails, and hides reason from guest/dept", async () => {
      const { complaint, trackingToken } = await submitFreshComplaint();
      const notifCountBefore = await prisma.notification.count({
        where: { complaintId: complaint.id },
      });

      // Non-Management rejected
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/complaints/${complaint.id}/reject`)
            .set("Authorization", `Bearer ${frontDeskToken}`)
            .send({ reason: "Duplicate submission" })
        ).status
      ).toBe(403);

      // Missing reason rejected
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/complaints/${complaint.id}/reject`)
            .set("Authorization", `Bearer ${mgmtToken}`)
            .send({ reason: "" })
        ).status
      ).toBe(400);

      const privateReason = "PRIVATE_REJECTION_SENTINEL: Duplicate of prior ticket";
      const beforeReject = Date.now();
      const rejectRes = await request(app)
        .post(`/api/v1/staff/complaints/${complaint.id}/reject`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .set("X-Request-Id", "req-reject-1")
        .send({ reason: privateReason });

      expect(rejectRes.status).toBe(200);
      expect(rejectRes.body.data.status).toBe("REJECTED");
      expect(rejectRes.body.data.rejectedAt).toBeTruthy();
      expect(rejectRes.body.data.version).toBe(2);
      expect(rejectRes.body.data.trackingTokenHash).toBeUndefined();

      // Verify DB state: rejectionReason stored, ~30-day expiry set, no assignment, no new notifications
      const dbComplaint = await prisma.complaint.findUnique({ where: { id: complaint.id } });
      expect(dbComplaint.rejectionReason).toBe(privateReason);
      expect(dbComplaint.departmentKey).toBeNull();
      const expiryMs = dbComplaint.trackingTokenExpiresAt.getTime();
      expect(expiryMs).toBeGreaterThanOrEqual(
        beforeReject + TERMINAL_TRACKING_TOKEN_TTL_DAYS * DAY_MS - 5000
      );
      expect(expiryMs).toBeLessThanOrEqual(
        Date.now() + TERMINAL_TRACKING_TOKEN_TTL_DAYS * DAY_MS + 5000
      );

      expect(await prisma.complaintAssignment.count({ where: { complaintId: complaint.id } })).toBe(
        0
      );
      expect(await prisma.notification.count({ where: { complaintId: complaint.id } })).toBe(
        notifCountBefore
      );

      // Audit recorded WITHOUT rejectionReason in metadata
      const rejectAudits = await prisma.auditEvent.findMany({
        where: { entityId: complaint.id, action: "COMPLAINT_REJECTED" },
      });
      expect(rejectAudits).toHaveLength(1);
      expect(rejectAudits[0].requestId).toBe("req-reject-1");
      expect(JSON.stringify(rejectAudits[0].metadata)).not.toContain(privateReason);

      // Guest tracking does NOT expose rejectionReason
      const trackRes = await request(app).get(`/api/v1/tracking/token/${trackingToken}`);
      expect(trackRes.status).toBe(200);
      expect(trackRes.body.data.status).toBe("REJECTED");
      expect(JSON.stringify(trackRes.body)).not.toContain(privateReason);

      // Department cannot access rejected complaint (404)
      expect(
        (
          await request(app)
            .get(`/api/v1/staff/complaints/${complaint.id}`)
            .set("Authorization", `Bearer ${facilityToken}`)
        ).status
      ).toBe(404);

      // Re-rejecting or rejecting an ASSIGNED complaint fails with 409
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/complaints/${complaint.id}/reject`)
            .set("Authorization", `Bearer ${mgmtToken}`)
            .send({ reason: "Second attempt" })
        ).status
      ).toBe(409);

      const { complaint: assignedComplaint } = await submitFreshComplaint();
      await request(app)
        .post(`/api/v1/staff/complaints/${assignedComplaint.id}/assign`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .send({ departmentKey: "FACILITY" });
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/complaints/${assignedComplaint.id}/reject`)
            .set("Authorization", `Bearer ${mgmtToken}`)
            .send({ reason: "Too late" })
        ).status
      ).toBe(409);
    });
  });

  describe("4. Concurrency & transactional rollback integrity", () => {
    it("prevents concurrent assignment attempts from creating duplicate active assignments", async () => {
      const { complaint } = await submitFreshComplaint();

      const [resA, resB] = await Promise.all([
        request(app)
          .post(`/api/v1/staff/complaints/${complaint.id}/assign`)
          .set("Authorization", `Bearer ${mgmtToken}`)
          .send({ departmentKey: "FACILITY" }),
        request(app)
          .post(`/api/v1/staff/complaints/${complaint.id}/assign`)
          .set("Authorization", `Bearer ${mgmtToken}`)
          .send({ departmentKey: "HOUSEKEEPING" }),
      ]);

      const statuses = [resA.status, resB.status].sort();
      expect(statuses).toEqual([200, 409]);

      const assignments = await prisma.complaintAssignment.findMany({
        where: { complaintId: complaint.id },
      });
      expect(assignments).toHaveLength(1);
      expect(assignments[0].endedAt).toBeNull();

      const dbComplaint = await prisma.complaint.findUnique({ where: { id: complaint.id } });
      expect(dbComplaint.status).toBe("ASSIGNED");
      expect(dbComplaint.departmentKey).toBe(assignments[0].toDepartmentKey);
      expect(dbComplaint.version).toBe(2);

      const audits = await prisma.auditEvent.findMany({
        where: { entityId: complaint.id, action: "COMPLAINT_ASSIGNED" },
      });
      expect(audits).toHaveLength(1);
    });

    it("prevents concurrent assignment and rejection from both succeeding", async () => {
      const { complaint } = await submitFreshComplaint();

      const [assignRes, rejectRes] = await Promise.all([
        request(app)
          .post(`/api/v1/staff/complaints/${complaint.id}/assign`)
          .set("Authorization", `Bearer ${mgmtToken}`)
          .send({ departmentKey: "FACILITY" }),
        request(app)
          .post(`/api/v1/staff/complaints/${complaint.id}/reject`)
          .set("Authorization", `Bearer ${mgmtToken}`)
          .send({ reason: "Concurrent rejection" }),
      ]);

      const statuses = [assignRes.status, rejectRes.status].sort();
      expect(statuses).toEqual([200, 409]);

      const dbComplaint = await prisma.complaint.findUnique({ where: { id: complaint.id } });
      expect(dbComplaint.version).toBe(2);
      const assignments = await prisma.complaintAssignment.findMany({
        where: { complaintId: complaint.id },
      });
      if (dbComplaint.status === "ASSIGNED") {
        expect(assignments).toHaveLength(1);
        expect(dbComplaint.rejectedAt).toBeNull();
      } else {
        expect(dbComplaint.status).toBe("REJECTED");
        expect(assignments).toHaveLength(0);
        expect(dbComplaint.rejectedAt).toBeTruthy();
      }
    });

    it("rolls back the entire mutation when audit recording or outbox notification creation fails", async () => {
      const { complaint } = await submitFreshComplaint();

      // 1. Audit failure rollback on assign
      await expect(
        assignComplaintToDepartment(
          mgmt,
          complaint.id,
          { departmentKey: "FACILITY" },
          {
            auditRecorder: async () => {
              throw new Error("Simulated audit write failure");
            },
          }
        )
      ).rejects.toThrow("Simulated audit write failure");

      let dbState = await prisma.complaint.findUnique({ where: { id: complaint.id } });
      expect(dbState.status).toBe("SUBMITTED");
      expect(dbState.departmentKey).toBeNull();
      expect(dbState.version).toBe(1);
      expect(await prisma.complaintAssignment.count({ where: { complaintId: complaint.id } })).toBe(
        0
      );
      expect(
        await prisma.complaintStatusHistory.count({ where: { complaintId: complaint.id } })
      ).toBe(1);
      expect(
        await prisma.notification.count({
          where: { complaintId: complaint.id, type: "INTERNAL_COMPLAINT_ASSIGNED" },
        })
      ).toBe(0);

      // 2. Outbox failure rollback on assign
      await expect(
        assignComplaintToDepartment(
          mgmt,
          complaint.id,
          { departmentKey: "FACILITY" },
          {
            notificationCreator: async () => {
              throw new Error("Simulated outbox write failure");
            },
          }
        )
      ).rejects.toThrow("Simulated outbox write failure");

      dbState = await prisma.complaint.findUnique({ where: { id: complaint.id } });
      expect(dbState.status).toBe("SUBMITTED");
      expect(dbState.departmentKey).toBeNull();
      expect(dbState.version).toBe(1);
      expect(await prisma.complaintAssignment.count({ where: { complaintId: complaint.id } })).toBe(
        0
      );
      expect(
        await prisma.complaintStatusHistory.count({ where: { complaintId: complaint.id } })
      ).toBe(1);
      expect(
        await prisma.auditEvent.count({
          where: { entityId: complaint.id, action: "COMPLAINT_ASSIGNED" },
        })
      ).toBe(0);

      // 3. Audit failure rollback on reject
      await expect(
        rejectSubmittedComplaint(
          mgmt,
          complaint.id,
          { reason: "Will roll back" },
          {
            auditRecorder: async () => {
              throw new Error("Simulated reject audit failure");
            },
          }
        )
      ).rejects.toThrow("Simulated reject audit failure");

      dbState = await prisma.complaint.findUnique({ where: { id: complaint.id } });
      expect(dbState.status).toBe("SUBMITTED");
      expect(dbState.rejectedAt).toBeNull();
      expect(dbState.rejectionReason).toBeNull();
      expect(dbState.version).toBe(1);
      expect(
        await prisma.complaintStatusHistory.count({ where: { complaintId: complaint.id } })
      ).toBe(1);
      expect(
        await prisma.auditEvent.count({
          where: { entityId: complaint.id, action: "COMPLAINT_REJECTED" },
        })
      ).toBe(0);

      // 4. Reassignment rollback on audit failure & outbox failure preserves previous active assignment (endedAt === null)
      const assignOk = await request(app)
        .post(`/api/v1/staff/complaints/${complaint.id}/assign`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .send({ departmentKey: "FACILITY" });
      expect(assignOk.status).toBe(200);

      const initialAssignments = await prisma.complaintAssignment.findMany({
        where: { complaintId: complaint.id },
      });
      expect(initialAssignments).toHaveLength(1);
      const initialAssignmentId = initialAssignments[0].id;
      const historyCountBeforeReassign = await prisma.complaintStatusHistory.count({
        where: { complaintId: complaint.id },
      });
      const assignNotifCountBeforeReassign = await prisma.notification.count({
        where: { complaintId: complaint.id, type: "INTERNAL_COMPLAINT_ASSIGNED" },
      });

      // 4a. Audit failure during reassignment
      await expect(
        reassignComplaintToDepartment(
          mgmt,
          complaint.id,
          { departmentKey: "HOUSEKEEPING", reason: "Reassign rollback audit test" },
          {
            auditRecorder: async () => {
              throw new Error("Simulated reassign audit failure");
            },
          }
        )
      ).rejects.toThrow("Simulated reassign audit failure");

      dbState = await prisma.complaint.findUnique({ where: { id: complaint.id } });
      expect(dbState.status).toBe("ASSIGNED");
      expect(dbState.departmentKey).toBe("FACILITY");
      expect(dbState.version).toBe(2);
      const assignmentsAfterAuditFail = await prisma.complaintAssignment.findMany({
        where: { complaintId: complaint.id },
      });
      expect(assignmentsAfterAuditFail).toHaveLength(1);
      expect(assignmentsAfterAuditFail[0].id).toBe(initialAssignmentId);
      expect(assignmentsAfterAuditFail[0].endedAt).toBeNull();
      expect(
        await prisma.complaintStatusHistory.count({ where: { complaintId: complaint.id } })
      ).toBe(historyCountBeforeReassign);
      expect(
        await prisma.auditEvent.count({
          where: { entityId: complaint.id, action: "COMPLAINT_REASSIGNED" },
        })
      ).toBe(0);
      expect(
        await prisma.notification.count({
          where: { complaintId: complaint.id, type: "INTERNAL_COMPLAINT_ASSIGNED" },
        })
      ).toBe(assignNotifCountBeforeReassign);

      // 4b. Outbox failure during reassignment
      await expect(
        reassignComplaintToDepartment(
          mgmt,
          complaint.id,
          { departmentKey: "HOUSEKEEPING", reason: "Reassign rollback outbox test" },
          {
            notificationCreator: async () => {
              throw new Error("Simulated reassign outbox failure");
            },
          }
        )
      ).rejects.toThrow("Simulated reassign outbox failure");

      dbState = await prisma.complaint.findUnique({ where: { id: complaint.id } });
      expect(dbState.status).toBe("ASSIGNED");
      expect(dbState.departmentKey).toBe("FACILITY");
      expect(dbState.version).toBe(2);
      const assignmentsAfterOutboxFail = await prisma.complaintAssignment.findMany({
        where: { complaintId: complaint.id },
      });
      expect(assignmentsAfterOutboxFail).toHaveLength(1);
      expect(assignmentsAfterOutboxFail[0].id).toBe(initialAssignmentId);
      expect(assignmentsAfterOutboxFail[0].endedAt).toBeNull();
      expect(
        await prisma.complaintStatusHistory.count({ where: { complaintId: complaint.id } })
      ).toBe(historyCountBeforeReassign);
      expect(
        await prisma.auditEvent.count({
          where: { entityId: complaint.id, action: "COMPLAINT_REASSIGNED" },
        })
      ).toBe(0);
      expect(
        await prisma.notification.count({
          where: { complaintId: complaint.id, type: "INTERNAL_COMPLAINT_ASSIGNED" },
        })
      ).toBe(assignNotifCountBeforeReassign);
    });
  });
});
