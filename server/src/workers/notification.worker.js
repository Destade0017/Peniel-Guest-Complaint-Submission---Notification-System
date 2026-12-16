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
  signal,
  shouldStop,
} = {}) {
  for (let i = 0; i < MAX_EXHAUSTED_LEASE_CLEANUPS_PER_CLAIM; i += 1) {
    if (signal?.aborted || (typeof shouldStop === "function" && shouldStop())) {
      return null;
    }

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
 * Claim and deliver a single notification. Returns the updated notification or null if queue is empty
 * or if shutdown/cancellation occurred before delivery could start.
 */
export async function processNextNotification(options = {}) {
  const { signal, shouldStop } = options;
  const claim =
    typeof options.claimNext === "function" ? options.claimNext : claimNextNotification;

  if (signal?.aborted || (typeof shouldStop === "function" && shouldStop())) {
    return null;
  }

  const claimed = await claim({
    leaseMs: options.leaseMs,
    maxAttempts: options.maxAttempts,
    signal,
    shouldStop,
  });
  if (!claimed) {
    return null;
  }

  if (signal?.aborted || (typeof shouldStop === "function" && shouldStop())) {
    logger.warn("notification_delivery_skipped_shutdown", {
      notificationId: claimed.id,
      attempts: claimed.attempts,
    });
    return null;
  }

  const deliver =
    typeof options.deliver === "function" ? options.deliver : deliverNotification;

  return deliver(claimed, options);
}

/**
 * Drain up to `maxBatch` due notifications sequentially.
 * Stops claiming new work immediately if graceful shutdown or cycle cancellation has been initiated.
 */
export async function processPendingNotifications({
  maxBatch = 20,
  signal,
  shouldStop = () => isShuttingDown,
  ...options
} = {}) {
  const effectiveShouldStop = () => Boolean(signal?.aborted || shouldStop());
  const processed = [];
  for (let i = 0; i < maxBatch; i += 1) {
    if (effectiveShouldStop()) break;
    const result = await processNextNotification({
      ...options,
      signal,
      shouldStop: effectiveShouldStop,
    });
    if (!result || result.aborted) break;
    processed.push(result);
  }
  return processed;
}

const DEFAULT_SHUTDOWN_TIMEOUT_MS = 20_000;

let timer = null;
let activeCycle = null;
let isShuttingDown = false;
let activeShutdownPromise = null;

export function triggerWorkerCycle(options = {}) {
  if (isShuttingDown || activeCycle) {
    return activeCycle?.promise ?? null;
  }

  // Immutable per-cycle cancellation context: once stopped or aborted, this cycle can
  // never resume claiming work even if module-level shutdown state is later reset.
  const cycleState = {
    stopRequested: false,
    abortController: new AbortController(),
  };

  const callerShouldStop =
    typeof options.shouldStop === "function" ? options.shouldStop : null;
  const cycleShouldStop = () =>
    Boolean(
      cycleState.stopRequested ||
        cycleState.abortController.signal.aborted ||
        isShuttingDown ||
        (callerShouldStop && callerShouldStop())
    );

  const cycleOptions = {
    ...options,
    signal: cycleState.abortController.signal,
    shouldStop: cycleShouldStop,
  };

  const run =
    typeof options.runCycle === "function"
      ? () => options.runCycle(cycleOptions)
      : () => processPendingNotifications(cycleOptions);

  let runPromise;
  try {
    runPromise = Promise.resolve(run());
  } catch (syncError) {
    runPromise = Promise.reject(syncError);
  }

  const cycleEntry = {
    state: cycleState,
    promise: null,
  };

  const cycle = runPromise
    .catch((error) => {
      logger.error("worker_cycle_failed", {
        errorCode: error?.code || error?.name || "WORKER_ERROR",
      });
    })
    .finally(() => {
      if (activeCycle === cycleEntry) {
        activeCycle = null;
      }
    });

  cycleEntry.promise = cycle;
  activeCycle = cycleEntry;
  return cycle;
}

export function startNotificationWorker({
  pollIntervalMs = env.WORKER_POLL_INTERVAL_MS,
  ...options
} = {}) {
  if (timer) return;

  // Detach any already-stopped/aborted prior cycle so a clean in-process restart
  // starts with an independent cycle context and cannot be cleared by the old cycle.
  if (
    activeCycle &&
    (activeCycle.state.stopRequested || activeCycle.state.abortController.signal.aborted)
  ) {
    activeCycle = null;
  }

  isShuttingDown = false;
  activeShutdownPromise = null;

  logger.info("notification_worker_started", { pollIntervalMs });
  triggerWorkerCycle(options);

  timer = setInterval(() => {
    triggerWorkerCycle(options);
  }, pollIntervalMs);

  if (typeof timer.unref === "function") {
    timer.unref();
  }
}

/**
 * Gracefully stop the notification worker:
 * 1. Marks shutdown and stops the active cycle from claiming new work or starting new deliveries.
 * 2. Stops the polling interval timer.
 * 3. Awaits any already-running cycle up to `timeoutMs` (default 20s, exceeding
 *    RESEND_TIMEOUT_MS=15s so in-flight HTTP calls settle without hanging forever).
 * 4. If `timeoutMs` expires, aborts the active cycle's AbortController so in-flight outbound
 *    requests cancel cooperatively and no subsequent Prisma writes are initiated.
 * Safe and idempotent on repeated calls.
 */
export async function stopNotificationWorker({ timeoutMs = DEFAULT_SHUTDOWN_TIMEOUT_MS } = {}) {
  if (activeShutdownPromise) {
    return activeShutdownPromise;
  }

  isShuttingDown = true;

  if (timer) {
    clearInterval(timer);
    timer = null;
  }

  const inFlightEntry = activeCycle;
  if (inFlightEntry) {
    inFlightEntry.state.stopRequested = true;
  }

  const shutdownWork = (async () => {
    if (!inFlightEntry) {
      logger.info("notification_worker_stopped", { drained: true });
      return { drained: true, timedOut: false };
    }

    let timeoutHandle = null;
    try {
      const outcome = await Promise.race([
        inFlightEntry.promise.then(() => ({ drained: true, timedOut: false })),
        new Promise((resolve) => {
          timeoutHandle = setTimeout(() => {
            inFlightEntry.state.abortController.abort(
              new Error("Notification worker shutdown timed out.")
            );
            resolve({ drained: false, timedOut: true });
          }, timeoutMs);
          if (typeof timeoutHandle.unref === "function") {
            timeoutHandle.unref();
          }
        }),
      ]);

      if (outcome.timedOut) {
        logger.warn("notification_worker_shutdown_timeout", { timeoutMs });
      } else {
        logger.info("notification_worker_stopped", { drained: true });
      }
      return outcome;
    } finally {
      if (timeoutHandle) {
        clearTimeout(timeoutHandle);
      }
    }
  })();

  activeShutdownPromise = shutdownWork;
  return shutdownWork;
}

/**
 * Reset worker shutdown latch for deterministic test isolation.
 * Marks and detaches any prior active cycle so it cannot interfere with new cycles.
 */
export function resetNotificationWorkerState() {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
  if (activeCycle) {
    activeCycle.state.stopRequested = true;
    activeCycle = null;
  }
  isShuttingDown = false;
  activeShutdownPromise = null;
}
