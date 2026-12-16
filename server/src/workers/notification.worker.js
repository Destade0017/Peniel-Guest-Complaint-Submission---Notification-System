import prisma from "../db/prisma.js";
import { env } from "../config/env.js";
import {
  deliverNotification,
  scrubTrackingUrlFromPayload,
} from "../services/notification.service.js";
import { logger } from "../utils/logger.js";

const MAX_EXHAUSTED_LEASE_CLEANUPS_PER_CLAIM = 20;

/**
 * Atomically claim the next eligible PENDING notification (or reclaim a stale PROCESSING lease)
 * using PostgreSQL row-level locking (`FOR UPDATE SKIP LOCKED`) and database clock comparisons.
 * Exhausted stale PROCESSING leases are transitioned to FAILED (WORKER_LEASE_EXPIRED) without
 * dispatching so repeated worker crashes cannot create an infinite processing loop.
 */
export async function claimNextNotification({
  leaseMs = env.NOTIFICATION_LEASE_MS,
  maxAttempts = env.NOTIFICATION_MAX_ATTEMPTS,
} = {}) {
  for (let i = 0; i < MAX_EXHAUSTED_LEASE_CLEANUPS_PER_CLAIM; i += 1) {
    const outcome = await prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw`
        SELECT "id", "type", "status", "attempts", "manualRetryCount", "payload"
        FROM "Notification"
        WHERE (
          "status" = 'PENDING'::"NotificationStatus"
          AND ("nextAttemptAt" IS NULL OR "nextAttemptAt" <= (NOW() AT TIME ZONE 'UTC'))
        ) OR (
          "status" = 'PROCESSING'::"NotificationStatus"
          AND "updatedAt" < (NOW() AT TIME ZONE 'UTC') - (${leaseMs} * INTERVAL '1 millisecond')
        )
        ORDER BY "createdAt" ASC
        FOR UPDATE SKIP LOCKED
        LIMIT 1
      `;

      if (!rows || rows.length === 0) {
        return { kind: "EMPTY" };
      }

      const row = rows[0];

      // Bounded stale-lease recovery: if a PROCESSING lease expired and its attempt budget
      // is already exhausted, mark FAILED (WORKER_LEASE_EXPIRED) instead of looping forever.
      if (row.status === "PROCESSING" && Number(row.attempts) >= maxAttempts) {
        const scrubbedPayload =
          row.type === "GUEST_CONFIRMATION"
            ? scrubTrackingUrlFromPayload(row.payload)
            : undefined;
        await tx.notification.update({
          where: { id: row.id },
          data: {
            status: "FAILED",
            nextAttemptAt: null,
            lastErrorCode: "WORKER_LEASE_EXPIRED",
            lastErrorMessage: "Notification processing lease expired after exhausting permitted attempts.",
            ...(scrubbedPayload !== undefined ? { payload: scrubbedPayload } : {}),
          },
        });
        return {
          kind: "EXHAUSTED_LEASE",
          notificationId: row.id,
          attempts: Number(row.attempts),
          manualRetryCount: Number(row.manualRetryCount || 0),
        };
      }

      const claimed = await tx.notification.update({
        where: { id: row.id },
        data: {
          status: "PROCESSING",
          attempts: { increment: 1 },
        },
        include: {
          complaint: true,
          feedback: true,
        },
      });

      return { kind: "CLAIMED", notification: claimed };
    });

    if (outcome.kind === "EMPTY") {
      return null;
    }

    if (outcome.kind === "EXHAUSTED_LEASE") {
      logger.error("notification_lease_expired_failed", {
        notificationId: outcome.notificationId,
        attempts: outcome.attempts,
        manualRetryCount: outcome.manualRetryCount,
        errorCode: "WORKER_LEASE_EXPIRED",
      });
      continue;
    }

    return outcome.notification;
  }

  return null;
}

/**
 * Claim and deliver a single notification. Returns the updated notification or null if queue is empty.
 */
export async function processNextNotification(options = {}) {
  const claimed = await claimNextNotification({
    leaseMs: options.leaseMs,
    maxAttempts: options.maxAttempts,
  });
  if (!claimed) {
    return null;
  }

  return deliverNotification(claimed, options);
}

/**
 * Drain up to `maxBatch` due notifications sequentially.
 */
export async function processPendingNotifications({ maxBatch = 20, ...options } = {}) {
  const processed = [];
  for (let i = 0; i < maxBatch; i += 1) {
    const result = await processNextNotification(options);
    if (!result) break;
    processed.push(result);
  }
  return processed;
}

let timer = null;
let isRunningCycle = false;

export function triggerWorkerCycle(options = {}) {
  if (isRunningCycle) return;
  isRunningCycle = true;
  processPendingNotifications(options)
    .catch((error) => {
      logger.error("worker_cycle_failed", {
        errorCode: error?.code || error?.name || "WORKER_ERROR",
      });
    })
    .finally(() => {
      isRunningCycle = false;
    });
}

export function startNotificationWorker({
  pollIntervalMs = env.WORKER_POLL_INTERVAL_MS,
  ...options
} = {}) {
  if (timer) return;

  logger.info("notification_worker_started", { pollIntervalMs });
  triggerWorkerCycle(options);

  timer = setInterval(() => {
    triggerWorkerCycle(options);
  }, pollIntervalMs);

  if (typeof timer.unref === "function") {
    timer.unref();
  }
}

export function stopNotificationWorker() {
  if (timer) {
    clearInterval(timer);
    timer = null;
    logger.info("notification_worker_stopped");
  }
}
