import { z } from "zod";
import prisma from "../db/prisma.js";
import { AppError } from "../utils/app-error.js";
import { logger } from "../utils/logger.js";
import { triggerWorkerCycle } from "../workers/notification.worker.js";
import {
  ANONYMISED_EMAIL_PLACEHOLDER,
  isGuestNotificationType,
} from "./notification.service.js";
import {
  AUDIT_ACTIONS,
  AUDIT_ENTITY_TYPES,
  buildStaffActor,
  recordAuditEvent,
} from "./audit.service.js";

export const ALLOWED_NOTIFICATION_STATUSES = Object.freeze([
  "PENDING",
  "PROCESSING",
  "SENT",
  "FAILED",
]);

export const ALLOWED_NOTIFICATION_TYPES = Object.freeze([
  "INTERNAL_NEW_COMPLAINT",
  "GUEST_CONFIRMATION",
  "GUEST_STATUS_UPDATE",
  "GUEST_PROGRESS_UPDATE",
  "GUEST_RESOLVED",
  "GUEST_CLOSED",
  "INTERNAL_COMPLAINT_SUBMITTED_MGMT",
  "INTERNAL_COMPLAINT_ASSIGNED",
  "INTERNAL_RESOLUTION_SUBMITTED",
  "INTERNAL_RESOLUTION_RETURNED",
  "INTERNAL_FEEDBACK_RECEIVED",
  "GUEST_CUSTOM_MESSAGE",
  "GUEST_TRACKING_RECOVERY",
  "ACCOUNT_PASSWORD_RESET",
  "INTERNAL_COMPLAINT_ESCALATED",
]);

// Failures caused by missing/invalid context, recipient snapshots, or anonymised complaints
// cannot succeed on blind retry
const INVALID_CONTEXT_ERROR_CODES = Object.freeze([
  "INVALID_NOTIFICATION_CONTEXT",
  "INVALID_RECIPIENT_SNAPSHOT",
  "COMPLAINT_ANONYMISED",
]);
const INVALID_CONTEXT_ERROR_SET = new Set(INVALID_CONTEXT_ERROR_CODES);

// Strictly omits raw `payload` and `dedupeKey` at the Prisma query level so tracking URLs,
// guest email bodies, attention request reasons, legacy escalation reasons, and internal identifiers are never fetched or exposed.
const NOTIFICATION_SUMMARY_SELECT = Object.freeze({
  id: true,
  type: true,
  status: true,
  toEmail: true,
  ccEmails: true,
  attempts: true,
  manualRetryCount: true,
  nextAttemptAt: true,
  lastErrorCode: true,
  sentAt: true,
  createdAt: true,
  updatedAt: true,
  complaintId: true,
  feedbackId: true,
  complaint: {
    select: {
      id: true,
      reference: true,
      status: true,
      anonymisedAt: true,
    },
  },
  feedback: {
    select: {
      id: true,
      reference: true,
      status: true,
    },
  },
});

const NOTIFICATION_DETAIL_SELECT = Object.freeze({
  ...NOTIFICATION_SUMMARY_SELECT,
  providerMessageId: true,
  lastErrorMessage: true,
});

function assertManagementRole(user) {
  if (!user || user.isActive === false || user.role !== "MANAGEMENT") {
    throw new AppError("Only Management can access notification operations.", 403);
  }
}

function formatZodErrors(zodError, fallbackField = "query") {
  const errors = {};
  for (const issue of zodError.issues) {
    const field = issue.path[0] ? String(issue.path[0]) : fallbackField;
    if (!errors[field]) errors[field] = issue.message;
  }
  return errors;
}

const strictPositiveIntQuery = (defaultVal, maxVal, fieldLabel) =>
  z.preprocess(
    (val) => {
      if (val === undefined || val === null || val === "") return defaultVal;
      if (typeof val === "number") return val;
      if (typeof val === "string" && /^\d+$/.test(val.trim())) {
        return Number(val.trim());
      }
      return val;
    },
    z
      .number({ error: `${fieldLabel} must be a positive integer.` })
      .int(`${fieldLabel} must be a whole number.`)
      .min(1, `${fieldLabel} must be at least 1.`)
      .max(maxVal, `${fieldLabel} must be ${maxVal} or fewer.`)
  );

const optionalIsoDateQuery = (fieldLabel) =>
  z.preprocess(
    (val) => {
      if (val === undefined || val === null || val === "") return undefined;
      if (val instanceof Date) return val;
      if (typeof val === "string") {
        const trimmed = val.trim();
        if (!trimmed) return undefined;
        // Require ISO-8601 date (YYYY-MM-DD) or datetime prefix
        if (!/^\d{4}-\d{2}-\d{2}(T.*)?$/.test(trimmed)) return val;
        const parsed = new Date(trimmed);
        return Number.isNaN(parsed.getTime()) ? val : parsed;
      }
      return val;
    },
    z
      .date({ error: `${fieldLabel} must be a valid ISO-8601 date or timestamp.` })
      .optional()
  );

const listNotificationsQuerySchema = z
  .object({
    page: strictPositiveIntQuery(1, 10000, "page"),
    pageSize: strictPositiveIntQuery(20, 100, "pageSize"),
    status: z
      .preprocess(
        (val) => (typeof val === "string" ? val.trim().toUpperCase() : val),
        z.enum(ALLOWED_NOTIFICATION_STATUSES, {
          error: "Invalid status filter.",
        })
      )
      .optional(),
    type: z
      .preprocess(
        (val) => (typeof val === "string" ? val.trim().toUpperCase() : val),
        z.enum(ALLOWED_NOTIFICATION_TYPES, {
          error: "Invalid notification type filter.",
        })
      )
      .optional(),
    recipient: z
      .preprocess(
        (val) => (val === "" ? undefined : typeof val === "string" ? val.trim().toLowerCase() : val),
        z
          .string({ error: "Invalid recipient filter." })
          .max(254, "Recipient email is too long.")
          .email("Recipient filter must be a valid email address.")
      )
      .optional(),
    createdFrom: optionalIsoDateQuery("createdFrom"),
    createdTo: optionalIsoDateQuery("createdTo"),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.createdFrom && data.createdTo && data.createdFrom > data.createdTo) {
      ctx.addIssue({
        code: "custom",
        path: ["createdFrom"],
        message: "createdFrom must be earlier than or equal to createdTo.",
      });
    }
  });

const notificationIdSchema = z
  .string({ error: "Notification ID is required." })
  .trim()
  .uuid("Notification ID must be a valid UUID.");

const SAFE_ERROR_CODE_SUMMARIES = Object.freeze({
  RESEND_NOT_CONFIGURED: "Email provider credentials are not configured.",
  INVALID_RECIPIENT_SNAPSHOT: "Primary recipient email is missing or invalid.",
  INVALID_NOTIFICATION_CONTEXT: "Notification context or template payload is invalid.",
  RESEND_401: "Email provider rejected authentication credentials.",
  RESEND_403: "Email provider rejected the request due to authorization or domain verification.",
  RESEND_422: "Email provider rejected the message payload as unprocessable.",
  RESEND_429: "Email provider rate limit exceeded; delivery can be retried.",
  RESEND_TIMEOUT: "Email provider request timed out; delivery can be retried.",
  PROVIDER_ERROR: "Temporary email provider delivery failure.",
  WORKER_LEASE_EXPIRED:
    "Notification processing timed out or was interrupted; eligible for manual retry.",
  COMPLAINT_ANONYMISED:
    "Notification was cancelled because the associated complaint has been anonymised.",
});

const SENSITIVE_ERROR_PATTERNS = [
  /authorization\s*[:=]/i,
  /\bbearer\s+\S+/i,
  /\bre_[a-z0-9_]{8,}\b/i,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/,
  /\b(?:api[_-]?key|password|passwd|secret|token|trackingtoken|trackingurl)\b\s*[:=]/i,
  /\/track\/[A-Za-z0-9_-]{6,}/i,
  /\b[a-f0-9]{32,}\b/i,
  /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i,
  /\+?\d[\d\s\-()]{7,}\d/,
  /^\s*\{[\s\S]*\}\s*$/,
  /\bat\s+[^\s]+\s*\([^)]*:\d+:\d+\)/i,
];

function sanitizeErrorSummary(errorCode, rawMessage) {
  const normalizedCode = typeof errorCode === "string" ? errorCode.trim().toUpperCase() : "";

  if (normalizedCode && Object.prototype.hasOwnProperty.call(SAFE_ERROR_CODE_SUMMARIES, normalizedCode)) {
    return SAFE_ERROR_CODE_SUMMARIES[normalizedCode];
  }
  if (/^RESEND_5\d{2}$/.test(normalizedCode)) {
    return "Email provider experienced a temporary server error.";
  }

  if (typeof rawMessage !== "string") return null;

  // Drop anything after a stack trace frame or newline before inspecting
  const firstLine = rawMessage.split(/\r?\n/)[0] || "";
  const cleaned = firstLine
    .replace(/[\u0000-\u001F\u007F]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) return null;

  // Fail closed to a generic summary if any credential, token, PII, JSON payload, or stack frame is detected
  if (SENSITIVE_ERROR_PATTERNS.some((pattern) => pattern.test(rawMessage) || pattern.test(cleaned))) {
    return "Email delivery failed (provider details redacted for security).";
  }

  return cleaned.slice(0, 160);
}

/**
 * Informational eligibility projection only; does not replace server-side transactional
 * validation during manual retry (Task 6D-2).
 */
function isManuallyRetryableProjection(row) {
  if (row.status !== "FAILED") return false;
  if (INVALID_CONTEXT_ERROR_SET.has(row.lastErrorCode)) return false;
  if (row.complaint?.anonymisedAt && isGuestNotificationType(row.type)) return false;
  return true;
}

function formatNotificationSummary(row) {
  const isAnonymisedGuestNotif =
    Boolean(row.complaint?.anonymisedAt) && isGuestNotificationType(row.type);
  return {
    id: row.id,
    type: row.type,
    status: row.status,
    recipient: isAnonymisedGuestNotif ? ANONYMISED_EMAIL_PLACEHOLDER : row.toEmail,
    ccCount: Array.isArray(row.ccEmails) ? row.ccEmails.length : 0,
    attempts: row.attempts,
    manualRetryCount: row.manualRetryCount ?? 0,
    createdAt: row.createdAt,
    // Notification schema does not store a dedicated lastAttemptAt column; updatedAt can
    // change on non-delivery updates (e.g. lease claims or administrative state changes),
    // so we return null rather than mislabelling updatedAt as a delivery attempt timestamp.
    lastAttemptAt: null,
    nextAttemptAt: row.nextAttemptAt,
    sentAt: row.sentAt,
    errorCode: row.lastErrorCode,
    isScheduledForRetry: row.status === "PENDING" && row.nextAttemptAt !== null,
    canManualRetry: isManuallyRetryableProjection(row),
    complaintId: row.complaintId,
    complaintReference: row.complaint?.reference ?? null,
    feedbackId: row.feedbackId,
    feedbackReference: row.feedback?.reference ?? null,
  };
}

function formatNotificationDetail(row) {
  return {
    ...formatNotificationSummary(row),
    ccRecipients: Array.isArray(row.ccEmails) ? row.ccEmails : [],
    errorSummary: sanitizeErrorSummary(row.lastErrorCode, row.lastErrorMessage),
    providerMessageId: row.providerMessageId ?? null,
    updatedAt: row.updatedAt,
    complaintStatus: row.complaint?.status ?? null,
    feedbackStatus: row.feedback?.status ?? null,
  };
}

/**
 * Return operational notification delivery counts grouped by status using database aggregation.
 */
export async function getStaffNotificationStats(user) {
  assertManagementRole(user);

  const [grouped, pendingScheduledRetry, failedInvalidContext] = await Promise.all([
    prisma.notification.groupBy({
      by: ["status"],
      _count: { _all: true },
    }),
    prisma.notification.count({
      where: {
        status: "PENDING",
        nextAttemptAt: { not: null },
      },
    }),
    prisma.notification.count({
      where: {
        status: "FAILED",
        lastErrorCode: { in: INVALID_CONTEXT_ERROR_CODES },
      },
    }),
  ]);

  const byStatus = {
    PENDING: 0,
    PROCESSING: 0,
    SENT: 0,
    FAILED: 0,
  };

  let total = 0;
  for (const row of grouped) {
    const count = row._count._all;
    if (Object.prototype.hasOwnProperty.call(byStatus, row.status)) {
      byStatus[row.status] = count;
    }
    total += count;
  }

  return {
    total,
    pending: byStatus.PENDING,
    pendingImmediate: Math.max(0, byStatus.PENDING - pendingScheduledRetry),
    pendingScheduledRetry,
    processing: byStatus.PROCESSING,
    sent: byStatus.SENT,
    failed: byStatus.FAILED,
    failedRetryable: Math.max(0, byStatus.FAILED - failedInvalidContext),
    failedInvalidContext,
    byStatus,
  };
}

/**
 * List notifications for Management with validated filters, safe projection, and deterministic pagination.
 */
export async function listStaffNotifications(user, rawQuery = {}) {
  assertManagementRole(user);

  const parsed = listNotificationsQuerySchema.safeParse(rawQuery ?? {});
  if (!parsed.success) {
    throw new AppError(
      "Invalid notification filter parameters.",
      400,
      formatZodErrors(parsed.error, "query")
    );
  }

  const { page, pageSize, status, type, recipient, createdFrom, createdTo } = parsed.data;
  const where = {};

  if (status) where.status = status;
  if (type) where.type = type;
  if (recipient) {
    where.toEmail = { equals: recipient, mode: "insensitive" };
  }
  if (createdFrom || createdTo) {
    where.createdAt = {
      ...(createdFrom ? { gte: createdFrom } : {}),
      ...(createdTo ? { lte: createdTo } : {}),
    };
  }

  const skip = (page - 1) * pageSize;

  const [rows, total] = await prisma.$transaction([
    prisma.notification.findMany({
      where,
      select: NOTIFICATION_SUMMARY_SELECT,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip,
      take: pageSize,
    }),
    prisma.notification.count({ where }),
  ]);

  return {
    items: rows.map(formatNotificationSummary),
    pagination: {
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    },
  };
}

/**
 * Fetch a single notification's safe operational details for Management.
 */
export async function getStaffNotificationById(user, notificationId) {
  assertManagementRole(user);

  const parsedId = notificationIdSchema.safeParse(notificationId);
  if (!parsedId.success) {
    throw new AppError("Invalid notification ID.", 400, {
      id: parsedId.error.issues[0]?.message || "Notification ID must be a valid UUID.",
    });
  }

  const row = await prisma.notification.findUnique({
    where: { id: parsedId.data },
    select: NOTIFICATION_DETAIL_SELECT,
  });

  if (!row) {
    throw new AppError("Notification not found.", 404);
  }

  return formatNotificationDetail(row);
}

/**
 * Schedule an eligible FAILED notification for an immediate manual retry.
 * Preserves cumulative attempts, original payload/dedupeKey, and previous error details
 * until the next delivery attempt completes; increments persistent manualRetryCount so
 * Resend receives a distinct idempotency key for this retry generation.
 */
export async function retryStaffNotification(
  user,
  notificationId,
  {
    requestId,
    auditRecorder = recordAuditEvent,
    triggerWorker = triggerWorkerCycle,
  } = {}
) {
  assertManagementRole(user);

  const parsedId = notificationIdSchema.safeParse(notificationId);
  if (!parsedId.success) {
    throw new AppError("Invalid notification ID.", 400, {
      id: parsedId.error.issues[0]?.message || "Notification ID must be a valid UUID.",
    });
  }

  const targetId = parsedId.data;

  const updated = await prisma.$transaction(async (tx) => {
    const lockedRows = await tx.$queryRaw`
      SELECT "id"
      FROM "Notification"
      WHERE "id" = ${targetId}
      FOR UPDATE
    `;

    if (!Array.isArray(lockedRows) || lockedRows.length === 0) {
      throw new AppError("Notification not found.", 404);
    }

    const existing = await tx.notification.findUnique({
      where: { id: targetId },
      select: {
        id: true,
        type: true,
        status: true,
        attempts: true,
        manualRetryCount: true,
        lastErrorCode: true,
        complaintId: true,
        feedbackId: true,
        complaint: {
          select: {
            anonymisedAt: true,
          },
        },
      },
    });

    if (!existing) {
      throw new AppError("Notification not found.", 404);
    }

    if (existing.complaint?.anonymisedAt && isGuestNotificationType(existing.type)) {
      throw new AppError(
        "Guest notifications for an anonymised complaint cannot be manually retried.",
        409
      );
    }

    if (existing.status === "SENT") {
      throw new AppError("Delivered notifications cannot be retried.", 409);
    }
    if (existing.status === "PROCESSING") {
      throw new AppError("Notification is currently being processed.", 409);
    }
    if (existing.status === "PENDING") {
      throw new AppError("Notification is already queued for delivery.", 409);
    }
    if (existing.status !== "FAILED") {
      throw new AppError("Only eligible failed notifications can be manually retried.", 409);
    }

    if (INVALID_CONTEXT_ERROR_SET.has(existing.lastErrorCode)) {
      throw new AppError(
        "This notification cannot be manually retried until its invalid context or recipient issue is corrected.",
        409
      );
    }

    const nextManualRetryCount = existing.manualRetryCount + 1;
    const updateResult = await tx.notification.updateMany({
      where: {
        id: existing.id,
        status: "FAILED",
        manualRetryCount: existing.manualRetryCount,
      },
      data: {
        status: "PENDING",
        nextAttemptAt: null,
        manualRetryCount: { increment: 1 },
      },
    });

    if (updateResult.count !== 1) {
      throw new AppError("Notification was modified concurrently. Please retry.", 409);
    }

    await auditRecorder(tx, {
      actor: buildStaffActor(user),
      action: AUDIT_ACTIONS.NOTIFICATION_MANUAL_RETRY,
      entityType: AUDIT_ENTITY_TYPES.NOTIFICATION,
      entityId: existing.id,
      metadata: {
        notificationType: existing.type,
        previousStatus: existing.status,
        previousErrorCode: existing.lastErrorCode,
        attemptsBeforeRetry: existing.attempts,
        manualRetryGeneration: nextManualRetryCount,
        complaintId: existing.complaintId,
        feedbackId: existing.feedbackId,
      },
      requestId,
    });

    return tx.notification.findUnique({
      where: { id: existing.id },
      select: NOTIFICATION_DETAIL_SELECT,
    });
  });

  logger.info("notification_manual_retry_scheduled", {
    requestId,
    notificationId: updated.id,
    notificationType: updated.type,
    manualRetryCount: updated.manualRetryCount,
    actorRole: user.role,
  });

  try {
    triggerWorker();
  } catch {
    // Notification remains safely persisted in outbox for worker polling
  }

  return formatNotificationDetail(updated);
}
