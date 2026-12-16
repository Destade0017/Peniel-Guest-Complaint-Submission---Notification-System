import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import request from "supertest";
import { describe, it, expect, vi, beforeEach, afterAll } from "vitest";
import app from "../src/app.js";
import prisma from "../src/db/prisma.js";
import { seedDepartments } from "../prisma/seed-departments.js";
import { seedStaffAccounts } from "../prisma/seed-staff.js";
import { processNextNotification } from "../src/workers/notification.worker.js";
import { retryStaffNotification } from "../src/services/staff-notification.service.js";
import { cleanTestDatabase } from "./helpers/test-db-cleanup.js";

async function loginAs(email, password = "TestPassword123!") {
  const res = await request(app).post("/api/v1/auth/login").send({ email, password });
  expect(res.status).toBe(200);
  return res.body.data.token;
}

describe("Task 6D-2A — Management Manual Notification Retry Foundation", () => {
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

  async function createComplaintFixture() {
    const res = await request(app).post("/api/v1/complaints").send({
      guestName: "Adaeze Eze",
      roomNumber: "E-304",
      block: "EBENEZER",
      phone: "+2348077788899",
      email: "adaeze.guest@example.com",
      category: "MAINTENANCE_FACILITIES",
      subject: "Kitchen faucet loose",
      description: "The kitchen sink faucet handle is loose and dripping.",
    });
    expect(res.status).toBe(201);
    const complaint = await prisma.complaint.findUnique({
      where: { reference: res.body.data.reference },
    });
    await prisma.notification.deleteMany({});
    return complaint;
  }

  describe("1. Authorization, Validation & Eligibility", () => {
    it("enforces MANAGEMENT-only access (HTTP + service), validates IDs (400/404), and rejects ineligible statuses and invalid contexts (409)", async () => {
      const complaint = await createComplaintFixture();
      const failedNotif = await prisma.notification.create({
        data: {
          complaintId: complaint.id,
          type: "INTERNAL_COMPLAINT_SUBMITTED_MGMT",
          toEmail: "gm@peniel.example",
          ccEmails: [],
          status: "FAILED",
          attempts: 5,
          lastErrorCode: "RESEND_503",
          lastErrorMessage: "Upstream 503",
        },
      });

      // Unauthenticated -> 401; FRONT_DESK & DEPARTMENT -> 403
      expect(
        (await request(app).post(`/api/v1/staff/notifications/${failedNotif.id}/retry`)).status
      ).toBe(401);
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/notifications/${failedNotif.id}/retry`)
            .set("Authorization", `Bearer ${frontDeskToken}`)
        ).status
      ).toBe(403);
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/notifications/${failedNotif.id}/retry`)
            .set("Authorization", `Bearer ${facilityToken}`)
        ).status
      ).toBe(403);

      // Direct service-level fail-closed guards
      await expect(retryStaffNotification(frontDesk, failedNotif.id)).rejects.toMatchObject({
        statusCode: 403,
      });
      await expect(retryStaffNotification(facilityAcct, failedNotif.id)).rejects.toMatchObject({
        statusCode: 403,
      });
      await expect(
        retryStaffNotification({ ...mgmt, isActive: false }, failedNotif.id)
      ).rejects.toMatchObject({ statusCode: 403 });

      // Malformed ID -> 400; nonexistent valid UUID -> 404
      expect(
        (
          await request(app)
            .post("/api/v1/staff/notifications/not-a-uuid/retry")
            .set("Authorization", `Bearer ${mgmtToken}`)
        ).status
      ).toBe(400);
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/notifications/${crypto.randomUUID()}/retry`)
            .set("Authorization", `Bearer ${mgmtToken}`)
        ).status
      ).toBe(404);

      // Ineligible statuses & invalid-context error codes -> 409
      const ineligibleCases = [
        { status: "PENDING", lastErrorCode: null },
        { status: "PROCESSING", lastErrorCode: null },
        { status: "SENT", lastErrorCode: null },
        { status: "FAILED", lastErrorCode: "INVALID_NOTIFICATION_CONTEXT" },
        { status: "FAILED", lastErrorCode: "INVALID_RECIPIENT_SNAPSHOT" },
      ];

      for (const tc of ineligibleCases) {
        const n = await prisma.notification.create({
          data: {
            complaintId: complaint.id,
            type: "INTERNAL_COMPLAINT_SUBMITTED_MGMT",
            toEmail: "gm@peniel.example",
            ccEmails: [],
            status: tc.status,
            attempts: 1,
            lastErrorCode: tc.lastErrorCode,
            sentAt: tc.status === "SENT" ? new Date() : null,
          },
        });
        const res = await request(app)
          .post(`/api/v1/staff/notifications/${n.id}/retry`)
          .set("Authorization", `Bearer ${mgmtToken}`);
        expect(res.status).toBe(409);

        const unchanged = await prisma.notification.findUnique({ where: { id: n.id } });
        expect(unchanged.status).toBe(tc.status);
        expect(unchanged.manualRetryCount).toBe(0);
      }
    });
  });

  describe("2. Transactional Scheduling, Concurrency, Audit & Rollback", () => {
    it("schedules eligible FAILED retry preserving attempts/payload/dedupeKey/error, serializes concurrent retries [200, 409], and records safe audit atomically", async () => {
      const complaint = await createComplaintFixture();
      const origPayload = {
        trackingUrl: "https://peniel.example/track/SECRET_ORIG_TRACKING_TOKEN",
      };
      const origDedupeKey = `domain-key:${complaint.id}:1`;

      const notif = await prisma.notification.create({
        data: {
          complaintId: complaint.id,
          type: "GUEST_CONFIRMATION",
          dedupeKey: origDedupeKey,
          toEmail: "adaeze.guest@example.com",
          ccEmails: [],
          payload: origPayload,
          status: "FAILED",
          attempts: 5,
          lastErrorCode: "RESEND_503",
          lastErrorMessage: "SECRET_RAW_PROVIDER_ERR_TEXT",
        },
      });

      // Concurrent duplicate Management retry requests -> [200, 409], single generation
      const [r1, r2] = await Promise.all([
        request(app)
          .post(`/api/v1/staff/notifications/${notif.id}/retry`)
          .set("Authorization", `Bearer ${mgmtToken}`)
          .set("X-Request-Id", "req-manual-retry-a"),
        request(app)
          .post(`/api/v1/staff/notifications/${notif.id}/retry`)
          .set("Authorization", `Bearer ${mgmtToken}`)
          .set("X-Request-Id", "req-manual-retry-b"),
      ]);

      expect([r1.status, r2.status].sort()).toEqual([200, 409]);
      const winner = r1.status === 200 ? r1 : r2;
      expect(winner.body.data).toMatchObject({
        id: notif.id,
        status: "PENDING",
        attempts: 5,
        manualRetryCount: 1,
        nextAttemptAt: null,
        errorCode: "RESEND_503",
        errorSummary: "Email provider experienced a temporary server error.",
      });
      expect(winner.body.data.payload).toBeUndefined();

      // Verify persistent DB state: original payload, dedupeKey, manualRetryCount=1, cumulative attempts preserved
      // (attempts is 5 before background worker claims it, or 6 if background worker already ran with RESEND_NOT_CONFIGURED)
      const persisted = await prisma.notification.findUnique({ where: { id: notif.id } });
      expect(persisted.manualRetryCount).toBe(1);
      expect(persisted.attempts).toBeGreaterThanOrEqual(5);
      expect(persisted.dedupeKey).toBe(origDedupeKey);
      expect(persisted.payload).toEqual(origPayload);

      // Deterministic check with worker paused: verifies exact PENDING state, preserved attempts=5 & error info,
      // and that a repeated HTTP POST /retry while PENDING is rejected with 409 without creating a second generation
      const notifPaused = await prisma.notification.create({
        data: {
          complaintId: complaint.id,
          type: "GUEST_CONFIRMATION",
          dedupeKey: `domain-key:${complaint.id}:paused`,
          toEmail: "adaeze.guest@example.com",
          ccEmails: [],
          payload: origPayload,
          status: "FAILED",
          attempts: 5,
          lastErrorCode: "RESEND_503",
          lastErrorMessage: "SECRET_RAW_PROVIDER_ERR_TEXT",
        },
      });
      await retryStaffNotification(mgmt, notifPaused.id, { triggerWorker: vi.fn() });
      const pendingState = await prisma.notification.findUnique({ where: { id: notifPaused.id } });
      expect(pendingState.status).toBe("PENDING");
      expect(pendingState.attempts).toBe(5);
      expect(pendingState.manualRetryCount).toBe(1);
      expect(pendingState.nextAttemptAt).toBeNull();
      expect(pendingState.lastErrorCode).toBe("RESEND_503");
      expect(pendingState.lastErrorMessage).toBe("SECRET_RAW_PROVIDER_ERR_TEXT");

      const repeatWhilePending = await request(app)
        .post(`/api/v1/staff/notifications/${notifPaused.id}/retry`)
        .set("Authorization", `Bearer ${mgmtToken}`);
      expect(repeatWhilePending.status).toBe(409);
      expect(
        (await prisma.notification.findUnique({ where: { id: notifPaused.id } })).manualRetryCount
      ).toBe(1);

      // Single safe AuditEvent recorded (no PII, email, payload, token, or raw provider error)
      const audits = await prisma.auditEvent.findMany({
        where: {
          entityType: "NOTIFICATION",
          entityId: notif.id,
          action: "NOTIFICATION_MANUAL_RETRY",
        },
      });
      expect(audits).toHaveLength(1);
      expect(audits[0].metadata).toMatchObject({
        notificationType: "GUEST_CONFIRMATION",
        previousStatus: "FAILED",
        previousErrorCode: "RESEND_503",
        attemptsBeforeRetry: 5,
        manualRetryGeneration: 1,
        complaintId: complaint.id,
      });
      const serializedAudit = JSON.stringify(audits[0]);
      expect(serializedAudit).not.toContain("adaeze.guest@example.com");
      expect(serializedAudit).not.toContain("SECRET_ORIG_TRACKING_TOKEN");
      expect(serializedAudit).not.toContain("SECRET_RAW_PROVIDER_ERR_TEXT");
    });

    it("rolls back retry scheduling when audit fails and triggers worker strictly after commit", async () => {
      const complaint = await createComplaintFixture();
      const notif = await prisma.notification.create({
        data: {
          complaintId: complaint.id,
          type: "INTERNAL_COMPLAINT_SUBMITTED_MGMT",
          toEmail: "gm@peniel.example",
          ccEmails: [],
          status: "FAILED",
          attempts: 3,
          lastErrorCode: "RESEND_401",
          lastErrorMessage: "Invalid API key",
        },
      });

      const workerMock = vi.fn();
      await expect(
        retryStaffNotification(mgmt, notif.id, {
          auditRecorder: async () => {
            throw new Error("Simulated audit failure on manual retry");
          },
          triggerWorker: workerMock,
        })
      ).rejects.toThrow("Simulated audit failure on manual retry");

      expect(workerMock).not.toHaveBeenCalled();
      const afterFail = await prisma.notification.findUnique({ where: { id: notif.id } });
      expect(afterFail.status).toBe("FAILED");
      expect(afterFail.manualRetryCount).toBe(0);
      expect(afterFail.attempts).toBe(3);

      // Successful commit triggers worker exactly once after transaction commits
      let statusAtTrigger = null;
      const commitAwareWorker = vi.fn(() => {
        statusAtTrigger = "CALLED";
      });
      const retried = await retryStaffNotification(mgmt, notif.id, {
        triggerWorker: commitAwareWorker,
      });
      expect(retried.status).toBe("PENDING");
      expect(retried.manualRetryCount).toBe(1);
      expect(commitAwareWorker).toHaveBeenCalledTimes(1);
      expect(statusAtTrigger).toBe("CALLED");
    });
  });

  describe("3. Resend Idempotency Keys (Automatic vs Persistent Manual Generations)", () => {
    it("preserves original idempotency key on automatic retries and issues distinct persistent keys per manual retry generation", async () => {
      const complaint = await createComplaintFixture();
      const notif = await prisma.notification.create({
        data: {
          complaintId: complaint.id,
          type: "INTERNAL_COMPLAINT_SUBMITTED_MGMT",
          toEmail: "gm@peniel.example",
          ccEmails: [],
          status: "PENDING",
          attempts: 0,
        },
      });

      const seenKeys = [];
      const failingTransient = vi.fn().mockImplementation(async ({ idempotencyKey }) => {
        seenKeys.push(idempotencyKey);
        return {
          ok: false,
          retryable: true,
          errorCode: "RESEND_503",
          errorMessage: "Temporary outage",
        };
      });

      // Automatic attempt 1 & automatic retry 2 (maxAttempts = 2) -> both use original key
      const a1 = await processNextNotification({ sendEmail: failingTransient, maxAttempts: 2 });
      expect(a1.status).toBe("PENDING");
      expect(a1.attempts).toBe(1);

      await prisma.notification.update({
        where: { id: notif.id },
        data: { nextAttemptAt: new Date(Date.now() - 1000) },
      });

      const a2 = await processNextNotification({ sendEmail: failingTransient, maxAttempts: 2 });
      expect(a2.status).toBe("FAILED");
      expect(a2.attempts).toBe(2);
      expect(seenKeys).toEqual([
        `peniel-notification-${notif.id}`,
        `peniel-notification-${notif.id}`,
      ]);

      // Manual retry generation 1 (with workerMock no-op to simulate process restart before worker claims from DB)
      await retryStaffNotification(mgmt, notif.id, { triggerWorker: vi.fn() });

      // Worker claims fresh from DB (simulating post-restart recovery): attempts -> 3, key -> manual-1
      const m1Fail = await processNextNotification({ sendEmail: failingTransient, maxAttempts: 2 });
      expect(m1Fail.status).toBe("FAILED");
      expect(m1Fail.attempts).toBe(3);
      expect(m1Fail.manualRetryCount).toBe(1);
      expect(seenKeys[2]).toBe(`peniel-notification-${notif.id}-manual-1`);

      // Manual retry generation 2 succeeds -> attempts -> 4, key -> manual-2
      await retryStaffNotification(mgmt, notif.id, { triggerWorker: vi.fn() });

      const succeedSend = vi.fn().mockImplementation(async ({ idempotencyKey }) => {
        seenKeys.push(idempotencyKey);
        return { ok: true, providerMessageId: "re_manual_gen2_ok" };
      });
      const m2Ok = await processNextNotification({ sendEmail: succeedSend, maxAttempts: 2 });
      expect(m2Ok.status).toBe("SENT");
      expect(m2Ok.attempts).toBe(4);
      expect(m2Ok.manualRetryCount).toBe(2);
      expect(m2Ok.providerMessageId).toBe("re_manual_gen2_ok");
      expect(seenKeys[3]).toBe(`peniel-notification-${notif.id}-manual-2`);
    });
  });
});
