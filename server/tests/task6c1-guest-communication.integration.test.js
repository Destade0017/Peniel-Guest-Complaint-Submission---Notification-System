import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import express from "express";
import request from "supertest";
import { describe, it, expect, vi, beforeEach, afterAll } from "vitest";
import app from "../src/app.js";
import prisma from "../src/db/prisma.js";
import { errorHandler, notFoundHandler } from "../src/middlewares/errorHandler.js";
import { createGuestCommunicationRateLimiter } from "../src/middlewares/rateLimitter.js";
import { requestIdMiddleware } from "../src/middlewares/requestId.js";
import { createStaffRouter } from "../src/routes/staff.routes.js";
import { seedDepartments } from "../prisma/seed-departments.js";
import { seedStaffAccounts } from "../prisma/seed-staff.js";
import { buildNotificationEmail } from "../src/email/complaint-email.template.js";
import { processPendingNotifications } from "../src/workers/notification.worker.js";
import {
  dismissAwaitingGuestCommunication,
  queueGuestCommunication,
} from "../src/services/staff-complaint.service.js";
import { cleanTestDatabase } from "./helpers/test-db-cleanup.js";

async function loginAs(email, password = "TestPassword123!") {
  const res = await request(app).post("/api/v1/auth/login").send({ email, password });
  expect(res.status).toBe(200);
  return res.body.data.token;
}

describe("Task 6C-1 — Guest Communication & Awaiting-Communication Workflow", () => {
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
      guestName: "Chidi Okonkwo",
      roomNumber: "E-202",
      block: "EBENEZER",
      phone: "+2348011199988",
      email: "chidi.guest@example.com",
      category: "MAINTENANCE_FACILITIES",
      subject: "Balcony light flickering",
      description: "The balcony light has been flickering since yesterday evening.",
    });
    expect(res.status).toBe(201);
    return prisma.complaint.findUnique({ where: { reference: res.body.data.reference } });
  }

  describe("1. Guest communication queuing, idempotency, privacy & rollback", () => {
    it("allows Management & Front Desk (denies Department), clears awaiting flag, preserves status, enforces idempotency, and keeps Department PII-free", async () => {
      const c = await submitComplaintFixture();

      // Assign to FACILITY -> sets awaitingGuestCommunication = true
      const assignRes = await request(app)
        .post(`/api/v1/staff/complaints/${c.id}/assign`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .send({ departmentKey: "FACILITY" });
      expect(assignRes.status).toBe(200);
      expect(assignRes.body.data.awaitingGuestCommunication).toBe(true);

      // Department denied -> 403
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/complaints/${c.id}/guest-communications`)
            .set("Authorization", `Bearer ${facilityToken}`)
            .send({
              subject: "Update on your room",
              bodyText: "We are looking into your balcony light.",
              clientRequestId: "dept-blocked-1",
            })
        ).status
      ).toBe(403);

      // Unknown properties rejected -> 400
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/complaints/${c.id}/guest-communications`)
            .set("Authorization", `Bearer ${frontDeskToken}`)
            .send({
              subject: "Update",
              bodyText: "Valid message body text.",
              clientRequestId: "req-unknown-prop",
              toEmail: "spoof@example.com",
            })
        ).status
      ).toBe(400);

      // Front Desk queues guest communication -> 201, clears flag, preserves status ASSIGNED
      const fdComm = await request(app)
        .post(`/api/v1/staff/complaints/${c.id}/guest-communications`)
        .set("Authorization", `Bearer ${frontDeskToken}`)
        .set("X-Request-Id", "req-fd-comm-1")
        .send({
          subject: "Update on your balcony light",
          bodyText: "Our technician has been scheduled to inspect your balcony light shortly.",
          clientRequestId: "fd-comm-key-001",
        });

      expect(fdComm.status).toBe(201);
      expect(fdComm.body.duplicate).toBe(false);
      expect(fdComm.body.data).toMatchObject({
        complaintId: c.id,
        sentByRole: "FRONT_DESK",
        toEmail: "chidi.guest@example.com",
        clientRequestId: "fd-comm-key-001",
      });

      const afterComm = await prisma.complaint.findUnique({ where: { id: c.id } });
      expect(afterComm.status).toBe("ASSIGNED"); // Status unchanged
      expect(afterComm.awaitingGuestCommunication).toBe(false);
      expect(afterComm.lastGuestCommunicationAt).toBeInstanceOf(Date);

      // Duplicate clientRequestId returns 200 duplicate: true with original ID and zero extra rows
      const replay = await request(app)
        .post(`/api/v1/staff/complaints/${c.id}/guest-communications`)
        .set("Authorization", `Bearer ${frontDeskToken}`)
        .send({
          subject: "Update on your balcony light",
          bodyText: "Our technician has been scheduled to inspect your balcony light shortly.",
          clientRequestId: "fd-comm-key-001",
        });
      expect(replay.status).toBe(200);
      expect(replay.body.duplicate).toBe(true);
      expect(replay.body.data.id).toBe(fdComm.body.data.id);
      expect(await prisma.guestCommunication.count({ where: { complaintId: c.id } })).toBe(1);

      // Management can also queue communication
      const mgmtComm = await request(app)
        .post(`/api/v1/staff/complaints/${c.id}/guest-communications`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .send({
          subject: "Management follow-up",
          bodyText: "Thank you for your patience while we resolve this issue.",
          clientRequestId: "mgmt-comm-key-001",
        });
      expect(mgmtComm.status).toBe(201);

      // Management & Front Desk see communication history; Department sees NEITHER history NOR contact PII
      const mgmtDetail = await request(app)
        .get(`/api/v1/staff/complaints/${c.id}`)
        .set("Authorization", `Bearer ${mgmtToken}`);
      expect(mgmtDetail.status).toBe(200);
      expect(mgmtDetail.body.data.communications).toHaveLength(2);

      const deptDetail = await request(app)
        .get(`/api/v1/staff/complaints/${c.id}`)
        .set("Authorization", `Bearer ${facilityToken}`);
      expect(deptDetail.status).toBe(200);
      expect(deptDetail.body.data.communications).toBeUndefined();
      expect(JSON.stringify(deptDetail.body)).not.toContain("chidi.guest@example.com");
      expect(JSON.stringify(deptDetail.body)).not.toContain("+2348011199988");

      // Audit event GUEST_EMAIL_QUEUED excludes guest email, subject, and bodyText
      const audits = await prisma.auditEvent.findMany({
        where: { entityType: "COMPLAINT", entityId: c.id, action: "GUEST_EMAIL_QUEUED" },
      });
      expect(audits).toHaveLength(2);
      const serializedAudits = JSON.stringify(audits);
      expect(serializedAudits).not.toContain("chidi.guest@example.com");
      expect(serializedAudits).not.toContain("Our technician has been scheduled");
    });

    it("rejects anonymised complaint (409), rolls back on notification failure, and triggers worker only after commit", async () => {
      const c = await submitComplaintFixture();
      const workerMock = vi.fn();

      // Failed notification creation rolls back communication, flag, and audit; worker NOT triggered
      await expect(
        queueGuestCommunication(
          mgmt,
          c.id,
          {
            subject: "Will roll back",
            bodyText: "Notification failure should roll back everything.",
            clientRequestId: "rollback-notif-1",
          },
          {
            notificationCreator: async () => {
              throw new Error("Simulated notification insert failure");
            },
            triggerWorker: workerMock,
          }
        )
      ).rejects.toThrow("Simulated notification insert failure");

      expect(workerMock).not.toHaveBeenCalled();
      expect(await prisma.guestCommunication.count({ where: { complaintId: c.id } })).toBe(0);
      expect(
        await prisma.auditEvent.count({
          where: { entityType: "COMPLAINT", entityId: c.id, action: "GUEST_EMAIL_QUEUED" },
        })
      ).toBe(0);

      // Successful commit triggers worker exactly once; duplicate replay does NOT re-trigger worker
      await queueGuestCommunication(
        mgmt,
        c.id,
        {
          subject: "Committed message",
          bodyText: "This message commits cleanly.",
          clientRequestId: "commit-worker-1",
        },
        { triggerWorker: workerMock }
      );
      expect(workerMock).toHaveBeenCalledTimes(1);

      await queueGuestCommunication(
        mgmt,
        c.id,
        {
          subject: "Committed message",
          bodyText: "This message commits cleanly.",
          clientRequestId: "commit-worker-1",
        },
        { triggerWorker: workerMock }
      );
      expect(workerMock).toHaveBeenCalledTimes(1);

      // Anonymised complaint (null email) returns 409 without creating records
      await prisma.complaint.update({
        where: { id: c.id },
        data: { email: null },
      });
      const anonRes = await request(app)
        .post(`/api/v1/staff/complaints/${c.id}/guest-communications`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .send({
          subject: "Cannot send",
          bodyText: "Guest contact details were anonymised.",
          clientRequestId: "anon-comm-1",
        });
      expect(anonRes.status).toBe(409);
      expect(await prisma.guestCommunication.count({ where: { complaintId: c.id } })).toBe(1);
    });

    it("handles concurrent duplicate guest communications, rejects cross-complaint clientRequestId reuse (409), allows REJECTED complaint communication, and rolls back on audit failure", async () => {
      const c1 = await submitComplaintFixture();
      const c2 = await submitComplaintFixture();

      // Concurrent duplicate requests with the same clientRequestId -> [200, 201], exactly 1 comm + 1 notification
      const [r1, r2] = await Promise.all([
        request(app)
          .post(`/api/v1/staff/complaints/${c1.id}/guest-communications`)
          .set("Authorization", `Bearer ${frontDeskToken}`)
          .send({
            subject: "Concurrent duplicate test",
            bodyText: "Ensuring overlapping retries create only one message.",
            clientRequestId: "concurrent-dup-key-1",
          }),
        request(app)
          .post(`/api/v1/staff/complaints/${c1.id}/guest-communications`)
          .set("Authorization", `Bearer ${frontDeskToken}`)
          .send({
            subject: "Concurrent duplicate test",
            bodyText: "Ensuring overlapping retries create only one message.",
            clientRequestId: "concurrent-dup-key-1",
          }),
      ]);

      expect([r1.status, r2.status].sort()).toEqual([200, 201]);
      expect([r1.body.duplicate, r2.body.duplicate].sort()).toEqual([false, true]);
      expect(r1.body.data.id).toBe(r2.body.data.id);
      expect(await prisma.guestCommunication.count({ where: { complaintId: c1.id } })).toBe(1);
      expect(
        await prisma.notification.count({
          where: { complaintId: c1.id, type: "GUEST_CUSTOM_MESSAGE" },
        })
      ).toBe(1);

      // Reusing same clientRequestId on another complaint returns 409 without creating records
      const crossReuse = await request(app)
        .post(`/api/v1/staff/complaints/${c2.id}/guest-communications`)
        .set("Authorization", `Bearer ${frontDeskToken}`)
        .send({
          subject: "Cross complaint reuse",
          bodyText: "This should be rejected with 409.",
          clientRequestId: "concurrent-dup-key-1",
        });
      expect(crossReuse.status).toBe(409);
      expect(await prisma.guestCommunication.count({ where: { complaintId: c2.id } })).toBe(0);

      // Guest communication works on REJECTED complaint without reopening or changing status
      const rejected = await request(app)
        .post(`/api/v1/staff/complaints/${c2.id}/reject`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .send({ reason: "Out of scope for hotel maintenance." });
      expect(rejected.status).toBe(200);
      expect(rejected.body.data.awaitingGuestCommunication).toBe(true);

      const postRejectComm = await request(app)
        .post(`/api/v1/staff/complaints/${c2.id}/guest-communications`)
        .set("Authorization", `Bearer ${frontDeskToken}`)
        .send({
          subject: "Regarding your recent submission",
          bodyText: "Thank you for reaching out. Please contact reception for further assistance.",
          clientRequestId: "post-reject-comm-1",
        });
      expect(postRejectComm.status).toBe(201);
      const afterRejectComm = await prisma.complaint.findUnique({ where: { id: c2.id } });
      expect(afterRejectComm.status).toBe("REJECTED");
      expect(afterRejectComm.awaitingGuestCommunication).toBe(false);

      // Audit failure rolls back queueGuestCommunication and does not trigger worker
      const c3 = await submitComplaintFixture();
      const workerMock = vi.fn();
      await expect(
        queueGuestCommunication(
          mgmt,
          c3.id,
          {
            subject: "Audit rollback test",
            bodyText: "Should roll back communication and notification on audit failure.",
            clientRequestId: "audit-rollback-comm-1",
          },
          {
            auditRecorder: async () => {
              throw new Error("Simulated audit failure on guest communication");
            },
            triggerWorker: workerMock,
          }
        )
      ).rejects.toThrow("Simulated audit failure on guest communication");

      expect(workerMock).not.toHaveBeenCalled();
      expect(await prisma.guestCommunication.count({ where: { complaintId: c3.id } })).toBe(0);
      expect(
        await prisma.notification.count({
          where: { complaintId: c3.id, type: "GUEST_CUSTOM_MESSAGE" },
        })
      ).toBe(0);
    });
  });

  describe("2. Awaiting-communication triggers, dismissal & concurrency", () => {
    it("sets awaitingGuestCommunication on all 5 approved transitions, NOT on internal notes or reassignment, and enforces dismissal rules", async () => {
      const c = await submitComplaintFixture();
      expect(c.awaitingGuestCommunication).toBe(false);

      // 1. SUBMITTED -> ASSIGNED sets flag
      const assigned = await request(app)
        .post(`/api/v1/staff/complaints/${c.id}/assign`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .send({ departmentKey: "FACILITY" });
      expect(assigned.body.data.awaitingGuestCommunication).toBe(true);

      // Department cannot dismiss -> 403
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/complaints/${c.id}/dismiss-awaiting-communication`)
            .set("Authorization", `Bearer ${facilityToken}`)
        ).status
      ).toBe(403);

      // Front Desk dismisses -> 200, flag cleared, audit recorded; repeated dismiss -> 409
      const dismissed = await request(app)
        .post(`/api/v1/staff/complaints/${c.id}/dismiss-awaiting-communication`)
        .set("Authorization", `Bearer ${frontDeskToken}`);
      expect(dismissed.status).toBe(200);
      expect(dismissed.body.data.awaitingGuestCommunication).toBe(false);

      expect(
        (
          await request(app)
            .post(`/api/v1/staff/complaints/${c.id}/dismiss-awaiting-communication`)
            .set("Authorization", `Bearer ${mgmtToken}`)
        ).status
      ).toBe(409);

      // Retired INTERNAL POST /updates is rejected (403 for DEPARTMENT, 400 for FRONT_DESK) and leaves flag false
      const deptNoteRes = await request(app)
        .post(`/api/v1/staff/complaints/${c.id}/updates`)
        .set("Authorization", `Bearer ${facilityToken}`)
        .send({ message: "Internal note checking spare bulbs.", visibility: "INTERNAL" });
      expect(deptNoteRes.status).toBe(403);
      const fdNoteRes = await request(app)
        .post(`/api/v1/staff/complaints/${c.id}/updates`)
        .set("Authorization", `Bearer ${frontDeskToken}`)
        .send({ message: "Internal note checking spare bulbs.", visibility: "INTERNAL" });
      expect(fdNoteRes.status).toBe(400);
      expect(
        (await prisma.complaint.findUnique({ where: { id: c.id } })).awaitingGuestCommunication
      ).toBe(false);

      // Internal Conversation message (ComplaintMessage) succeeds and does NOT set awaitingGuestCommunication
      const msgRes = await request(app)
        .post(`/api/v1/staff/complaints/${c.id}/messages`)
        .set("Authorization", `Bearer ${facilityToken}`)
        .send({
          body: "Checking spare bulbs in storage.",
          clientRequestId: `msg-${c.id}-1`,
        });
      expect(msgRes.status).toBe(201);
      expect(
        (await prisma.complaint.findUnique({ where: { id: c.id } })).awaitingGuestCommunication
      ).toBe(false);

      // Reassignment does NOT set flag
      const reassignRes = await request(app)
        .post(`/api/v1/staff/complaints/${c.id}/reassign`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .send({ departmentKey: "HOUSEKEEPING", reason: "Reassigned for check" });
      expect(reassignRes.status).toBe(200);
      expect(reassignRes.body.data.awaitingGuestCommunication).toBe(false);

      // Reassign back to FACILITY (still false)
      await request(app)
        .post(`/api/v1/staff/complaints/${c.id}/reassign`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .send({ departmentKey: "FACILITY", reason: "Back to facility" });

      // 2. ASSIGNED -> IN_PROGRESS sets flag
      const started = await request(app)
        .post(`/api/v1/staff/complaints/${c.id}/start-work`)
        .set("Authorization", `Bearer ${facilityToken}`);
      expect(started.status).toBe(200);
      expect(
        (await prisma.complaint.findUnique({ where: { id: c.id } })).awaitingGuestCommunication
      ).toBe(true);

      // Management dismisses
      await dismissAwaitingGuestCommunication(mgmt, c.id);

      // 3. IN_PROGRESS -> RESOLUTION_SUBMITTED sets flag
      const submittedRes = await request(app)
        .post(`/api/v1/staff/complaints/${c.id}/resolutions`)
        .set("Authorization", `Bearer ${facilityToken}`)
        .send({ summary: "Replaced balcony LED fixture and tested circuit." });
      expect(submittedRes.status).toBe(201);
      expect(
        (await prisma.complaint.findUnique({ where: { id: c.id } })).awaitingGuestCommunication
      ).toBe(true);

      await dismissAwaitingGuestCommunication(mgmt, c.id);

      // Resolution return (RESOLUTION_SUBMITTED -> IN_PROGRESS) does NOT set flag
      const returnedRes = await request(app)
        .post(`/api/v1/staff/complaints/${c.id}/resolutions/return`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .send({ reviewNote: "Please confirm dimmer switch test as well." });
      expect(returnedRes.status).toBe(200);
      expect(returnedRes.body.data.status).toBe("IN_PROGRESS");
      expect(returnedRes.body.data.awaitingGuestCommunication).toBe(false);

      // Failed transition (invalid reject on IN_PROGRESS) does NOT set flag
      const failedReject = await request(app)
        .post(`/api/v1/staff/complaints/${c.id}/reject`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .send({ reason: "Should fail because complaint is IN_PROGRESS." });
      expect(failedReject.status).toBe(409);
      expect(
        (await prisma.complaint.findUnique({ where: { id: c.id } })).awaitingGuestCommunication
      ).toBe(false);

      // Re-submit resolution so we can approve and close
      const resubmittedRes = await request(app)
        .post(`/api/v1/staff/complaints/${c.id}/resolutions`)
        .set("Authorization", `Bearer ${facilityToken}`)
        .send({ summary: "Replaced balcony LED fixture and verified dimmer switch." });
      expect(resubmittedRes.status).toBe(201);
      await dismissAwaitingGuestCommunication(mgmt, c.id);

      // Audit failure rolls back dismissAwaitingGuestCommunication
      await prisma.complaint.update({
        where: { id: c.id },
        data: { awaitingGuestCommunication: true },
      });
      await expect(
        dismissAwaitingGuestCommunication(mgmt, c.id, {
          auditRecorder: async () => {
            throw new Error("Simulated audit failure on dismiss");
          },
        })
      ).rejects.toThrow("Simulated audit failure on dismiss");
      expect(
        (await prisma.complaint.findUnique({ where: { id: c.id } })).awaitingGuestCommunication
      ).toBe(true);
      await dismissAwaitingGuestCommunication(mgmt, c.id);

      // 4. RESOLUTION_SUBMITTED -> CLOSED sets flag
      const approved = await request(app)
        .post(`/api/v1/staff/complaints/${c.id}/resolutions/approve`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .send({});
      expect(approved.status).toBe(200);
      expect(approved.body.data.status).toBe("CLOSED");
      expect(approved.body.data.awaitingGuestCommunication).toBe(true);

      // Terminal CLOSED complaint still allows guest communication without reopening
      const postCloseComm = await request(app)
        .post(`/api/v1/staff/complaints/${c.id}/guest-communications`)
        .set("Authorization", `Bearer ${frontDeskToken}`)
        .send({
          subject: "Your issue has been resolved",
          bodyText: "We have replaced the balcony LED fixture. Please let us know if you need anything else.",
          clientRequestId: "post-close-comm-1",
        });
      expect(postCloseComm.status).toBe(201);
      const afterCloseComm = await prisma.complaint.findUnique({ where: { id: c.id } });
      expect(afterCloseComm.status).toBe("CLOSED");
      expect(afterCloseComm.awaitingGuestCommunication).toBe(false);

      // 5. SUBMITTED -> REJECTED sets flag
      const c2 = await submitComplaintFixture();
      const rejected = await request(app)
        .post(`/api/v1/staff/complaints/${c2.id}/reject`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .send({ reason: "Duplicate complaint submission." });
      expect(rejected.status).toBe(200);
      expect(rejected.body.data.status).toBe("REJECTED");
      expect(rejected.body.data.awaitingGuestCommunication).toBe(true);

      expect(
        await prisma.auditEvent.count({
          where: {
            entityType: "COMPLAINT",
            entityId: c.id,
            action: "COMPLAINT_AWAITING_COMM_DISMISSED",
          },
        })
      ).toBe(5);
    });

    it("serializes concurrent transition and guest communication without losing newer flag state", async () => {
      const c = await submitComplaintFixture();
      await request(app)
        .post(`/api/v1/staff/complaints/${c.id}/assign`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .send({ departmentKey: "FACILITY" });

      // Race: FACILITY starts work (sets awaiting=true) while FRONT_DESK sends communication (sets awaiting=false)
      const [startRes, commRes] = await Promise.all([
        request(app)
          .post(`/api/v1/staff/complaints/${c.id}/start-work`)
          .set("Authorization", `Bearer ${facilityToken}`),
        request(app)
          .post(`/api/v1/staff/complaints/${c.id}/guest-communications`)
          .set("Authorization", `Bearer ${frontDeskToken}`)
          .send({
            subject: "Concurrent guest update",
            bodyText: "Our facility team is attending to your request.",
            clientRequestId: "concurrent-comm-1",
          }),
      ]);

      expect(startRes.status).toBe(200);
      expect(commRes.status).toBe(201);

      const finalComplaint = await prisma.complaint.findUnique({ where: { id: c.id } });
      expect(finalComplaint.status).toBe("IN_PROGRESS");
      expect(finalComplaint.lastGuestCommunicationAt).toBeInstanceOf(Date);
      // Both serialized cleanly via FOR UPDATE: version incremented twice (assign=2, then +2 = 4)
      expect(finalComplaint.version).toBe(4);
    });
  });

  describe("3. Email templates (GUEST_CUSTOM_MESSAGE & INTERNAL_COMPLAINT_ESCALATED)", () => {
    it("renders GUEST_CUSTOM_MESSAGE safely and excludes sensitive guest PII from DEPARTMENT escalation template", () => {
      const mockComplaint = {
        reference: "PEN-20261216-TPL001",
        guestName: "Chidi Okonkwo",
        roomNumber: "E-202",
        block: "EBENEZER",
        email: "chidi-secret@example.com",
        phone: "+2348099900011",
        category: "MAINTENANCE_FACILITIES",
        departmentKey: "FACILITY",
        subject: "Balcony light flickering",
        status: "IN_PROGRESS",
        rejectionReason: "INTERNAL_REJECTION_SECRET",
        trackingTokenHash: "SECRET_HASH",
      };

      const guestEmail = buildNotificationEmail({
        type: "GUEST_CUSTOM_MESSAGE",
        complaint: mockComplaint,
        payload: {
          subject: "Technician scheduled",
          bodyText: "Our technician will visit room E-202 at 3:00 PM.",
        },
      });
      expect(guestEmail.subject).toContain("PEN-20261216-TPL001");
      expect(guestEmail.subject).toContain("Technician scheduled");
      expect(guestEmail.text).toContain("Our technician will visit room E-202 at 3:00 PM.");
      expect(guestEmail.html).not.toContain("INTERNAL_REJECTION_SECRET");
      expect(guestEmail.text).not.toContain("INTERNAL_REJECTION_SECRET");
      expect(guestEmail.html).not.toContain("SECRET_HASH");

      const deptEscEmail = buildNotificationEmail({
        type: "INTERNAL_COMPLAINT_ESCALATED",
        complaint: mockComplaint,
        payload: {
          eventKind: "FORMAL_ESCALATION",
          audience: "DEPARTMENT",
          escalationReason: "Guest has waited over 4 hours without update.",
          escalatedByLabel: "Peniel Management",
          departmentName: "Facility",
        },
      });
      expect(deptEscEmail.subject).toContain("[Escalation]");
      expect(deptEscEmail.subject).toContain("PEN-20261216-TPL001");
      expect(deptEscEmail.text).toContain("Guest has waited over 4 hours without update.");
      const combinedDept = `${deptEscEmail.subject}\n${deptEscEmail.text}\n${deptEscEmail.html}`;
      expect(combinedDept).not.toContain("chidi-secret@example.com");
      expect(combinedDept).not.toContain("+2348099900011");
      expect(combinedDept).not.toContain("INTERNAL_REJECTION_SECRET");
      expect(combinedDept).not.toContain("SECRET_HASH");

      // Missing and unknown eventKind fail closed
      expect(() =>
        buildNotificationEmail({
          type: "INTERNAL_COMPLAINT_ESCALATED",
          complaint: mockComplaint,
          payload: {
            audience: "MANAGEMENT",
            escalationReason: "Missing eventKind must fail closed.",
          },
        })
      ).toThrow(/eventKind/i);

      expect(() =>
        buildNotificationEmail({
          type: "INTERNAL_COMPLAINT_ESCALATED",
          complaint: mockComplaint,
          payload: {
            eventKind: "UNKNOWN_KIND",
            audience: "MANAGEMENT",
            escalationReason: "Unknown eventKind must fail closed.",
          },
        })
      ).toThrow(/eventKind/i);
    });

    it("delivers GUEST_CUSTOM_MESSAGE through the real notification worker pipeline", async () => {
      const c = await submitComplaintFixture();
      // Clear submission notifications so worker processes only our guest communication
      await prisma.notification.updateMany({
        where: { complaintId: c.id },
        data: { status: "SENT" },
      });

      const workerNoop = vi.fn();
      await queueGuestCommunication(
        frontDesk,
        c.id,
        {
          subject: "Worker pipeline delivery check",
          bodyText: "Your balcony light repair is confirmed for 4:00 PM.",
          clientRequestId: "worker-pipeline-guest-1",
        },
        { triggerWorker: workerNoop }
      );

      const sendEmail = vi.fn().mockResolvedValue({ ok: true, providerMessageId: "re_guest_1" });
      const processed = await processPendingNotifications({ sendEmail });
      expect(processed).toHaveLength(1);
      expect(processed[0].status).toBe("SENT");
      expect(sendEmail).toHaveBeenCalledTimes(1);
      const sent = sendEmail.mock.calls[0][0];
      expect(sent.to).toBe("chidi.guest@example.com");
      expect(sent.subject).toContain(c.reference);
      expect(sent.subject).toContain("Worker pipeline delivery check");
      expect(sent.text).toContain("Your balcony light repair is confirmed for 4:00 PM.");
      expect(sent.html).toContain("Your balcony light repair is confirmed for 4:00 PM.");
    });
  });

  describe("6. Dedicated guest-communication route rate limiting (Phase 4C)", () => {
    function buildRateLimitedStaffApp(limitOptions = {}) {
      const limitedApp = express();
      limitedApp.use(express.json({ limit: "16kb" }));
      limitedApp.use(requestIdMiddleware);
      limitedApp.use(
        "/api/v1/staff",
        createStaffRouter({
          guestCommunicationLimiter: createGuestCommunicationRateLimiter({
            limit: 2,
            windowMs: 60_000,
            skip: () => false,
            ...limitOptions,
          }),
        })
      );
      limitedApp.use(notFoundHandler);
      limitedApp.use(errorHandler);
      return limitedApp;
    }

    it("returns 429 JSON after exceeding threshold, enforces auth/role before limiter, isolates staff accounts, and preserves idempotency", async () => {
      const c = await submitComplaintFixture();
      const limitedApp = buildRateLimitedStaffApp({ limit: 2, windowMs: 60_000 });

      // Unauthenticated and unauthorised callers fail at auth/RBAC (401/403) before hitting rate limit
      const unauthRes = await request(limitedApp)
        .post(`/api/v1/staff/complaints/${c.id}/guest-communications`)
        .send({
          subject: "Unauth",
          bodyText: "Should not reach rate limiter.",
          clientRequestId: "rl-unauth-1",
        });
      expect(unauthRes.status).toBe(401);

      const deptRes = await request(limitedApp)
        .post(`/api/v1/staff/complaints/${c.id}/guest-communications`)
        .set("Authorization", `Bearer ${facilityToken}`)
        .send({
          subject: "Dept",
          bodyText: "Department cannot email guests.",
          clientRequestId: "rl-dept-1",
        });
      expect(deptRes.status).toBe(403);

      // 1st allowed request (201) + idempotent replay (200 duplicate: true, counts toward route hits)
      const first = await request(limitedApp)
        .post(`/api/v1/staff/complaints/${c.id}/guest-communications`)
        .set("Authorization", `Bearer ${frontDeskToken}`)
        .send({
          subject: "First update",
          bodyText: "Maintenance has picked up your request.",
          clientRequestId: "rl-fd-key-1",
        });
      expect(first.status).toBe(201);

      const secondReplay = await request(limitedApp)
        .post(`/api/v1/staff/complaints/${c.id}/guest-communications`)
        .set("Authorization", `Bearer ${frontDeskToken}`)
        .send({
          subject: "First update",
          bodyText: "Maintenance has picked up your request.",
          clientRequestId: "rl-fd-key-1",
        });
      expect(secondReplay.status).toBe(200);
      expect(secondReplay.body.duplicate).toBe(true);
      expect(secondReplay.body.data.id).toBe(first.body.data.id);

      // 3rd request by same Front Desk account exceeds limit=2 -> 429 JSON, zero new records
      const thirdBlocked = await request(limitedApp)
        .post(`/api/v1/staff/complaints/${c.id}/guest-communications`)
        .set("Authorization", `Bearer ${frontDeskToken}`)
        .send({
          subject: "Blocked burst",
          bodyText: "This burst request should be rate limited.",
          clientRequestId: "rl-fd-key-2",
        });
      expect(thirdBlocked.status).toBe(429);
      expect(thirdBlocked.body).toEqual({
        message: "Too many guest communication requests. Please wait a moment and try again.",
      });
      expect(thirdBlocked.headers["retry-after"]).toBeTruthy();

      // Different authenticated staff user (Management) on same IP still has independent quota
      const mgmtAllowed = await request(limitedApp)
        .post(`/api/v1/staff/complaints/${c.id}/guest-communications`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .send({
          subject: "Management follow-up",
          bodyText: "Independent staff quota remains available.",
          clientRequestId: "rl-mgmt-key-1",
        });
      expect(mgmtAllowed.status).toBe(201);

      expect(await prisma.guestCommunication.count({ where: { complaintId: c.id } })).toBe(2);
    });
  });
});
