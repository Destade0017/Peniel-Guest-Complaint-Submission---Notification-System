import prisma from "../db/prisma.js";
import { env } from "../config/env.js";
import { deliverNotification } from "../services/notification.service.js";
import { logger } from "../utils/logger.js";

/**
 * Atomically claim the next eligible PENDING notification (or reclaim a stale PROCESSING lease)
 * using PostgreSQL row-level locking (`FOR UPDATE SKIP LOCKED`) to prevent duplicate sends.
 */
export async function claimNextNotification({ leaseMs = env.NOTIFICATION_LEASE_MS } = {}) {
  const leaseCutoff = new Date(Date.now() - leaseMs);

  const claimedId = await prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw`
      SELECT "id"
      FROM "Notification"
      WHERE (
        "status" = 'PENDING'::"NotificationStatus"
        AND ("nextAttemptAt" IS NULL OR "nextAttemptAt" <= NOW())
      ) OR (
        "status" = 'PROCESSING'::"NotificationStatus"
        AND "updatedAt" < ${leaseCutoff}
      )
      ORDER BY "createdAt" ASC
      FOR UPDATE SKIP LOCKED
      LIMIT 1
    `;

    if (!rows || rows.length === 0) {
      return null;
    }

    const id = rows[0].id;
    await tx.notification.update({
      where: { id },
      data: {
        status: "PROCESSING",
        attempts: { increment: 1 },
      },
    });

    return id;
  });

  if (!claimedId) {
    return null;
  }

  return prisma.notification.findUnique({
    where: { id: claimedId },
    include: { complaint: true, feedback: true },
  });
}

/**
 * Claim and deliver a single notification. Returns the updated notification or null if queue is empty.
 */
export async function processNextNotification(options = {}) {
  const claimed = await claimNextNotification({ leaseMs: options.leaseMs });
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
