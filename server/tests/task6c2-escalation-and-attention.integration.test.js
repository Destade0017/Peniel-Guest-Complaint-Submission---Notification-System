import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import request from "supertest";
import { describe, it, expect, vi, beforeEach, afterAll } from "vitest";
import app from "../src/app.js";
import prisma from "../src/db/prisma.js";
import { seedDepartments } from "../prisma/seed-departments.js";
import { seedStaffAccounts } from "../prisma/seed-staff.js";
import { buildNotificationEmail } from "../src/email/complaint-email.template.js";
import { processPendingNotifications } from "../src/workers/notification.worker.js";
import {
  acknowledgeComplaintEscalation,
  escalateComplaint,
  requestManagementAttention,
} from "../src/services/staff-complaint.service.js";
import { cleanTestDatabase } from "./helpers/test-db-cleanup.js";

async function loginAs(email, password = "TestPassword123!") {
  const res = await request(app).post("/api/v1/auth/login").send({ email, password });
  expect(res.status).toBe(200);
  return res.body.data.token;
}

describe("Task 6C-2 — Formal Complaint Escalation & Front Desk Management Attention", () => {
  let mgmt;
  let frontDesk;
  let facilityAcct;
  let mgmtToken;
  let frontDeskToken;
  let facilityToken;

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
    mgmtToken = await loginAs("management@peniel.example");
    frontDeskToken = await loginAs("frontdesk@peniel.example");
    facilityToken = await loginAs("facility@peniel.example");
  });

  afterAll(async () => {
    await cleanTestDatabase(prisma);
    await prisma.$disconnect();
  });

  async function submitComplaintFixture() {
    const res = await request(app).post("/api/v1/complaints").send({
      guestName: "Ngozi Obi",
      roomNumber: "B-301",
      block: "BETHANY",
      phone: "+2348055566677",
      email: "ngozi.private@example.com",
      category: "MAINTENANCE_FACILITIES",
      subject: "Water heater not heating",
      description: "There has been no hot water in the master bathroom since morning.",
    });
    expect(res.status).toBe(201);
    return prisma.complaint.findUnique({ where: { reference: res.body.data.reference } });
  }

  describe("1. Formal Management escalation, acknowledgement, re-escalation & notifications", () => {
    it("enforces MANAGEMENT-only access, lifecycle (escalate -> 409 dup -> acknowledge -> 409 dup -> re-escalate), notifications, and unchanged status/assignment", async () => {
      const c = await submitComplaintFixture();

      // Assign to FACILITY
      await request(app)
        .post(`/api/v1/staff/complaints/${c.id}/assign`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .send({ departmentKey: "FACILITY" });

      // Unauthenticated -> 401; FRONT_DESK & DEPARTMENT -> 403
      expect(
        (await request(app).post(`/api/v1/staff/complaints/${c.id}/escalate`).send({ reason: "Urgent" })).status
      ).toBe(401);
      for (const token of [frontDeskToken, facilityToken]) {
        expect(
          (
            await request(app)
              .post(`/api/v1/staff/complaints/${c.id}/escalate`)
              .set("Authorization", `Bearer ${token}`)
              .send({ reason: "Blocked escalation attempt" })
          ).status
        ).toBe(403);
        expect(
          (
            await request(app)
              .post(`/api/v1/staff/complaints/${c.id}/escalation/acknowledge`)
              .set("Authorization", `Bearer ${token}`)
          ).status
        ).toBe(403);
      }

      // Acknowledge before any escalation -> 409
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/complaints/${c.id}/escalation/acknowledge`)
            .set("Authorization", `Bearer ${mgmtToken}`)
        ).status
      ).toBe(409);

      // First escalation succeeds
      const esc1 = await request(app)
        .post(`/api/v1/staff/complaints/${c.id}/escalate`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .set("X-Request-Id", "req-esc-1")
        .send({ reason: "SECRET_ESC_REASON_1: Guest waiting 5 hours for hot water." });

      expect(esc1.status).toBe(200);
      expect(esc1.body.data.status).toBe("ASSIGNED");
      expect(esc1.body.data.departmentKey).toBe("FACILITY");
      expect(esc1.body.data.awaitingGuestCommunication).toBe(true);
      expect(esc1.body.data.escalationRequestedAt).toBeTruthy();
      expect(esc1.body.data.escalationReason).toBe(
        "SECRET_ESC_REASON_1: Guest waiting 5 hours for hot water."
      );
      expect(esc1.body.data.escalationAcknowledgedAt).toBeNull();

      // Both Management and assigned Department notifications queued with version-based dedupeKeys
      const escNotifs = await prisma.notification.findMany({
        where: { complaintId: c.id, type: "INTERNAL_COMPLAINT_ESCALATED" },
      });
      expect(escNotifs).toHaveLength(2);
      const audiences = escNotifs.map((n) => n.payload?.audience).sort();
      expect(audiences).toEqual(["DEPARTMENT", "MANAGEMENT"]);
      expect(escNotifs.every((n) => n.dedupeKey && n.dedupeKey.startsWith(`escalation:${c.id}:v`))).toBe(true);

      // Verify Department email rendering excludes guest email, phone, tracking token, and rejection reason
      const deptNotif = escNotifs.find((n) => n.payload?.audience === "DEPARTMENT");
      const fullComplaint = await prisma.complaint.findUnique({ where: { id: c.id } });
      const renderedDept = buildNotificationEmail({
        ...deptNotif,
        complaint: { ...fullComplaint, rejectionReason: "INTERNAL_REJECTION_SECRET" },
      });
      const serializedDeptEmail = `${renderedDept.subject}\n${renderedDept.text}\n${renderedDept.html}`;
      expect(serializedDeptEmail).not.toContain("ngozi.private@example.com");
      expect(serializedDeptEmail).not.toContain("+2348055566677");
      expect(serializedDeptEmail).not.toContain("INTERNAL_REJECTION_SECRET");
      expect(serializedDeptEmail).not.toContain(fullComplaint.trackingTokenHash);

      // Duplicate unacknowledged escalation -> 409
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/complaints/${c.id}/escalate`)
            .set("Authorization", `Bearer ${mgmtToken}`)
            .send({ reason: "Duplicate escalation while unacknowledged." })
        ).status
      ).toBe(409);

      // Acknowledge escalation succeeds (zero extra notifications queued)
      const notifsBeforeAck = await prisma.notification.count({ where: { complaintId: c.id } });
      const ack1 = await request(app)
        .post(`/api/v1/staff/complaints/${c.id}/escalation/acknowledge`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .set("X-Request-Id", "req-ack-1");
      expect(ack1.status).toBe(200);
      expect(ack1.body.data.escalationAcknowledgedAt).toBeTruthy();
      expect(ack1.body.data.escalationAcknowledgedByAccountId).toBe(mgmt.id);
      expect(await prisma.notification.count({ where: { complaintId: c.id } })).toBe(notifsBeforeAck);

      // Duplicate acknowledgement -> 409
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/complaints/${c.id}/escalation/acknowledge`)
            .set("Authorization", `Bearer ${mgmtToken}`)
        ).status
      ).toBe(409);

      // Re-escalation after acknowledgement succeeds and clears previous acknowledgement
      const esc2 = await request(app)
        .post(`/api/v1/staff/complaints/${c.id}/escalate`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .send({ reason: "Re-escalated after no progress next morning." });
      expect(esc2.status).toBe(200);
      expect(esc2.body.data.escalationAcknowledgedAt).toBeNull();
      expect(esc2.body.data.escalationReason).toBe("Re-escalated after no progress next morning.");

      // Department detail projection hides escalation fields & contact PII
      const deptDetail = await request(app)
        .get(`/api/v1/staff/complaints/${c.id}`)
        .set("Authorization", `Bearer ${facilityToken}`);
      expect(deptDetail.status).toBe(200);
      expect(deptDetail.body.data.escalationReason).toBeUndefined();
      expect(deptDetail.body.data.escalationRequestedAt).toBeUndefined();

      // Audit events exclude PII and raw reason text
      const audits = await prisma.auditEvent.findMany({
        where: {
          entityType: "COMPLAINT",
          entityId: c.id,
          action: { in: ["COMPLAINT_ESCALATED", "COMPLAINT_ESCALATION_ACKNOWLEDGED"] },
        },
      });
      expect(audits).toHaveLength(3);
      const serializedAudits = JSON.stringify(audits);
      expect(serializedAudits).not.toContain("SECRET_ESC_REASON_1");
      expect(serializedAudits).not.toContain("ngozi.private@example.com");
      expect(serializedAudits).not.toContain("+2348055566677");
    });

    it("notifies Management cleanly when complaint is unassigned, serializes concurrent escalations [200, 409], and rolls back on notification failure", async () => {
      const unassigned = await submitComplaintFixture();

      // Concurrent escalations on unassigned complaint -> [200, 409]
      const [r1, r2] = await Promise.all([
        request(app)
          .post(`/api/v1/staff/complaints/${unassigned.id}/escalate`)
          .set("Authorization", `Bearer ${mgmtToken}`)
          .send({ reason: "Concurrent escalation A" }),
        request(app)
          .post(`/api/v1/staff/complaints/${unassigned.id}/escalate`)
          .set("Authorization", `Bearer ${mgmtToken}`)
          .send({ reason: "Concurrent escalation B" }),
      ]);
      expect([r1.status, r2.status].sort()).toEqual([200, 409]);

      // Only 1 Management notification queued (no Department assigned)
      const escNotifs = await prisma.notification.findMany({
        where: { complaintId: unassigned.id, type: "INTERNAL_COMPLAINT_ESCALATED" },
      });
      expect(escNotifs).toHaveLength(1);
      expect(escNotifs[0].payload?.audience).toBe("MANAGEMENT");

      // Rollback on notification failure + worker NOT called
      const c2 = await submitComplaintFixture();
      const workerMock = vi.fn();
      await expect(
        escalateComplaint(
          mgmt,
          c2.id,
          { reason: "Should roll back on notification failure" },
          {
            notificationCreator: async () => {
              throw new Error("Simulated escalation notification failure");
            },
            triggerWorker: workerMock,
          }
        )
      ).rejects.toThrow("Simulated escalation notification failure");

      expect(workerMock).not.toHaveBeenCalled();
      const c2After = await prisma.complaint.findUnique({ where: { id: c2.id } });
      expect(c2After.escalationRequestedAt).toBeNull();
      expect(c2After.escalationReason).toBeNull();
      expect(
        await prisma.auditEvent.count({
          where: { entityType: "COMPLAINT", entityId: c2.id, action: "COMPLAINT_ESCALATED" },
        })
      ).toBe(0);
    });

    it("does not notify former Department when escalating a CLOSED complaint or complaint with no active assignment, and rolls back on audit failure", async () => {
      // 1. Complete full workflow to CLOSED (retains departmentKey='FACILITY', ends ComplaintAssignment)
      const closedComp = await submitComplaintFixture();
      await request(app)
        .post(`/api/v1/staff/complaints/${closedComp.id}/assign`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .send({ departmentKey: "FACILITY" });
      await request(app)
        .post(`/api/v1/staff/complaints/${closedComp.id}/start-work`)
        .set("Authorization", `Bearer ${facilityToken}`);
      await request(app)
        .post(`/api/v1/staff/complaints/${closedComp.id}/resolutions`)
        .set("Authorization", `Bearer ${facilityToken}`)
        .send({ summary: "Replaced water heater thermostat and verified hot water." });
      const approved = await request(app)
        .post(`/api/v1/staff/complaints/${closedComp.id}/resolutions/approve`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .send({});
      expect(approved.status).toBe(200);
      expect(approved.body.data.status).toBe("CLOSED");
      expect(approved.body.data.departmentKey).toBe("FACILITY");

      const escClosed = await request(app)
        .post(`/api/v1/staff/complaints/${closedComp.id}/escalate`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .send({ reason: "Post-closure quality review escalation." });
      expect(escClosed.status).toBe(200);
      // Historical departmentKey preserved, only Management notified
      expect(escClosed.body.data.departmentKey).toBe("FACILITY");
      const closedNotifs = await prisma.notification.findMany({
        where: { complaintId: closedComp.id, type: "INTERNAL_COMPLAINT_ESCALATED" },
      });
      expect(closedNotifs).toHaveLength(1);
      expect(closedNotifs[0].payload?.audience).toBe("MANAGEMENT");

      // 2. Complaint with retained departmentKey but NO active assignment (endedAt != null) notifies Management only
      const noActiveAssign = await submitComplaintFixture();
      await prisma.complaint.update({
        where: { id: noActiveAssign.id },
        data: { status: "IN_PROGRESS", departmentKey: "FACILITY" },
      });
      const escNoActive = await request(app)
        .post(`/api/v1/staff/complaints/${noActiveAssign.id}/escalate`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .send({ reason: "Escalating complaint with no active assignment row." });
      expect(escNoActive.status).toBe(200);
      const noActiveNotifs = await prisma.notification.findMany({
        where: { complaintId: noActiveAssign.id, type: "INTERNAL_COMPLAINT_ESCALATED" },
      });
      expect(noActiveNotifs).toHaveLength(1);
      expect(noActiveNotifs[0].payload?.audience).toBe("MANAGEMENT");

      // 3. Audit failure rolls back escalateComplaint and acknowledgeComplaintEscalation
      const cAudit = await submitComplaintFixture();
      const workerMock = vi.fn();
      await expect(
        escalateComplaint(
          mgmt,
          cAudit.id,
          { reason: "Should roll back on audit failure" },
          {
            auditRecorder: async () => {
              throw new Error("Simulated audit failure on escalate");
            },
            triggerWorker: workerMock,
          }
        )
      ).rejects.toThrow("Simulated audit failure on escalate");
      expect(workerMock).not.toHaveBeenCalled();
      expect(
        (await prisma.complaint.findUnique({ where: { id: cAudit.id } })).escalationRequestedAt
      ).toBeNull();
      expect(
        await prisma.notification.count({
          where: { complaintId: cAudit.id, type: "INTERNAL_COMPLAINT_ESCALATED" },
        })
      ).toBe(0);

      // Escalate cleanly, then verify audit failure rolls back acknowledgeComplaintEscalation
      await escalateComplaint(
        mgmt,
        cAudit.id,
        { reason: "Valid escalation before ack audit failure" },
        { triggerWorker: workerMock }
      );
      await expect(
        acknowledgeComplaintEscalation(mgmt, cAudit.id, {
          auditRecorder: async () => {
            throw new Error("Simulated audit failure on acknowledge");
          },
        })
      ).rejects.toThrow("Simulated audit failure on acknowledge");
      expect(
        (await prisma.complaint.findUnique({ where: { id: cAudit.id } })).escalationAcknowledgedAt
      ).toBeNull();
    });
  });

  describe("2. Front Desk Management-attention request (POST /request-management-attention)", () => {
    it("allows FRONT_DESK only, creates internal note + Management-only notification with idempotency, leaves formal escalation fields null, and hides note from DEPARTMENT", async () => {
      const c = await submitComplaintFixture();
      await request(app)
        .post(`/api/v1/staff/complaints/${c.id}/assign`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .send({ departmentKey: "FACILITY" });

      // MANAGEMENT and DEPARTMENT denied -> 403
      for (const token of [mgmtToken, facilityToken]) {
        expect(
          (
            await request(app)
              .post(`/api/v1/staff/complaints/${c.id}/request-management-attention`)
              .set("Authorization", `Bearer ${token}`)
              .send({ reason: "Blocked attention request", clientRequestId: "attn-blocked-1" })
          ).status
        ).toBe(403);
      }

      // Front Desk attention request succeeds -> 201
      const attn1 = await request(app)
        .post(`/api/v1/staff/complaints/${c.id}/request-management-attention`)
        .set("Authorization", `Bearer ${frontDeskToken}`)
        .set("X-Request-Id", "req-attn-1")
        .send({
          reason: "SECRET_ATTN_REASON: VIP guest requested manager callback at reception.",
          clientRequestId: "fd-attn-key-001",
        });

      expect(attn1.status).toBe(201);
      expect(attn1.body.duplicate).toBe(false);
      // Does NOT populate formal escalation fields or alter status/assignment
      expect(attn1.body.data.escalationRequestedAt).toBeNull();
      expect(attn1.body.data.escalationReason).toBeNull();
      expect(attn1.body.data.status).toBe("ASSIGNED");
      expect(attn1.body.data.departmentKey).toBe("FACILITY");

      // Internal note visible to Management & Front Desk, hidden from Department
      const mgmtDetail = await request(app)
        .get(`/api/v1/staff/complaints/${c.id}`)
        .set("Authorization", `Bearer ${mgmtToken}`);
      expect(
        mgmtDetail.body.data.updates.some((u) =>
          u.message.includes("[Management Attention Request] SECRET_ATTN_REASON")
        )
      ).toBe(true);

      const deptDetail = await request(app)
        .get(`/api/v1/staff/complaints/${c.id}`)
        .set("Authorization", `Bearer ${facilityToken}`);
      expect(JSON.stringify(deptDetail.body)).not.toContain("SECRET_ATTN_REASON");
      expect(JSON.stringify(deptDetail.body)).not.toContain("Management Attention Request");

      // Management-only notification queued (distinct template, NOT formal escalation)
      const attnNotifs = await prisma.notification.findMany({
        where: { complaintId: c.id, type: "INTERNAL_COMPLAINT_ESCALATED" },
      });
      expect(attnNotifs).toHaveLength(1);
      expect(attnNotifs[0].payload?.eventKind).toBe("MANAGEMENT_ATTENTION_REQUEST");
      expect(attnNotifs[0].payload?.audience).toBe("MANAGEMENT");

      const fullComplaint = await prisma.complaint.findUnique({ where: { id: c.id } });
      const renderedAttn = buildNotificationEmail({ ...attnNotifs[0], complaint: fullComplaint });
      expect(renderedAttn.subject).toContain("[Management Attention Requested]");
      expect(renderedAttn.subject).not.toContain("[Escalation]");

      // Duplicate clientRequestId returns 200 duplicate: true without duplicate note/notification/audit
      const attnReplay = await request(app)
        .post(`/api/v1/staff/complaints/${c.id}/request-management-attention`)
        .set("Authorization", `Bearer ${frontDeskToken}`)
        .send({
          reason: "SECRET_ATTN_REASON: VIP guest requested manager callback at reception.",
          clientRequestId: "fd-attn-key-001",
        });
      expect(attnReplay.status).toBe(200);
      expect(attnReplay.body.duplicate).toBe(true);
      expect(attnReplay.body.notificationId).toBe(attn1.body.notificationId);
      expect(
        await prisma.notification.count({
          where: { complaintId: c.id, type: "INTERNAL_COMPLAINT_ESCALATED" },
        })
      ).toBe(1);
      expect(
        await prisma.complaintUpdate.count({
          where: { complaintId: c.id, authorRole: "FRONT_DESK" },
        })
      ).toBe(1);

      // Notification failure rolls back internal note & audit; worker NOT called
      const workerMock = vi.fn();
      await expect(
        requestManagementAttention(
          frontDesk,
          c.id,
          { reason: "Should roll back note", clientRequestId: "fd-attn-rollback-1" },
          {
            notificationCreator: async () => {
              throw new Error("Simulated attention notification failure");
            },
            triggerWorker: workerMock,
          }
        )
      ).rejects.toThrow("Simulated attention notification failure");
      expect(workerMock).not.toHaveBeenCalled();
      expect(
        await prisma.complaintUpdate.count({
          where: { complaintId: c.id, authorRole: "FRONT_DESK" },
        })
      ).toBe(1);

      // Audit metadata excludes raw reason text and PII
      const attnAudits = await prisma.auditEvent.findMany({
        where: { entityType: "COMPLAINT", entityId: c.id, action: "COMPLAINT_UPDATE_ADDED" },
      });
      expect(attnAudits).toHaveLength(1);
      expect(JSON.stringify(attnAudits)).not.toContain("SECRET_ATTN_REASON");
      expect(JSON.stringify(attnAudits)).not.toContain("ngozi.private@example.com");

      // Concurrent duplicate Front Desk attention requests -> [200, 201], exactly 1 new note + 1 new notification
      const [a1, a2] = await Promise.all([
        request(app)
          .post(`/api/v1/staff/complaints/${c.id}/request-management-attention`)
          .set("Authorization", `Bearer ${frontDeskToken}`)
          .send({
            reason: "Concurrent attention duplicate check.",
            clientRequestId: "fd-attn-concurrent-1",
          }),
        request(app)
          .post(`/api/v1/staff/complaints/${c.id}/request-management-attention`)
          .set("Authorization", `Bearer ${frontDeskToken}`)
          .send({
            reason: "Concurrent attention duplicate check.",
            clientRequestId: "fd-attn-concurrent-1",
          }),
      ]);
      expect([a1.status, a2.status].sort()).toEqual([200, 201]);
      expect([a1.body.duplicate, a2.body.duplicate].sort()).toEqual([false, true]);
      expect(a1.body.notificationId).toBe(a2.body.notificationId);
      expect(
        await prisma.complaintUpdate.count({
          where: { complaintId: c.id, authorRole: "FRONT_DESK" },
        })
      ).toBe(2); // 1 from earlier + 1 from concurrent pair
      expect(
        await prisma.notification.count({
          where: { complaintId: c.id, type: "INTERNAL_COMPLAINT_ESCALATED" },
        })
      ).toBe(2);

      // Audit failure rolls back requestManagementAttention (no note, no notification, worker not called)
      const attnWorkerMock = vi.fn();
      await expect(
        requestManagementAttention(
          frontDesk,
          c.id,
          { reason: "Should roll back on audit failure", clientRequestId: "fd-attn-audit-rb-1" },
          {
            auditRecorder: async () => {
              throw new Error("Simulated audit failure on attention request");
            },
            triggerWorker: attnWorkerMock,
          }
        )
      ).rejects.toThrow("Simulated audit failure on attention request");
      expect(attnWorkerMock).not.toHaveBeenCalled();
      expect(
        await prisma.complaintUpdate.count({
          where: { complaintId: c.id, authorRole: "FRONT_DESK" },
        })
      ).toBe(2);
      expect(
        await prisma.notification.count({
          where: { complaintId: c.id, type: "INTERNAL_COMPLAINT_ESCALATED" },
        })
      ).toBe(2);
    });

    it("renders FORMAL_ESCALATION and MANAGEMENT_ATTENTION_REQUEST distinctly through the real notification worker pipeline", async () => {
      const c = await submitComplaintFixture();
      await request(app)
        .post(`/api/v1/staff/complaints/${c.id}/assign`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .send({ departmentKey: "FACILITY" });

      // Mark prior submission/assignment notifications SENT so worker processes only Phase 6C-2 notifications
      await prisma.notification.updateMany({
        where: { complaintId: c.id },
        data: { status: "SENT" },
      });

      const workerNoop = vi.fn();
      await escalateComplaint(
        mgmt,
        c.id,
        { reason: "Worker pipeline formal escalation reason." },
        { triggerWorker: workerNoop }
      );
      await requestManagementAttention(
        frontDesk,
        c.id,
        {
          reason: "Worker pipeline attention request reason.",
          clientRequestId: "worker-pipeline-attn-1",
        },
        { triggerWorker: workerNoop }
      );

      const sendEmail = vi.fn().mockResolvedValue({ ok: true, providerMessageId: "re_6c2_ok" });
      const processed = await processPendingNotifications({ sendEmail });
      expect(processed).toHaveLength(3); // 2 formal escalation (MGMT + DEPT) + 1 attention request (MGMT)
      expect(processed.every((n) => n.status === "SENT")).toBe(true);
      expect(sendEmail).toHaveBeenCalledTimes(3);

      const sentEmails = sendEmail.mock.calls.map((call) => call[0]);
      const formalEmails = sentEmails.filter((e) => e.subject.includes("[Escalation]"));
      const attentionEmails = sentEmails.filter((e) =>
        e.subject.includes("[Management Attention Requested]")
      );
      expect(formalEmails).toHaveLength(2);
      expect(attentionEmails).toHaveLength(1);
      expect(attentionEmails[0].text).toContain("Front Desk Management-Attention Request");
      expect(attentionEmails[0].text).toContain("Worker pipeline attention request reason.");
      expect(attentionEmails[0].subject).not.toContain("[Escalation]");

      // Verify privacy across all escalation emails sent through worker
      for (const email of formalEmails) {
        const combined = `${email.subject}\n${email.text}\n${email.html}`;
        expect(combined).not.toContain("ngozi.private@example.com");
        expect(combined).not.toContain("+2348055566677");
      }
    });
  });
});
