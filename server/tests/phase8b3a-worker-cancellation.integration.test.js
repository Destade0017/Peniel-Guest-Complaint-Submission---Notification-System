import { describe, it, expect, vi, beforeEach, afterEach, afterAll } from "vitest";
import prisma from "../src/db/prisma.js";
import { seedDepartments } from "../prisma/seed-departments.js";
import { sendResendEmail } from "../src/email/resend.client.js";
import { deliverNotification } from "../src/services/notification.service.js";
import {
  claimNextNotification,
  processPendingNotifications,
  resetNotificationWorkerState,
  startNotificationWorker,
  stopNotificationWorker,
  triggerWorkerCycle,
} from "../src/workers/notification.worker.js";
import { createGracefulShutdown } from "../src/utils/graceful-shutdown.js";
import { cleanTestDatabase } from "./helpers/test-db-cleanup.js";

function createDeferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function createNotificationFixture(suffix = "1", overrides = {}) {
  const complaint = await prisma.complaint.create({
    data: {
      reference: `PEN-20261216-8B3A${suffix}`,
      guestName: `Guest ${suffix}`,
      roomNumber: `B-10${suffix}`,
      block: "BETHANY",
      phone: "+2348011122233",
      email: `guest${suffix}@example.com`,
      category: "MAINTENANCE_FACILITIES",
      suggestedDepartmentKey: "FACILITY",
      departmentKey: null,
      subject: `Fixture complaint ${suffix}`,
      description: `Detailed fixture complaint description ${suffix}.`,
      status: "SUBMITTED",
      trackingTokenHash: `hash-8b3a-${suffix}-${Date.now()}`,
    },
  });

  const notification = await prisma.notification.create({
    data: {
      complaintId: complaint.id,
      type: "INTERNAL_COMPLAINT_SUBMITTED_MGMT",
      status: "PENDING",
      toEmail: "management@peniel.example",
      ccEmails: [],
      dedupeKey: `phase8b3a-${suffix}-${Date.now()}-${Math.random()}`,
      payload: {
        reference: complaint.reference,
      },
      ...overrides,
    },
  });

  return { complaint, notification };
}

describe("Phase 8B-3A — Notification Worker Cancellation & Shutdown Timeout Remediation", () => {
  beforeEach(async () => {
    resetNotificationWorkerState();
    await cleanTestDatabase(prisma);
    await seedDepartments({
      extraLegacyKeys: ["MAINTENANCE", "RESERVATIONS", "FINANCE", "FACILITIES"],
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    resetNotificationWorkerState();
  });

  afterAll(async () => {
    resetNotificationWorkerState();
    await cleanTestDatabase(prisma);
    await prisma.$disconnect();
  });

  it("1 & 2. stops claiming new work on shutdown and prevents a newly completed claim from starting email delivery", async () => {
    const { notification } = await createNotificationFixture("C1");
    await createNotificationFixture("C2");

    const claimEntered = createDeferred();
    const releaseClaim = createDeferred();
    const sendEmail = vi.fn(async () => ({ ok: true, providerMessageId: "msg-should-not-send" }));

    const cyclePromise = triggerWorkerCycle({
      claimNext: async (opts) => {
        const claimed = await claimNextNotification(opts);
        claimEntered.resolve(claimed);
        await releaseClaim.promise;
        return claimed;
      },
      sendEmail,
    });

    const claimed = await claimEntered.promise;
    expect(claimed.id).toBe(notification.id);

    // Initiate shutdown while claim is finishing
    const shutdownPromise = stopNotificationWorker({ timeoutMs: 5000 });
    // New triggerWorkerCycle calls must be blocked once shutdown starts
    const blockedTrigger = triggerWorkerCycle({ sendEmail });
    expect(blockedTrigger).toBe(cyclePromise);

    // Release the claim — delivery must NOT start
    releaseClaim.resolve();
    const outcome = await shutdownPromise;
    await cyclePromise;

    expect(outcome).toEqual({ drained: true, timedOut: false });
    expect(sendEmail).not.toHaveBeenCalled();

    // Claimed row remains PROCESSING (for lease recovery); second row remains untouched PENDING
    const rows = await prisma.notification.findMany({ orderBy: { createdAt: "asc" } });
    expect(rows[0].status).toBe("PROCESSING");
    expect(rows[0].attempts).toBe(1);
    expect(rows[1].status).toBe("PENDING");
    expect(rows[1].attempts).toBe(0);
  });

  it("3. allows an already-running email delivery to finish inside the grace period without claiming more items", async () => {
    const { notification: n1 } = await createNotificationFixture("G1");
    const { notification: n2 } = await createNotificationFixture("G2");

    const emailStarted = createDeferred();
    const releaseEmail = createDeferred();
    const sendEmail = vi.fn(async ({ signal }) => {
      expect(signal.aborted).toBe(false);
      emailStarted.resolve();
      await releaseEmail.promise;
      expect(signal.aborted).toBe(false);
      return { ok: true, providerMessageId: "msg-grace-ok" };
    });

    const cyclePromise = triggerWorkerCycle({ sendEmail });
    await emailStarted.promise;

    const shutdownPromise = stopNotificationWorker({ timeoutMs: 5000 });
    releaseEmail.resolve();

    const outcome = await shutdownPromise;
    await cyclePromise;

    expect(outcome).toEqual({ drained: true, timedOut: false });
    expect(sendEmail).toHaveBeenCalledTimes(1);

    const row1 = await prisma.notification.findUnique({ where: { id: n1.id } });
    const row2 = await prisma.notification.findUnique({ where: { id: n2.id } });
    expect(row1.status).toBe("SENT");
    expect(row1.providerMessageId).toBe("msg-grace-ok");
    expect(row2.status).toBe("PENDING");
    expect(row2.attempts).toBe(0);
  });

  it("4 & 5. aborts an active Resend email request on timeout, skips Prisma writes, and leaves notification PROCESSING for lease recovery", async () => {
    const { notification } = await createNotificationFixture("T1");

    const resendCalled = createDeferred();
    let capturedSignal = null;

    const fakeClient = {
      emails: {
        send: vi.fn((_payload, options) => {
          capturedSignal = options.signal;
          resendCalled.resolve();
          return new Promise((_resolve, reject) => {
            options.signal.addEventListener("abort", () => {
              const err = new Error("Aborted");
              err.name = "AbortError";
              reject(err);
            });
          });
        }),
      },
    };

    const updateManySpy = vi.spyOn(prisma.notification, "updateMany");
    const findUniqueSpy = vi.spyOn(prisma.notification, "findUnique");

    const cyclePromise = triggerWorkerCycle({
      sendEmail: (params) =>
        sendResendEmail({
          ...params,
          timeoutMs: 10_000,
          clientOverride: fakeClient,
        }),
    });

    await resendCalled.promise;
    expect(capturedSignal.aborted).toBe(false);

    const updateManyCountBeforeTimeout = updateManySpy.mock.calls.length;
    const findUniqueCountBeforeTimeout = findUniqueSpy.mock.calls.length;

    const outcome = await stopNotificationWorker({ timeoutMs: 25 });
    expect(outcome).toEqual({ drained: false, timedOut: true });
    expect(capturedSignal.aborted).toBe(true);

    // Wait for aborted cycle to finish unwinding
    await cyclePromise;

    // Zero new Prisma delivery writes after abort
    expect(updateManySpy.mock.calls.length).toBe(updateManyCountBeforeTimeout);
    expect(findUniqueSpy.mock.calls.length).toBe(findUniqueCountBeforeTimeout);

    // Notification must NOT be falsely marked SENT or FAILED
    const after = await prisma.notification.findUnique({ where: { id: notification.id } });
    expect(after.status).toBe("PROCESSING");
    expect(after.attempts).toBe(1);
    expect(after.sentAt).toBeNull();
  });

  it("6. prevents an already-running Prisma updateMany that settles after timeout from issuing follow-up findUnique or claiming more work", async () => {
    const { notification: n1 } = await createNotificationFixture("P1");
    await createNotificationFixture("P2");

    const updateEntered = createDeferred();
    const releaseUpdate = createDeferred();
    const originalUpdateMany = prisma.notification.updateMany.bind(prisma.notification);

    vi.spyOn(prisma.notification, "updateMany").mockImplementation(async (args) => {
      updateEntered.resolve();
      await releaseUpdate.promise;
      return originalUpdateMany(args);
    });
    const findUniqueSpy = vi.spyOn(prisma.notification, "findUnique");

    const cyclePromise = triggerWorkerCycle({
      sendEmail: async () => ({ ok: true, providerMessageId: "msg-inflight-db" }),
    });

    await updateEntered.promise;

    // Timeout while prisma.notification.updateMany is already in flight
    const outcome = await stopNotificationWorker({ timeoutMs: 25 });
    expect(outcome).toEqual({ drained: false, timedOut: true });

    // Now the in-flight updateMany finishes after timeout
    releaseUpdate.resolve();
    await cyclePromise;

    // Follow-up findUnique was NOT called after abort, and second notification was NOT claimed
    expect(findUniqueSpy).not.toHaveBeenCalled();

    const rows = await prisma.notification.findMany({ orderBy: { createdAt: "asc" } });
    expect(rows[0].id).toBe(n1.id);
    expect(rows[0].status).toBe("SENT");
    expect(rows[1].status).toBe("PENDING");
    expect(rows[1].attempts).toBe(0);
  });

  it("7 & 12. preserves lease recovery after shutdown abort and fences late stale-worker completion", async () => {
    const { notification } = await createNotificationFixture("L1");

    // Step 1: Claim as attempt 1 (simulating a worker interrupted during shutdown)
    const staleClaim = await claimNextNotification();
    expect(staleClaim.id).toBe(notification.id);
    expect(staleClaim.attempts).toBe(1);

    // Step 2: Age updatedAt past lease and reclaim with a fresh worker generation (attempt 2)
    await prisma.notification.update({
      where: { id: notification.id },
      data: { updatedAt: new Date(Date.now() - 120_000) },
    });

    const freshClaim = await claimNextNotification({ leaseMs: 60_000 });
    expect(freshClaim.id).toBe(notification.id);
    expect(freshClaim.attempts).toBe(2);

    const freshResult = await deliverNotification(freshClaim, {
      sendEmail: async () => ({ ok: true, providerMessageId: "msg-fresh-gen2" }),
    });
    expect(freshResult.status).toBe("SENT");

    // Step 3: Late completion from attempt 1 must be fenced and cannot overwrite attempt 2's result
    const staleResult = await deliverNotification(staleClaim, {
      sendEmail: async () => ({
        ok: false,
        retryable: false,
        errorCode: "LATE_FAILURE",
        errorMessage: "Should be fenced",
      }),
    });
    expect(staleResult.fenced).toBe(true);

    const finalRow = await prisma.notification.findUnique({ where: { id: notification.id } });
    expect(finalRow.status).toBe("SENT");
    expect(finalRow.attempts).toBe(2);
    expect(finalRow.providerMessageId).toBe("msg-fresh-gen2");
  });

  it("8 & 9. handles late worker rejection after timeout with zero unhandled rejections and keeps shutdown idempotent", async () => {
    const unhandled = [];
    const onUnhandled = (reason) => unhandled.push(reason);
    process.on("unhandledRejection", onUnhandled);

    try {
      const stuck = createDeferred();
      const cyclePromise = triggerWorkerCycle({
        runCycle: () => stuck.promise,
      });

      const disconnectDb = vi.fn(async () => {});
      const exit = vi.fn();
      const shutdown = createGracefulShutdown({
        httpServer: { close: (cb) => cb() },
        stopWorker: () => stopNotificationWorker({ timeoutMs: 25 }),
        disconnectDb,
        exit,
      });

      // Call graceful shutdown twice (repeated signals)
      const s1 = shutdown("SIGTERM");
      const s2 = shutdown("SIGINT");
      await Promise.all([s1, s2]);

      // Repeated stopNotificationWorker calls after timeout return the exact cached timedOut result
      const repeatStop = await stopNotificationWorker({ timeoutMs: 25 });
      expect(repeatStop).toEqual({ drained: false, timedOut: true });
      expect(disconnectDb).toHaveBeenCalledTimes(1);
      expect(exit).toHaveBeenCalledTimes(1);
      expect(exit).toHaveBeenCalledWith(0);

      // Now reject the timed-out cycle AFTER shutdown and disconnectDb already completed
      stuck.reject(new Error("Late rejection after disconnect"));
      await cyclePromise;
      await Promise.resolve();

      expect(unhandled).toHaveLength(0);
    } finally {
      process.off("unhandledRejection", onUnhandled);
    }
  });

  it("10 & 11. isolates in-process restart so an old timed-out cycle cannot resume claiming or clear a new cycle's state", async () => {
    const { notification: n1 } = await createNotificationFixture("R1");

    const oldCycleEntered = createDeferred();
    const releaseOldCycle = createDeferred();
    const oldCycleClaim = vi.fn(async () => {
      oldCycleEntered.resolve();
      await releaseOldCycle.promise;
      return null;
    });

    // Start Cycle 1 and time out its shutdown
    const oldCyclePromise = triggerWorkerCycle({
      claimNext: oldCycleClaim,
    });
    await oldCycleEntered.promise;

    const timeoutOutcome = await stopNotificationWorker({ timeoutMs: 25 });
    expect(timeoutOutcome).toEqual({ drained: false, timedOut: true });

    // Perform an in-process clean restart while Cycle 1 has not yet settled
    const newCycleStarted = createDeferred();
    const releaseNewCycle = createDeferred();
    const deliveredIds = [];

    startNotificationWorker({
      pollIntervalMs: 60_000,
      sendEmail: async ({ subject }) => {
        newCycleStarted.resolve();
        await releaseNewCycle.promise;
        deliveredIds.push(subject);
        return { ok: true, providerMessageId: "msg-restarted-ok" };
      },
    });

    await newCycleStarted.promise;

    // Now release the old timed-out Cycle 1 while Cycle 2 is active
    releaseOldCycle.resolve();
    await oldCyclePromise;

    // Cycle 1 must NOT have claimed a second time, and its cleanup must NOT have cleared Cycle 2
    expect(oldCycleClaim).toHaveBeenCalledTimes(1);

    // Calling stopNotificationWorker now must still see Cycle 2 as active and drain it cleanly
    const stopRestartedPromise = stopNotificationWorker({ timeoutMs: 5000 });
    releaseNewCycle.resolve();
    const restartedOutcome = await stopRestartedPromise;

    expect(restartedOutcome).toEqual({ drained: true, timedOut: false });
    expect(deliveredIds).toHaveLength(1);

    const row = await prisma.notification.findUnique({ where: { id: n1.id } });
    expect(row.status).toBe("SENT");
    expect(row.providerMessageId).toBe("msg-restarted-ok");
  });

  it("13. preserves existing RESEND_TIMEOUT classification when provider times out on a non-aborted cycle signal", async () => {
    const controller = new AbortController();
    const fakeClient = {
      emails: {
        send: vi.fn((_payload, options) => {
          return new Promise((_resolve, reject) => {
            options.signal.addEventListener("abort", () => {
              const err = new Error("The operation was aborted due to timeout");
              err.name = "TimeoutError";
              reject(err);
            });
          });
        }),
      },
    };

    const result = await sendResendEmail({
      to: "management@peniel.example",
      cc: [],
      subject: "Timeout check",
      html: "<p>Hello</p>",
      text: "Hello",
      idempotencyKey: "peniel-notification-timeout-check",
      timeoutMs: 25,
      signal: controller.signal,
      clientOverride: fakeClient,
    });

    expect(controller.signal.aborted).toBe(false);
    expect(result).toEqual({
      ok: false,
      retryable: true,
      errorCode: "RESEND_TIMEOUT",
      errorMessage: "Email provider request timed out.",
    });
  });
});
