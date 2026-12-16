import prisma from "../db/prisma.js";
import { env } from "../config/env.js";
import { buildNotificationEmail } from "../email/complaint-email.template.js";
import { sendResendEmail } from "../email/resend.client.js";
import { logger } from "../utils/logger.js";

/**
 * Compute bounded exponential backoff in milliseconds (e.g. 15s, 30s, 60s, 120s, capped at 10m).
 */
export function computeRetryDelayMs(attempts) {
  const baseMs = 15_000;
  const maxMs = 10 * 60_000;
  return Math.min(baseMs * 2 ** Math.max(0, attempts - 1), maxMs);
}

/**
 * Normalize and deduplicate recipient snapshots, ensuring `to` is never duplicated in `cc`.
 */
export function normalizeRecipientSnapshot(toEmail, ccEmails = []) {
  const to = String(toEmail || "").trim().toLowerCase();
  const cc = [
    ...new Set(
      (Array.isArray(ccEmails) ? ccEmails : [])
        .map((email) => String(email || "").trim().toLowerCase())
        .filter(Boolean)
    ),
  ].filter((email) => email !== to);

  return { to, cc };
}

/**
 * Build the Resend idempotency key for a notification delivery attempt.
 * Automatic retries (manualRetryCount === 0) preserve the original key;
 * each manual retry generation receives a distinct persistent key.
 */
export function buildNotificationIdempotencyKey(notification) {
  const manualRetryCount = Number(notification?.manualRetryCount || 0);
  if (manualRetryCount > 0) {
    return `peniel-notification-${notification.id}-manual-${manualRetryCount}`;
  }
  return `peniel-notification-${notification.id}`;
}

export const ANONYMISED_EMAIL_PLACEHOLDER = "[ANONYMISED]";

export const GUEST_NOTIFICATION_TYPES = Object.freeze([
  "GUEST_CONFIRMATION",
  "GUEST_STATUS_UPDATE",
  "GUEST_PROGRESS_UPDATE",
  "GUEST_RESOLVED",
  "GUEST_CLOSED",
  "GUEST_CUSTOM_MESSAGE",
  "GUEST_TRACKING_RECOVERY",
]);

const GUEST_NOTIFICATION_TYPE_SET = new Set(GUEST_NOTIFICATION_TYPES);

export function isGuestNotificationType(type) {
  return GUEST_NOTIFICATION_TYPE_SET.has(type);
}

const GUEST_PII_PAYLOAD_KEYS = new Set([
  "trackingUrl",
  "guestName",
  "email",
  "phone",
  "roomNumber",
  "block",
  "toEmail",
]);

/**
 * Remove guest-identifying fields and trackingUrl from a Notification.payload JSON object
 * while preserving unrelated operational fields. Returns `undefined` when no change is needed.
 */
export function scrubGuestPiiFromNotificationPayload(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return undefined;
  }
  let changed = false;
  const cleaned = {};
  for (const [key, value] of Object.entries(payload)) {
    if (GUEST_PII_PAYLOAD_KEYS.has(key)) {
      changed = true;
      continue;
    }
    cleaned[key] = value;
  }
  return changed ? cleaned : undefined;
}

/**
 * Remove plaintext `trackingUrl` from a Notification.payload JSON object while
 * preserving all unrelated payload properties. Returns `undefined` when no scrub is needed.
 */
export function scrubTrackingUrlFromPayload(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return undefined;
  }
  if (!Object.prototype.hasOwnProperty.call(payload, "trackingUrl")) {
    return undefined;
  }
  const rest = { ...payload };
  delete rest.trackingUrl;
  return rest;
}

/**
 * Fence delivery state updates to the exact claimed PROCESSING snapshot
 * (id, status: PROCESSING, attempts, manualRetryCount) so a stale/slow worker
 * can never overwrite a newer reclaim, completion, or manual retry generation.
 * Skips Prisma calls if the cycle has been aborted on shutdown timeout.
 */
async function applyFencedDeliveryUpdate(notification, data, { reference, targetStatus, signal }) {
  const claimedManualRetryCount = Number(notification.manualRetryCount ?? 0);
  if (signal?.aborted) {
    return {
      aborted: true,
      id: notification.id,
      status: null,
      attempts: notification.attempts,
      manualRetryCount: claimedManualRetryCount,
    };
  }

  const result = await prisma.notification.updateMany({
    where: {
      id: notification.id,
      status: "PROCESSING",
      attempts: notification.attempts,
      manualRetryCount: claimedManualRetryCount,
    },
    data,
  });

  if (result.count !== 1) {
    logger.warn("notification_stale_worker_fenced", {
      notificationId: notification.id,
      reference,
      claimedAttempts: notification.attempts,
      claimedManualRetryCount,
      attemptedStatus: targetStatus,
    });
    return {
      fenced: true,
      id: notification.id,
      status: null,
      attempts: notification.attempts,
      manualRetryCount: claimedManualRetryCount,
    };
  }

  if (signal?.aborted) {
    return {
      aborted: true,
      id: notification.id,
      status: null,
      attempts: notification.attempts,
      manualRetryCount: claimedManualRetryCount,
    };
  }

  return prisma.notification.findUnique({ where: { id: notification.id } });
}

/**
 * Deliver a claimed notification using its stored recipient snapshots.
 */
export async function deliverNotification(
  notification,
  {
    sendEmail = sendResendEmail,
    maxAttempts = env.NOTIFICATION_MAX_ATTEMPTS,
    now = () => new Date(),
    signal,
    shouldStop,
  } = {}
) {
  const reference =
    notification.complaint?.reference ||
    notification.feedback?.reference ||
    notification.id;
  const claimedManualRetryCount = Number(notification.manualRetryCount ?? 0);
  const { to, cc } = normalizeRecipientSnapshot(notification.toEmail, notification.ccEmails);
  const terminalPayloadPatch =
    notification.type === "GUEST_CONFIRMATION"
      ? (() => {
          const scrubbed = scrubTrackingUrlFromPayload(notification.payload);
          return scrubbed !== undefined ? { payload: scrubbed } : {};
        })()
      : {};

  if (notification.complaint?.anonymisedAt && isGuestNotificationType(notification.type)) {
    const scrubbedPayload = scrubGuestPiiFromNotificationPayload(notification.payload);
    const updated = await applyFencedDeliveryUpdate(
      notification,
      {
        status: "FAILED",
        nextAttemptAt: null,
        toEmail: ANONYMISED_EMAIL_PLACEHOLDER,
        lastErrorCode: "COMPLAINT_ANONYMISED",
        lastErrorMessage: "Notification cancelled because the complaint has been anonymised.",
        ...(scrubbedPayload !== undefined ? { payload: scrubbedPayload } : {}),
      },
      { reference, targetStatus: "FAILED", signal }
    );
    if (!updated?.fenced && !updated?.aborted) {
      logger.warn("notification_cancelled_complaint_anonymised", {
        notificationId: notification.id,
        reference,
        errorCode: "COMPLAINT_ANONYMISED",
      });
    }
    return updated;
  }

  if (!to || to === ANONYMISED_EMAIL_PLACEHOLDER.toLowerCase()) {
    const updated = await applyFencedDeliveryUpdate(
      notification,
      {
        status: "FAILED",
        nextAttemptAt: null,
        lastErrorCode: "INVALID_RECIPIENT_SNAPSHOT",
        lastErrorMessage: "Primary recipient email is missing.",
        ...terminalPayloadPatch,
      },
      { reference, targetStatus: "FAILED", signal }
    );
    if (!updated?.fenced && !updated?.aborted) {
      logger.error("notification_failed", {
        notificationId: notification.id,
        reference,
        errorCode: "INVALID_RECIPIENT_SNAPSHOT",
      });
    }
    return updated;
  }

  let builtEmail;
  try {
    builtEmail = buildNotificationEmail(notification);
  } catch (err) {
    const updated = await applyFencedDeliveryUpdate(
      notification,
      {
        status: "FAILED",
        nextAttemptAt: null,
        lastErrorCode: "INVALID_NOTIFICATION_CONTEXT",
        lastErrorMessage: String(err?.message || "Notification context is missing.").slice(0, 240),
        ...terminalPayloadPatch,
      },
      { reference, targetStatus: "FAILED", signal }
    );
    if (!updated?.fenced && !updated?.aborted) {
      logger.error("notification_failed", {
        notificationId: notification.id,
        reference,
        errorCode: "INVALID_NOTIFICATION_CONTEXT",
      });
    }
    return updated;
  }

  if (signal?.aborted || (typeof shouldStop === "function" && shouldStop())) {
    logger.warn("notification_delivery_skipped_shutdown", {
      notificationId: notification.id,
      reference,
      attempts: notification.attempts,
    });
    return {
      aborted: true,
      id: notification.id,
      status: null,
      attempts: notification.attempts,
      manualRetryCount: claimedManualRetryCount,
    };
  }

  const { subject, html, text } = builtEmail;
  const idempotencyKey = buildNotificationIdempotencyKey(notification);

  let result;
  try {
    result = await sendEmail({
      to,
      cc,
      subject,
      html,
      text,
      idempotencyKey,
      signal,
    });
  } catch (err) {
    if (signal?.aborted) {
      logger.warn("notification_delivery_aborted_on_shutdown", {
        notificationId: notification.id,
        reference,
        attempts: notification.attempts,
      });
      return {
        aborted: true,
        id: notification.id,
        status: null,
        attempts: notification.attempts,
        manualRetryCount: claimedManualRetryCount,
      };
    }
    throw err;
  }

  if (signal?.aborted || result?.aborted) {
    logger.warn("notification_delivery_aborted_on_shutdown", {
      notificationId: notification.id,
      reference,
      attempts: notification.attempts,
    });
    return {
      aborted: true,
      id: notification.id,
      status: null,
      attempts: notification.attempts,
      manualRetryCount: claimedManualRetryCount,
    };
  }

  if (result.ok) {
    const updated = await applyFencedDeliveryUpdate(
      notification,
      {
        status: "SENT",
        providerMessageId: result.providerMessageId,
        sentAt: now(),
        nextAttemptAt: null,
        lastErrorCode: null,
        lastErrorMessage: null,
        ...terminalPayloadPatch,
      },
      { reference, targetStatus: "SENT", signal }
    );
    if (!updated?.fenced && !updated?.aborted) {
      logger.info("notification_sent", {
        notificationId: notification.id,
        reference,
        providerMessageId: result.providerMessageId,
        attempts: notification.attempts,
      });
    }
    return updated;
  }

  const shouldRetry = Boolean(result.retryable) && notification.attempts < maxAttempts;

  if (shouldRetry) {
    const delayMs = computeRetryDelayMs(notification.attempts);
    const nextAttemptAt = new Date(now().getTime() + delayMs);
    const updated = await applyFencedDeliveryUpdate(
      notification,
      {
        status: "PENDING",
        nextAttemptAt,
        lastErrorCode: result.errorCode || "PROVIDER_ERROR",
        lastErrorMessage: result.errorMessage || "Temporary email delivery failure.",
      },
      { reference, targetStatus: "PENDING", signal }
    );
    if (!updated?.fenced && !updated?.aborted) {
      logger.warn("notification_retry_scheduled", {
        notificationId: notification.id,
        reference,
        attempts: notification.attempts,
        nextAttemptAt: nextAttemptAt.toISOString(),
        errorCode: result.errorCode,
      });
    }
    return updated;
  }

  const updated = await applyFencedDeliveryUpdate(
    notification,
    {
      status: "FAILED",
      nextAttemptAt: null,
      lastErrorCode: result.errorCode || "PROVIDER_ERROR",
      lastErrorMessage: result.errorMessage || "Email delivery failed permanently.",
      ...terminalPayloadPatch,
    },
    { reference, targetStatus: "FAILED", signal }
  );
  if (!updated?.fenced && !updated?.aborted) {
    logger.error("notification_failed", {
      notificationId: notification.id,
      reference,
      attempts: notification.attempts,
      errorCode: result.errorCode,
    });
  }
  return updated;
}
