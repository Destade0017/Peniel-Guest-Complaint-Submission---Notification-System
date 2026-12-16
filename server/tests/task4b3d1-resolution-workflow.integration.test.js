import bcrypt from "bcryptjs";
import request from "supertest";
import { describe, it, expect, beforeEach, afterAll } from "vitest";
import app from "../src/app.js";
import prisma from "../src/db/prisma.js";
import { seedDepartments } from "../prisma/seed-departments.js";
import { seedStaffAccounts } from "../prisma/seed-staff.js";
import {
  resolveDepartmentRecipients,
  resolveManagementRecipients,
} from "../src/config/complaint-routing.js";
import {
  approveComplaintResolution,
  returnComplaintResolution,
  startComplaintWork,
  submitComplaintResolution,
} from "../src/services/staff-complaint.service.js";
import { TERMINAL_TRACKING_TOKEN_TTL_DAYS } from "../src/utils/tracking-token.js";
import { cleanTestDatabase } from "./helpers/test-db-cleanup.js";

const DAY_MS = 24 * 60 * 60 * 1000;

async function loginAs(email, password = "TestPassword123!") {
  const res = await request(app).post("/api/v1/auth/login").send({ email, password });
  expect(res.status).toBe(200);
  return res.body.data.token;
}

describe("Task 4B-3D-1 — Start Work & Resolution Workflow", () => {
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

  async function createAssignedComplaint(departmentKey = "FACILITY") {
    const submitRes = await request(app).post("/api/v1/complaints").send({
      guestName: "Adaeze Nwosu",
      roomNumber: "E-301",
      block: "EBENEZER",
      phone: "+2348012345678",
      email: "adaeze@example.com",
      category: "MAINTENANCE_FACILITIES",
      subject: "Bedroom AC dripping water",
      description: "The air conditioner indoor unit drips water onto the floor.",
    });
    expect(submitRes.status).toBe(201);
    const complaint = await prisma.complaint.findUnique({
      where: { reference: submitRes.body.data.reference },
    });

    const assignRes = await request(app)
      .post(`/api/v1/staff/complaints/${complaint.id}/assign`)
      .set("Authorization", `Bearer ${mgmtToken}`)
      .send({ departmentKey });
    expect(assignRes.status).toBe(200);

    return {
      complaintId: complaint.id,
      reference: complaint.reference,
      trackingToken: submitRes.body.data.trackingToken,
    };
  }

  describe("1. Start Work (ASSIGNED -> IN_PROGRESS)", () => {
    it("allows only the currently assigned department to start work, enforces status/concurrency, and rolls back on audit failure", async () => {
      const { complaintId } = await createAssignedComplaint("FACILITY");

      // Management and Front Desk denied (403)
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/complaints/${complaintId}/start-work`)
            .set("Authorization", `Bearer ${mgmtToken}`)
        ).status
      ).toBe(403);
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/complaints/${complaintId}/start-work`)
            .set("Authorization", `Bearer ${frontDeskToken}`)
        ).status
      ).toBe(403);

      // Wrong department denied with 404 (no existence leak)
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/complaints/${complaintId}/start-work`)
            .set("Authorization", `Bearer ${hkToken}`)
        ).status
      ).toBe(404);

      // Audit failure rolls back status mutation
      await expect(
        startComplaintWork(facilityAcct, complaintId, {
          auditRecorder: async () => {
            throw new Error("Simulated start-work audit failure");
          },
        })
      ).rejects.toThrow("Simulated start-work audit failure");

      const afterRollback = await prisma.complaint.findUnique({ where: { id: complaintId } });
      expect(afterRollback.status).toBe("ASSIGNED");
      expect(afterRollback.version).toBe(2);
      expect(
        await prisma.complaintStatusHistory.count({ where: { complaintId } })
      ).toBe(2); // SUBMITTED + ASSIGNED only

      // Concurrent start-work requests: exactly one succeeds (200), one gets 409
      const [resA, resB] = await Promise.all([
        request(app)
          .post(`/api/v1/staff/complaints/${complaintId}/start-work`)
          .set("Authorization", `Bearer ${facilityToken}`)
          .set("X-Request-Id", "req-start-1"),
        request(app)
          .post(`/api/v1/staff/complaints/${complaintId}/start-work`)
          .set("Authorization", `Bearer ${facilityToken}`)
          .set("X-Request-Id", "req-start-2"),
      ]);

      expect([resA.status, resB.status].sort()).toEqual([200, 409]);
      const winner = resA.status === 200 ? resA : resB;
      expect(winner.body.data.status).toBe("IN_PROGRESS");
      expect(winner.body.data.phone).toBeUndefined();
      expect(winner.body.data.email).toBeUndefined();

      // Invalid status (already IN_PROGRESS) rejected with 409
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/complaints/${complaintId}/start-work`)
            .set("Authorization", `Bearer ${facilityToken}`)
        ).status
      ).toBe(409);

      const audits = await prisma.auditEvent.findMany({
        where: { entityId: complaintId, action: "COMPLAINT_STATUS_CHANGED" },
      });
      expect(audits).toHaveLength(1);
      expect(audits[0].metadata).toMatchObject({
        fromStatus: "ASSIGNED",
        toStatus: "IN_PROGRESS",
        departmentKey: "FACILITY",
        version: 3,
      });
    });
  });

  describe("2. Submit Resolution (IN_PROGRESS -> RESOLUTION_SUBMITTED)", () => {
    it("allows only the assigned department to propose a resolution, hides it from guests, prevents duplicates, and rolls back on failure", async () => {
      const { complaintId, trackingToken } = await createAssignedComplaint("FACILITY");

      // Invalid status (still ASSIGNED) rejected (409)
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/complaints/${complaintId}/resolutions`)
            .set("Authorization", `Bearer ${facilityToken}`)
            .send({ summary: "Cleared condensate drain line." })
        ).status
      ).toBe(409);

      // Move to IN_PROGRESS
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/complaints/${complaintId}/start-work`)
            .set("Authorization", `Bearer ${facilityToken}`)
        ).status
      ).toBe(200);

      // Management (PERM-3) and Front Desk denied (403); wrong department denied (404)
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/complaints/${complaintId}/resolutions`)
            .set("Authorization", `Bearer ${mgmtToken}`)
            .send({ summary: "Management attempt" })
        ).status
      ).toBe(403);
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/complaints/${complaintId}/resolutions`)
            .set("Authorization", `Bearer ${frontDeskToken}`)
            .send({ summary: "Front desk attempt" })
        ).status
      ).toBe(403);
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/complaints/${complaintId}/resolutions`)
            .set("Authorization", `Bearer ${hkToken}`)
            .send({ summary: "Housekeeping attempt" })
        ).status
      ).toBe(404);

      // Audit failure rollback
      await expect(
        submitComplaintResolution(
          facilityAcct,
          complaintId,
          { summary: "Cleared AC drain pipe and tested cooling." },
          {
            auditRecorder: async () => {
              throw new Error("Simulated proposal audit failure");
            },
          }
        )
      ).rejects.toThrow("Simulated proposal audit failure");

      expect(await prisma.complaintResolution.count({ where: { complaintId } })).toBe(0);
      expect((await prisma.complaint.findUnique({ where: { id: complaintId } })).status).toBe(
        "IN_PROGRESS"
      );

      // Outbox failure rollback
      await expect(
        submitComplaintResolution(
          facilityAcct,
          complaintId,
          { summary: "Cleared AC drain pipe and tested cooling." },
          {
            notificationCreator: async () => {
              throw new Error("Simulated proposal outbox failure");
            },
          }
        )
      ).rejects.toThrow("Simulated proposal outbox failure");

      expect(await prisma.complaintResolution.count({ where: { complaintId } })).toBe(0);
      expect(
        await prisma.auditEvent.count({
          where: { entityId: complaintId, action: "COMPLAINT_RESOLUTION_SUBMITTED" },
        })
      ).toBe(0);

      // Valid submission
      const pendingSummary = "PENDING_SUMMARY_SENTINEL: Cleared AC drain line and ran 30-min test.";
      const guestNotifsBefore = await prisma.notification.count({
        where: { complaintId, type: { in: ["GUEST_STATUS_UPDATE", "GUEST_RESOLVED", "GUEST_CLOSED", "GUEST_PROGRESS_UPDATE"] } },
      });

      const submitRes = await request(app)
        .post(`/api/v1/staff/complaints/${complaintId}/resolutions`)
        .set("Authorization", `Bearer ${facilityToken}`)
        .set("X-Request-Id", "req-propose-1")
        .send({ summary: pendingSummary });

      expect(submitRes.status).toBe(201);
      expect(submitRes.body.data.status).toBe("RESOLUTION_SUBMITTED");
      expect(submitRes.body.data.phone).toBeUndefined();
      expect(submitRes.body.data.email).toBeUndefined();
      expect(submitRes.body.data.resolutions).toHaveLength(1);
      expect(submitRes.body.data.resolutions[0].status).toBe("PENDING");

      // Duplicate submission rejected (409)
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/complaints/${complaintId}/resolutions`)
            .set("Authorization", `Bearer ${facilityToken}`)
            .send({ summary: "Second duplicate proposal." })
        ).status
      ).toBe(409);

      // Pending resolution is NOT exposed through guest tracking
      const trackRes = await request(app).get(`/api/v1/tracking/token/${trackingToken}`);
      expect(trackRes.status).toBe(200);
      expect(trackRes.body.data.resolutionSummary).toBeNull();
      expect(JSON.stringify(trackRes.body)).not.toContain(pendingSummary);

      // Audit recorded (without summary body) + Management notification queued + zero guest emails
      const audits = await prisma.auditEvent.findMany({
        where: { entityId: complaintId, action: "COMPLAINT_RESOLUTION_SUBMITTED" },
      });
      expect(audits).toHaveLength(1);
      expect(audits[0].requestId).toBe("req-propose-1");
      expect(JSON.stringify(audits[0].metadata)).not.toContain(pendingSummary);

      const expectedMgmt = resolveManagementRecipients();
      const mgmtNotifs = await prisma.notification.findMany({
        where: { complaintId, type: "INTERNAL_RESOLUTION_SUBMITTED" },
      });
      expect(mgmtNotifs).toHaveLength(1);
      expect(mgmtNotifs[0].toEmail).toBe(expectedMgmt.to);
      expect(mgmtNotifs[0].ccEmails).toEqual(expectedMgmt.cc);

      const guestNotifsAfter = await prisma.notification.count({
        where: { complaintId, type: { in: ["GUEST_STATUS_UPDATE", "GUEST_RESOLVED", "GUEST_CLOSED", "GUEST_PROGRESS_UPDATE"] } },
      });
      expect(guestNotifsAfter).toBe(guestNotifsBefore);
    });
  });

  describe("3. Approve Resolution (RESOLUTION_SUBMITTED -> CLOSED)", () => {
    it("approves pending resolution, ends active assignment, sets 30-day expiry, writes both audits, blocks PERM-3 self-approval, and rolls back on failure", async () => {
      const { complaintId, trackingToken } = await createAssignedComplaint("FACILITY");
      await request(app)
        .post(`/api/v1/staff/complaints/${complaintId}/start-work`)
        .set("Authorization", `Bearer ${facilityToken}`);
      const approvedText = "Replaced faulty drain pump and verified zero condensation leaks.";
      await request(app)
        .post(`/api/v1/staff/complaints/${complaintId}/resolutions`)
        .set("Authorization", `Bearer ${facilityToken}`)
        .send({ summary: approvedText });

      // Department and Front Desk denied (403)
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/complaints/${complaintId}/resolutions/approve`)
            .set("Authorization", `Bearer ${facilityToken}`)
            .send({})
        ).status
      ).toBe(403);
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/complaints/${complaintId}/resolutions/approve`)
            .set("Authorization", `Bearer ${frontDeskToken}`)
            .send({})
        ).status
      ).toBe(403);

      // PERM-3: Management cannot approve a resolution submitted by the same account
      const pendingRes = await prisma.complaintResolution.findFirst({
        where: { complaintId, status: "PENDING" },
      });
      await prisma.complaintResolution.update({
        where: { id: pendingRes.id },
        data: { submittedByAccountId: mgmt.id },
      });
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/complaints/${complaintId}/resolutions/approve`)
            .set("Authorization", `Bearer ${mgmtToken}`)
            .send({})
        ).status
      ).toBe(403);
      // Restore legitimate department submitter
      await prisma.complaintResolution.update({
        where: { id: pendingRes.id },
        data: { submittedByAccountId: facilityAcct.id },
      });

      // Rollback on assignment-ending mismatch (count === 0)
      await expect(
        approveComplaintResolution(
          mgmt,
          complaintId,
          {},
          {
            assignmentEnder: async () => ({ count: 0 }),
          }
        )
      ).rejects.toMatchObject({ statusCode: 409 });

      expect((await prisma.complaint.findUnique({ where: { id: complaintId } })).status).toBe(
        "RESOLUTION_SUBMITTED"
      );
      expect(
        (await prisma.complaintResolution.findUnique({ where: { id: pendingRes.id } })).status
      ).toBe("PENDING");

      // Rollback on audit failure
      await expect(
        approveComplaintResolution(
          mgmt,
          complaintId,
          {},
          {
            auditRecorder: async () => {
              throw new Error("Simulated approval audit failure");
            },
          }
        )
      ).rejects.toThrow("Simulated approval audit failure");

      expect((await prisma.complaint.findUnique({ where: { id: complaintId } })).status).toBe(
        "RESOLUTION_SUBMITTED"
      );
      expect(
        (await prisma.complaintAssignment.findFirst({ where: { complaintId } })).endedAt
      ).toBeNull();

      // Concurrent approval attempts: exactly one succeeds (200), one gets 409
      const notifCountBefore = await prisma.notification.count({ where: { complaintId } });
      const beforeApprove = Date.now();
      const [appA, appB] = await Promise.all([
        request(app)
          .post(`/api/v1/staff/complaints/${complaintId}/resolutions/approve`)
          .set("Authorization", `Bearer ${mgmtToken}`)
          .set("X-Request-Id", "req-approve-1")
          .send({ reviewNote: "Verified with floor supervisor." }),
        request(app)
          .post(`/api/v1/staff/complaints/${complaintId}/resolutions/approve`)
          .set("Authorization", `Bearer ${mgmtToken}`)
          .set("X-Request-Id", "req-approve-2")
          .send({ reviewNote: "Duplicate click." }),
      ]);

      expect([appA.status, appB.status].sort()).toEqual([200, 409]);
      const winner = appA.status === 200 ? appA : appB;
      expect(winner.body.data.status).toBe("CLOSED");
      expect(winner.body.data.resolutionSummary).toBe(approvedText);
      expect(winner.body.data.closedAt).toBeTruthy();

      // Active assignment ended, 30-day terminal expiry set, zero new notifications
      const dbComplaint = await prisma.complaint.findUnique({ where: { id: complaintId } });
      const expiryMs = dbComplaint.trackingTokenExpiresAt.getTime();
      expect(expiryMs).toBeGreaterThanOrEqual(
        beforeApprove + TERMINAL_TRACKING_TOKEN_TTL_DAYS * DAY_MS - 5000
      );
      expect(expiryMs).toBeLessThanOrEqual(
        Date.now() + TERMINAL_TRACKING_TOKEN_TTL_DAYS * DAY_MS + 5000
      );

      const assignments = await prisma.complaintAssignment.findMany({ where: { complaintId } });
      expect(assignments).toHaveLength(1);
      expect(assignments[0].endedAt).toBeTruthy();
      expect(await prisma.notification.count({ where: { complaintId } })).toBe(notifCountBefore);

      // Both COMPLAINT_RESOLUTION_APPROVED and COMPLAINT_CLOSED audits recorded
      const approvalAudits = await prisma.auditEvent.findMany({
        where: {
          entityId: complaintId,
          action: { in: ["COMPLAINT_RESOLUTION_APPROVED", "COMPLAINT_CLOSED"] },
        },
      });
      expect(approvalAudits.map((a) => a.action).sort()).toEqual([
        "COMPLAINT_CLOSED",
        "COMPLAINT_RESOLUTION_APPROVED",
      ]);

      // Guest tracking now exposes CLOSED + approved resolutionSummary
      const trackRes = await request(app).get(`/api/v1/tracking/token/${trackingToken}`);
      expect(trackRes.status).toBe(200);
      expect(trackRes.body.data.status).toBe("CLOSED");
      expect(trackRes.body.data.resolutionSummary).toBe(approvedText);
    });
  });

  describe("4. Return Resolution (RESOLUTION_SUBMITTED -> IN_PROGRESS)", () => {
    it("returns pending resolution with reviewNote, notifies assigned dept, blocks concurrent return/approve, rolls back on failure, and allows resubmission", async () => {
      const { complaintId } = await createAssignedComplaint("FACILITY");
      await request(app)
        .post(`/api/v1/staff/complaints/${complaintId}/start-work`)
        .set("Authorization", `Bearer ${facilityToken}`);
      await request(app)
        .post(`/api/v1/staff/complaints/${complaintId}/resolutions`)
        .set("Authorization", `Bearer ${facilityToken}`)
        .send({ summary: "Initial temporary fix applied." });

      // Department and Front Desk denied (403)
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/complaints/${complaintId}/resolutions/return`)
            .set("Authorization", `Bearer ${facilityToken}`)
            .send({ reviewNote: "Not allowed" })
        ).status
      ).toBe(403);
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/complaints/${complaintId}/resolutions/return`)
            .set("Authorization", `Bearer ${frontDeskToken}`)
            .send({ reviewNote: "Not allowed" })
        ).status
      ).toBe(403);

      // Missing/empty review note rejected (400)
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/complaints/${complaintId}/resolutions/return`)
            .set("Authorization", `Bearer ${mgmtToken}`)
            .send({ reviewNote: "   " })
        ).status
      ).toBe(400);

      // Rollback on audit failure and outbox failure
      await expect(
        returnComplaintResolution(
          mgmt,
          complaintId,
          { reviewNote: "Need permanent replacement." },
          {
            auditRecorder: async () => {
              throw new Error("Simulated return audit failure");
            },
          }
        )
      ).rejects.toThrow("Simulated return audit failure");
      expect((await prisma.complaint.findUnique({ where: { id: complaintId } })).status).toBe(
        "RESOLUTION_SUBMITTED"
      );

      await expect(
        returnComplaintResolution(
          mgmt,
          complaintId,
          { reviewNote: "Need permanent replacement." },
          {
            notificationCreator: async () => {
              throw new Error("Simulated return outbox failure");
            },
          }
        )
      ).rejects.toThrow("Simulated return outbox failure");
      expect((await prisma.complaint.findUnique({ where: { id: complaintId } })).status).toBe(
        "RESOLUTION_SUBMITTED"
      );

      // Valid return
      const totalNotifsBeforeReturn = await prisma.notification.count({ where: { complaintId } });
      const guestNotifsBeforeReturn = await prisma.notification.count({
        where: {
          complaintId,
          type: {
            in: [
              "GUEST_CONFIRMATION",
              "GUEST_STATUS_UPDATE",
              "GUEST_PROGRESS_UPDATE",
              "GUEST_RESOLVED",
              "GUEST_CLOSED",
              "GUEST_CUSTOM_MESSAGE",
              "GUEST_TRACKING_RECOVERY",
            ],
          },
        },
      });

      const returnRes = await request(app)
        .post(`/api/v1/staff/complaints/${complaintId}/resolutions/return`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .set("X-Request-Id", "req-return-1")
        .send({ reviewNote: "Please replace the pump permanently rather than temporary patch." });

      expect(returnRes.status).toBe(200);
      expect(returnRes.body.data.status).toBe("IN_PROGRESS");
      expect(returnRes.body.data.resolutions).toHaveLength(1);
      expect(returnRes.body.data.resolutions[0].status).toBe("RETURNED");
      expect(returnRes.body.data.resolutions[0].reviewNote).toBe(
        "Please replace the pump permanently rather than temporary patch."
      );

      // Exactly one new notification (INTERNAL_RESOLUTION_RETURNED to assigned dept) and zero new GUEST_* notifications
      const expectedDept = resolveDepartmentRecipients("FACILITY");
      const returnNotifs = await prisma.notification.findMany({
        where: { complaintId, type: "INTERNAL_RESOLUTION_RETURNED" },
      });
      expect(returnNotifs).toHaveLength(1);
      expect(returnNotifs[0].toEmail).toBe(expectedDept.to);
      expect(returnNotifs[0].ccEmails).toEqual(expectedDept.cc);

      expect(await prisma.notification.count({ where: { complaintId } })).toBe(
        totalNotifsBeforeReturn + 1
      );
      const guestNotifsAfterReturn = await prisma.notification.count({
        where: {
          complaintId,
          type: {
            in: [
              "GUEST_CONFIRMATION",
              "GUEST_STATUS_UPDATE",
              "GUEST_PROGRESS_UPDATE",
              "GUEST_RESOLVED",
              "GUEST_CLOSED",
              "GUEST_CUSTOM_MESSAGE",
              "GUEST_TRACKING_RECOVERY",
            ],
          },
        },
      });
      expect(guestNotifsAfterReturn).toBe(guestNotifsBeforeReturn);

      // Department can submit a second resolution after return (preserving first RETURNED record)
      const secondProposal = await request(app)
        .post(`/api/v1/staff/complaints/${complaintId}/resolutions`)
        .set("Authorization", `Bearer ${facilityToken}`)
        .send({ summary: "Installed brand-new OEM drain pump and tested for 1 hour." });
      expect(secondProposal.status).toBe(201);
      expect(secondProposal.body.data.status).toBe("RESOLUTION_SUBMITTED");
      expect(secondProposal.body.data.resolutions).toHaveLength(2);
      expect(secondProposal.body.data.resolutions.map((r) => r.status)).toEqual([
        "RETURNED",
        "PENDING",
      ]);

      // Concurrent return vs approve on the second proposal: exactly one succeeds (200), one gets 409
      const [retRace, appRace] = await Promise.all([
        request(app)
          .post(`/api/v1/staff/complaints/${complaintId}/resolutions/return`)
          .set("Authorization", `Bearer ${mgmtToken}`)
          .send({ reviewNote: "Concurrent return attempt" }),
        request(app)
          .post(`/api/v1/staff/complaints/${complaintId}/resolutions/approve`)
          .set("Authorization", `Bearer ${mgmtToken}`)
          .send({ reviewNote: "Concurrent approve attempt" }),
      ]);
      expect([retRace.status, appRace.status].sort()).toEqual([200, 409]);
    });
  });

  describe("5. Cross-workflow concurrency (Start Work / Resolution Submission vs Reassignment)", () => {
    it("serializes concurrent Start Work (FACILITY) and Reassignment (FACILITY -> HOUSEKEEPING) without violating invariants", async () => {
      const { complaintId } = await createAssignedComplaint("FACILITY");

      const [startRes, reassignRes] = await Promise.all([
        request(app)
          .post(`/api/v1/staff/complaints/${complaintId}/start-work`)
          .set("Authorization", `Bearer ${facilityToken}`)
          .set("X-Request-Id", "req-race-start"),
        request(app)
          .post(`/api/v1/staff/complaints/${complaintId}/reassign`)
          .set("Authorization", `Bearer ${mgmtToken}`)
          .set("X-Request-Id", "req-race-reassign-1")
          .send({ departmentKey: "HOUSEKEEPING", reason: "Reassigning to Housekeeping" }),
      ]);

      // Reassignment must always succeed (from ASSIGNED or IN_PROGRESS); Start Work either succeeds first (200) or loses (404)
      expect(reassignRes.status).toBe(200);
      expect([200, 404]).toContain(startRes.status);

      const dbComplaint = await prisma.complaint.findUnique({ where: { id: complaintId } });
      expect(dbComplaint.status).toBe("ASSIGNED");
      expect(dbComplaint.departmentKey).toBe("HOUSEKEEPING");

      const activeAssignments = await prisma.complaintAssignment.findMany({
        where: { complaintId, endedAt: null },
      });
      expect(activeAssignments).toHaveLength(1);
      expect(activeAssignments[0].toDepartmentKey).toBe("HOUSEKEEPING");

      const history = await prisma.complaintStatusHistory.findMany({
        where: { complaintId },
        orderBy: { createdAt: "asc" },
      });
      const startAudits = await prisma.auditEvent.findMany({
        where: { entityId: complaintId, action: "COMPLAINT_STATUS_CHANGED" },
      });
      const reassignAudits = await prisma.auditEvent.findMany({
        where: { entityId: complaintId, action: "COMPLAINT_REASSIGNED" },
      });
      const assignNotifs = await prisma.notification.findMany({
        where: { complaintId, type: "INTERNAL_COMPLAINT_ASSIGNED" },
      });

      expect(reassignAudits).toHaveLength(1);
      expect(assignNotifs).toHaveLength(2); // initial FACILITY + reassigned HOUSEKEEPING

      if (startRes.status === 200) {
        // Outcome A: Start Work won the row lock first, then Reassignment transitioned IN_PROGRESS -> ASSIGNED
        expect(dbComplaint.version).toBe(4);
        expect(startAudits).toHaveLength(1);
        expect(history.map((h) => h.toStatus)).toEqual([
          "SUBMITTED",
          "ASSIGNED",
          "IN_PROGRESS",
          "ASSIGNED",
        ]);
      } else {
        // Outcome B: Reassignment won the row lock first, so stale FACILITY Start Work failed with 404
        expect(startRes.status).toBe(404);
        expect(dbComplaint.version).toBe(3);
        expect(startAudits).toHaveLength(0);
        expect(history.map((h) => h.toStatus)).toEqual(["SUBMITTED", "ASSIGNED", "ASSIGNED"]);
      }
    });

    it("serializes concurrent Resolution Submission (FACILITY) and Reassignment (FACILITY -> HOUSEKEEPING) so strictly one succeeds", async () => {
      const { complaintId } = await createAssignedComplaint("FACILITY");
      const startOk = await request(app)
        .post(`/api/v1/staff/complaints/${complaintId}/start-work`)
        .set("Authorization", `Bearer ${facilityToken}`);
      expect(startOk.status).toBe(200);

      const [proposeRes, reassignRes] = await Promise.all([
        request(app)
          .post(`/api/v1/staff/complaints/${complaintId}/resolutions`)
          .set("Authorization", `Bearer ${facilityToken}`)
          .set("X-Request-Id", "req-race-propose")
          .send({ summary: "Replaced condensate hose and verified dry floor." }),
        request(app)
          .post(`/api/v1/staff/complaints/${complaintId}/reassign`)
          .set("Authorization", `Bearer ${mgmtToken}`)
          .set("X-Request-Id", "req-race-reassign-2")
          .send({ departmentKey: "HOUSEKEEPING", reason: "Handover to Housekeeping" }),
      ]);

      const dbComplaint = await prisma.complaint.findUnique({ where: { id: complaintId } });
      const activeAssignments = await prisma.complaintAssignment.findMany({
        where: { complaintId, endedAt: null },
      });
      const pendingResolutions = await prisma.complaintResolution.findMany({
        where: { complaintId, status: "PENDING" },
      });
      const proposalAudits = await prisma.auditEvent.findMany({
        where: { entityId: complaintId, action: "COMPLAINT_RESOLUTION_SUBMITTED" },
      });
      const reassignAudits = await prisma.auditEvent.findMany({
        where: { entityId: complaintId, action: "COMPLAINT_REASSIGNED" },
      });
      const proposalNotifs = await prisma.notification.findMany({
        where: { complaintId, type: "INTERNAL_RESOLUTION_SUBMITTED" },
      });

      expect(activeAssignments).toHaveLength(1);

      if (proposeRes.status === 201) {
        // Outcome A: Resolution submission won; Reassignment rejected with 409
        expect(reassignRes.status).toBe(409);
        expect(dbComplaint.status).toBe("RESOLUTION_SUBMITTED");
        expect(dbComplaint.departmentKey).toBe("FACILITY");
        expect(activeAssignments[0].toDepartmentKey).toBe("FACILITY");
        expect(pendingResolutions).toHaveLength(1);
        expect(pendingResolutions[0].submittedByAccountId).toBe(facilityAcct.id);
        expect(proposalAudits).toHaveLength(1);
        expect(proposalNotifs).toHaveLength(1);
        expect(reassignAudits).toHaveLength(0);
      } else {
        // Outcome B: Reassignment won; former FACILITY resolution submission rejected with 404
        expect(reassignRes.status).toBe(200);
        expect(proposeRes.status).toBe(404);
        expect(dbComplaint.status).toBe("ASSIGNED");
        expect(dbComplaint.departmentKey).toBe("HOUSEKEEPING");
        expect(activeAssignments[0].toDepartmentKey).toBe("HOUSEKEEPING");
        expect(pendingResolutions).toHaveLength(0);
        expect(proposalAudits).toHaveLength(0);
        expect(proposalNotifs).toHaveLength(0);
        expect(reassignAudits).toHaveLength(1);
      }
    });
  });
});
