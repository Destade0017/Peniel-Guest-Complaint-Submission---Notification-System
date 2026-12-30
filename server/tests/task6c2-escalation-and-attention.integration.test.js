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
import { requestManagementAttention } from "../src/services/staff-complaint.service.js";
import { cleanTestDatabase } from "./helpers/test-db-cleanup.js";

async function loginAs(email, password = "TestPassword123!") {
  const res = await request(app).post("/api/v1/auth/login").send({ email, password });
  expect(res.status).toBe(200);
  return res.body.data.token;
}

describe("Task 6C-2 — Formal Escalation Removed & Front Desk Management Attention Preserved", () => {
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

  describe("1. Removed formal escalation endpoints & deprecated API fields", () => {
    it("returns 404 for removed /escalate and /escalation/acknowledge routes across all staff roles without mutating DB", async () => {
      const c = await submitComplaintFixture();

      await request(app)
        .post(`/api/v1/staff/complaints/${c.id}/assign`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .send({ departmentKey: "FACILITY" });

      const notifsBefore = await prisma.notification.count({ where: { complaintId: c.id } });
      const auditsBefore = await prisma.auditEvent.count({
        where: { entityType: "COMPLAINT", entityId: c.id },
      });

      for (const token of [mgmtToken, frontDeskToken, facilityToken]) {
        const escRes = await request(app)
          .post(`/api/v1/staff/complaints/${c.id}/escalate`)
          .set("Authorization", `Bearer ${token}`)
          .send({ reason: "Removed endpoint check" });
        expect(escRes.status).toBe(404);

        const ackRes = await request(app)
          .post(`/api/v1/staff/complaints/${c.id}/escalation/acknowledge`)
          .set("Authorization", `Bearer ${token}`);
        expect(ackRes.status).toBe(404);
      }

      const persisted = await prisma.complaint.findUnique({ where: { id: c.id } });
      expect(persisted.escalationRequestedAt).toBeNull();
      expect(persisted.escalationReason).toBeNull();
      expect(persisted.escalationAcknowledgedAt).toBeNull();
      expect(await prisma.notification.count({ where: { complaintId: c.id } })).toBe(notifsBefore);
      expect(
        await prisma.auditEvent.count({ where: { entityType: "COMPLAINT", entityId: c.id } })
      ).toBe(auditsBefore);
    });

    it("omits all five deprecated escalation fields from list and detail responses even when legacy DB columns are populated", async () => {
      const c = await submitComplaintFixture();
      await request(app)
        .post(`/api/v1/staff/complaints/${c.id}/assign`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .send({ departmentKey: "FACILITY" });

      await prisma.complaint.update({
        where: { id: c.id },
        data: {
          escalationRequestedAt: new Date("2026-12-10T10:00:00.000Z"),
          escalationReason: "HISTORICAL_LEGACY_ESCALATION_REASON",
          escalationRequestedByAccountId: mgmt.id,
          escalationAcknowledgedAt: new Date("2026-12-10T11:00:00.000Z"),
          escalationAcknowledgedByAccountId: mgmt.id,
        },
      });

      const deprecatedFields = [
        "escalationRequestedAt",
        "escalationReason",
        "escalationRequestedByAccountId",
        "escalationAcknowledgedAt",
        "escalationAcknowledgedByAccountId",
      ];

      for (const token of [mgmtToken, frontDeskToken, facilityToken]) {
        const listRes = await request(app)
          .get("/api/v1/staff/complaints")
          .set("Authorization", `Bearer ${token}`);
        expect(listRes.status).toBe(200);
        const row = listRes.body.data.find((item) => item.id === c.id);
        expect(row).toBeDefined();
        for (const field of deprecatedFields) {
          expect(row[field]).toBeUndefined();
        }

        const detailRes = await request(app)
          .get(`/api/v1/staff/complaints/${c.id}`)
          .set("Authorization", `Bearer ${token}`);
        expect(detailRes.status).toBe(200);
        for (const field of deprecatedFields) {
          expect(detailRes.body.data[field]).toBeUndefined();
        }
        expect(JSON.stringify(detailRes.body)).not.toContain("HISTORICAL_LEGACY_ESCALATION_REASON");
      }
    });
  });

  describe("2. Front Desk Management-attention request (POST /request-management-attention)", () => {
    it("allows FRONT_DESK only, creates internal note + Management-only notification with idempotency, leaves legacy escalation columns null, and hides note from DEPARTMENT", async () => {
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
      expect(attn1.body.data.status).toBe("ASSIGNED");
      expect(attn1.body.data.departmentKey).toBe("FACILITY");
      expect(attn1.body.data.escalationRequestedAt).toBeUndefined();
      expect(attn1.body.data.escalationReason).toBeUndefined();

      // Database legacy escalation columns remain untouched (null)
      const rawComplaint = await prisma.complaint.findUnique({ where: { id: c.id } });
      expect(rawComplaint.escalationRequestedAt).toBeNull();
      expect(rawComplaint.escalationReason).toBeNull();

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

      const renderedAttn = buildNotificationEmail({ ...attnNotifs[0], complaint: rawComplaint });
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
      ).toBe(2);
      expect(
        await prisma.notification.count({
          where: { complaintId: c.id, type: "INTERNAL_COMPLAINT_ESCALATED" },
        })
      ).toBe(2);

      // Audit failure rolls back requestManagementAttention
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

    it("processes active MANAGEMENT_ATTENTION_REQUEST and historical legacy FORMAL_ESCALATION notifications safely through the real worker pipeline", async () => {
      const c = await submitComplaintFixture();
      await request(app)
        .post(`/api/v1/staff/complaints/${c.id}/assign`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .send({ departmentKey: "FACILITY" });

      // Mark prior submission/assignment notifications SENT
      await prisma.notification.updateMany({
        where: { complaintId: c.id },
        data: { status: "SENT" },
      });

      // Seed a legacy pending FORMAL_ESCALATION row to confirm backward-compatible worker safety
      await prisma.notification.create({
        data: {
          complaintId: c.id,
          type: "INTERNAL_COMPLAINT_ESCALATED",
          dedupeKey: `escalation:${c.id}:legacy-v1:MGMT`,
          toEmail: "management@peniel.example",
          ccEmails: [],
          payload: {
            eventKind: "FORMAL_ESCALATION",
            audience: "MANAGEMENT",
            escalationReason: "Legacy queued escalation reason.",
            escalatedByLabel: "Management",
            departmentName: "Facility",
          },
          status: "PENDING",
        },
      });

      const workerNoop = vi.fn();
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
      expect(processed).toHaveLength(2); // 1 legacy FORMAL_ESCALATION + 1 active MANAGEMENT_ATTENTION_REQUEST
      expect(processed.every((n) => n.status === "SENT")).toBe(true);
      expect(sendEmail).toHaveBeenCalledTimes(2);

      const sentEmails = sendEmail.mock.calls.map((call) => call[0]);
      const formalEmails = sentEmails.filter((e) => e.subject.includes("[Escalation]"));
      const attentionEmails = sentEmails.filter((e) =>
        e.subject.includes("[Management Attention Requested]")
      );
      expect(formalEmails).toHaveLength(1);
      expect(attentionEmails).toHaveLength(1);
      expect(attentionEmails[0].text).toContain("Front Desk Management-Attention Request");
      expect(attentionEmails[0].text).toContain("Worker pipeline attention request reason.");
      expect(attentionEmails[0].subject).not.toContain("[Escalation]");

      for (const email of formalEmails) {
        const combined = `${email.subject}\n${email.text}\n${email.html}`;
        expect(combined).not.toContain("ngozi.private@example.com");
        expect(combined).not.toContain("+2348055566677");
      }
    });
  });
});
