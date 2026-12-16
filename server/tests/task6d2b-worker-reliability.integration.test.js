import request from "supertest";
import { describe, it, expect, vi, beforeEach, afterAll } from "vitest";
import app from "../src/app.js";
import prisma from "../src/db/prisma.js";
import { seedDepartments } from "../prisma/seed-departments.js";
import { seedStaffAccounts } from "../prisma/seed-staff.js";
import {
  claimNextNotification,
  processNextNotification,
} from "../src/workers/notification.worker.js";
import { deliverNotification } from "../src/services/notification.service.js";
import {
  getStaffNotificationById,
  retryStaffNotification,
} from "../src/services/staff-notification.service.js";
import { cleanTestDatabase } from "./helpers/test-db-cleanup.js";

describe("Task 6D-2B — Notification Worker Reliability Hardening", () => {
  let mgmt;

  beforeEach(async () => {
    await cleanTestDatabase(prisma);
    await seedDepartments({
      extraLegacyKeys: ["MAINTENANCE", "RESERVATIONS", "FINANCE", "FACILITIES"],
    });
    await seedStaffAccounts({ password: "TestPassword123!" });
    mgmt = await prisma.staffAccount.findUnique({ where: { email: "management@peniel.example" } });
  });

  afterAll(async () => {
    await cleanTestDatabase(prisma);
    await prisma.$disconnect();
  });

  async function createComplaintAndNotification(overrides = {}) {
    const res = await request(app).post("/api/v1/complaints").send({
      guestName: "Emeka Nwosu",
      roomNumber: "B-102",
      block: "BETHANY",
      phone: "+2348033344455",
      email: "emeka.guest@example.com",
      category: "MAINTENANCE_FACILITIES",
      subject: "Shower pressure low",
      description: "Water pressure in the shower has been very low since morning.",
    });
    expect(res.status).toBe(201);
    const complaint = await prisma.complaint.findUnique({
      where: { reference: res.body.data.reference },
    });
    await prisma.notification.deleteMany({});

    const notification = await prisma.notification.create({
      data: {
        complaintId: complaint.id,
        type: "INTERNAL_COMPLAINT_SUBMITTED_MGMT",
        toEmail: "gm@peniel.example",
        ccEmails: [],
        status: "PENDING",
        attempts: 0,
        ...overrides,
      },
    });
    return { complaint, notification };
  }

  async function ageNotificationUpdatedAt(notificationId, secondsAgo) {
    await prisma.$executeRaw`
      UPDATE "Notification"
      SET "updatedAt" = (NOW() AT TIME ZONE 'UTC') - (${secondsAgo} * INTERVAL '1 second')
      WHERE "id" = ${notificationId}
    `;
  }

  describe("1. Lease Expiry Recovery & Bounded Crash Exhaustion", () => {
    it("does not reclaim an unexpired PROCESSING lease, reclaims an expired lease preserving cumulative attempts, and uses original automatic idempotency key", async () => {
      const { notification } = await createComplaintAndNotification();

      // Worker 1 claims (attempts -> 1) and simulates crash before delivering
      const claim1 = await claimNextNotification({ leaseMs: 60_000, maxAttempts: 3 });
      expect(claim1).not.toBeNull();
      expect(claim1.attempts).toBe(1);
      expect(claim1.status).toBe("PROCESSING");
      expect(claim1.complaint?.id).toBe(notification.complaintId);

      // Unexpired lease is NOT reclaimed
      const prematureClaim = await claimNextNotification({ leaseMs: 60_000, maxAttempts: 3 });
      expect(prematureClaim).toBeNull();

      // Expire lease in PostgreSQL clock (> 60s ago)
      await ageNotificationUpdatedAt(notification.id, 120);

      // Worker 2 reclaims and delivers cleanly (cumulative attempts -> 2, original auto key)
      const sendEmail = vi.fn().mockResolvedValue({ ok: true, providerMessageId: "re_reclaimed_1" });
      const delivered = await processNextNotification({
        sendEmail,
        leaseMs: 60_000,
        maxAttempts: 3,
      });
      expect(delivered).not.toBeNull();
      expect(delivered.status).toBe("SENT");
      expect(delivered.attempts).toBe(2);
      expect(delivered.providerMessageId).toBe("re_reclaimed_1");
      expect(sendEmail).toHaveBeenCalledTimes(1);
      expect(sendEmail.mock.calls[0][0].idempotencyKey).toBe(
        `peniel-notification-${notification.id}`
      );
    });

    it("transitions exhausted stale PROCESSING leases to FAILED (WORKER_LEASE_EXPIRED) without dispatching, exposes safe retryable detail, and allows Management manual retry", async () => {
      const { notification } = await createComplaintAndNotification();

      // Simulate 2 crashes with maxAttempts = 2
      const c1 = await claimNextNotification({ leaseMs: 60_000, maxAttempts: 2 });
      expect(c1.attempts).toBe(1);
      await ageNotificationUpdatedAt(notification.id, 120);

      const c2 = await claimNextNotification({ leaseMs: 60_000, maxAttempts: 2 });
      expect(c2.attempts).toBe(2);
      await ageNotificationUpdatedAt(notification.id, 120);

      // Third poll: attempts === maxAttempts (2) -> marked FAILED (WORKER_LEASE_EXPIRED), NOT dispatched
      const sendEmail = vi.fn().mockResolvedValue({ ok: true, providerMessageId: "re_should_not_send" });
      const thirdResult = await processNextNotification({
        sendEmail,
        leaseMs: 60_000,
        maxAttempts: 2,
      });
      expect(thirdResult).toBeNull();
      expect(sendEmail).not.toHaveBeenCalled();

      const failedRow = await prisma.notification.findUnique({ where: { id: notification.id } });
      expect(failedRow.status).toBe("FAILED");
      expect(failedRow.attempts).toBe(2);
      expect(failedRow.lastErrorCode).toBe("WORKER_LEASE_EXPIRED");
      expect(failedRow.nextAttemptAt).toBeNull();

      // Safe detail projection marks WORKER_LEASE_EXPIRED as retryable with clean summary
      const detail = await getStaffNotificationById(mgmt, notification.id);
      expect(detail.canManualRetry).toBe(true);
      expect(detail.errorCode).toBe("WORKER_LEASE_EXPIRED");
      expect(detail.errorSummary).toContain("manual retry");

      // Management manual retry after automatic exhaustion receives its approved immediate attempt
      await retryStaffNotification(mgmt, notification.id, { triggerWorker: vi.fn() });

      const manualSend = vi.fn().mockResolvedValue({
        ok: true,
        providerMessageId: "re_manual_after_lease_1",
      });
      const manualDelivered = await processNextNotification({
        sendEmail: manualSend,
        leaseMs: 60_000,
        maxAttempts: 2,
      });
      expect(manualDelivered).not.toBeNull();
      expect(manualDelivered.status).toBe("SENT");
      expect(manualDelivered.attempts).toBe(3);
      expect(manualDelivered.manualRetryCount).toBe(1);
      expect(manualSend).toHaveBeenCalledTimes(1);
      expect(manualSend.mock.calls[0][0].idempotencyKey).toBe(
        `peniel-notification-${notification.id}-manual-1`
      );
    });
  });

  describe("2. Stale-Worker Fencing & Manual Generation Isolation", () => {
    it("fences stale worker success and failure after a newer worker reclaims and completes", async () => {
      const { notification } = await createComplaintAndNotification();

      // Worker 1 claims (attempts = 1) and stalls
      const staleClaim = await claimNextNotification({ leaseMs: 60_000, maxAttempts: 5 });
      expect(staleClaim.attempts).toBe(1);

      // Lease expires -> Worker 2 reclaims (attempts = 2) and succeeds (SENT)
      await ageNotificationUpdatedAt(notification.id, 120);
      const activeClaim = await claimNextNotification({ leaseMs: 60_000, maxAttempts: 5 });
      expect(activeClaim.attempts).toBe(2);

      const worker2Result = await deliverNotification(activeClaim, {
        sendEmail: vi.fn().mockResolvedValue({ ok: true, providerMessageId: "re_worker2_sent" }),
        maxAttempts: 5,
      });
      expect(worker2Result.fenced).toBeUndefined();
      expect(worker2Result.status).toBe("SENT");

      // Stale Worker 1 wakes up with a transient failure -> fenced out, SENT preserved
      const staleFailResult = await deliverNotification(staleClaim, {
        sendEmail: vi.fn().mockResolvedValue({
          ok: false,
          retryable: true,
          errorCode: "RESEND_503",
          errorMessage: "Stale timeout",
        }),
        maxAttempts: 5,
      });
      expect(staleFailResult.fenced).toBe(true);

      // Stale Worker 1 wakes up with a success -> also fenced out, Worker 2's providerMessageId preserved
      const staleSuccessResult = await deliverNotification(staleClaim, {
        sendEmail: vi.fn().mockResolvedValue({
          ok: true,
          providerMessageId: "re_stale_overwrite_attempt",
        }),
        maxAttempts: 5,
      });
      expect(staleSuccessResult.fenced).toBe(true);

      const finalRow = await prisma.notification.findUnique({ where: { id: notification.id } });
      expect(finalRow.status).toBe("SENT");
      expect(finalRow.attempts).toBe(2);
      expect(finalRow.providerMessageId).toBe("re_worker2_sent");
      expect(finalRow.lastErrorCode).toBeNull();
    });

    it("ensures only the active claim holder commits when two workers complete concurrently, and fences stale generation 0 against manual generation 1", async () => {
      const { notification } = await createComplaintAndNotification();

      // Worker 1 claims (attempts = 1, manualRetryCount = 0)
      const worker1Claim = await claimNextNotification({ leaseMs: 60_000, maxAttempts: 5 });
      await ageNotificationUpdatedAt(notification.id, 120);

      // Worker 2 reclaims (attempts = 2, manualRetryCount = 0)
      const worker2Claim = await claimNextNotification({ leaseMs: 60_000, maxAttempts: 5 });

      // Both attempt completion simultaneously: Worker 1 fails transiently, Worker 2 fails permanently (401)
      const [w1Outcome, w2Outcome] = await Promise.all([
        deliverNotification(worker1Claim, {
          sendEmail: vi.fn().mockResolvedValue({
            ok: false,
            retryable: true,
            errorCode: "RESEND_503",
            errorMessage: "Stale worker 1 transient",
          }),
          maxAttempts: 5,
        }),
        deliverNotification(worker2Claim, {
          sendEmail: vi.fn().mockResolvedValue({
            ok: false,
            retryable: false,
            errorCode: "RESEND_401",
            errorMessage: "Invalid API key",
          }),
          maxAttempts: 5,
        }),
      ]);

      expect(w1Outcome.fenced).toBe(true);
      expect(w2Outcome.fenced).toBeUndefined();
      expect(w2Outcome.status).toBe("FAILED");
      expect(w2Outcome.lastErrorCode).toBe("RESEND_401");

      // Management schedules manual retry generation 1 (manualRetryCount -> 1, status -> PENDING)
      await retryStaffNotification(mgmt, notification.id, { triggerWorker: vi.fn() });

      // Stale generation-0 worker (even if it held attempts=2) tries to mark SENT -> fenced out!
      const staleGen0Attempt = await deliverNotification(worker2Claim, {
        sendEmail: vi.fn().mockResolvedValue({
          ok: true,
          providerMessageId: "re_stale_gen0_should_not_commit",
        }),
        maxAttempts: 5,
      });
      expect(staleGen0Attempt.fenced).toBe(true);

      const afterStaleGen0 = await prisma.notification.findUnique({ where: { id: notification.id } });
      expect(afterStaleGen0.status).toBe("PENDING");
      expect(afterStaleGen0.manualRetryCount).toBe(1);
      expect(afterStaleGen0.providerMessageId).toBeNull();
    });
  });
});
