import { z } from "zod";
import prisma from "../db/prisma.js";
import { AppError } from "../utils/app-error.js";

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

// Failures caused by missing/invalid context or recipient snapshots cannot succeed on blind retry
const INVALID_CONTEXT_ERROR_CODES = Object.freeze([
  "INVALID_NOTIFICATION_CONTEXT",
  "INVALID_RECIPIENT_SNAPSHOT",
]);
const INVALID_CONTEXT_ERROR_SET = new Set(INVALID_CONTEXT_ERROR_CODES);

// Strictly omits raw `payload` and `dedupeKey` at the Prisma query level so tracking URLs,
// guest email bodies, escalation reasons, and internal identifiers are never fetched or exposed.
const NOTIFICATION_SUMMARY_SELECT = Object.freeze({
  id: true,
  type: true,
  status: true,
  toEmail: true,
  ccEmails: true,
  attempts: true,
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

function sanitizeErrorSummary(rawMessage) {
  if (typeof rawMessage !== "string") return null;
  const cleaned = rawMessage
    .replace(/[\u0000-\u001F\u007F]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return null;
  return cleaned.slice(0, 240);
}

function formatNotificationSummary(row) {
  const isInvalidContextFailure =
    row.status === "FAILED" && INVALID_CONTEXT_ERROR_SET.has(row.lastErrorCode);
  return {
    id: row.id,
    type: row.type,
    status: row.status,
    recipient: row.toEmail,
    ccCount: Array.isArray(row.ccEmails) ? row.ccEmails.length : 0,
    attempts: row.attempts,
    createdAt: row.createdAt,
    lastAttemptAt: row.attempts > 0 ? row.updatedAt : null,
    nextAttemptAt: row.nextAttemptAt,
    sentAt: row.sentAt,
    errorCode: row.lastErrorCode,
    isScheduledForRetry: row.status === "PENDING" && row.nextAttemptAt !== null,
    canManualRetry: row.status === "FAILED" && !isInvalidContextFailure,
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
    errorSummary: sanitizeErrorSummary(row.lastErrorMessage),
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
