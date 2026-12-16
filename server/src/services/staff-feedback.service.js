import { z } from "zod";
import prisma from "../db/prisma.js";
import { FEEDBACK_KINDS, FEEDBACK_TOPICS } from "../config/feedback-topics.js";
import { AppError } from "../utils/app-error.js";
import { logger } from "../utils/logger.js";
import {
  AUDIT_ACTIONS,
  AUDIT_ENTITY_TYPES,
  buildStaffActor,
  recordAuditEvent,
} from "./audit.service.js";

const FEEDBACK_STATUSES = Object.freeze([
  "NEW",
  "REVIEWED",
  "ACTION_REQUIRED",
  "COMPLETED",
  "ARCHIVED",
]);

const FULL_READ_ROLES = Object.freeze(new Set(["MANAGEMENT", "FRONT_DESK"]));

const NORMAL_NEXT_STATUS = Object.freeze({
  NEW: "REVIEWED",
  REVIEWED: "ACTION_REQUIRED",
  ACTION_REQUIRED: "COMPLETED",
});

const FRONT_DESK_ARCHIVABLE_STATUSES = Object.freeze(new Set(["REVIEWED", "COMPLETED"]));

const FULL_STAFF_FEEDBACK_SUMMARY_SELECT = Object.freeze({
  id: true,
  reference: true,
  kind: true,
  topic: true,
  message: true,
  rating: true,
  guestName: true,
  email: true,
  phone: true,
  roomNumber: true,
  block: true,
  status: true,
  createdAt: true,
  updatedAt: true,
});

// DEPARTMENT projection strictly omits email and phone at the Prisma query level
const DEPARTMENT_FEEDBACK_SUMMARY_SELECT = Object.freeze({
  id: true,
  reference: true,
  kind: true,
  topic: true,
  message: true,
  rating: true,
  guestName: true,
  roomNumber: true,
  block: true,
  status: true,
  createdAt: true,
  updatedAt: true,
});

// Activity projection omits actorAccountId for all roles
const FEEDBACK_ACTIVITY_SELECT = Object.freeze({
  id: true,
  actorRole: true,
  actorLabel: true,
  action: true,
  fromStatus: true,
  toStatus: true,
  note: true,
  createdAt: true,
});

const ISO_DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function parseIsoDateBoundary(rawValue, endOfDay = false) {
  if (rawValue === undefined || rawValue === null || rawValue === "") return undefined;
  if (typeof rawValue !== "string") return null;
  const trimmed = rawValue.trim();
  if (!trimmed) return undefined;

  let candidate = trimmed;
  if (ISO_DATE_ONLY_REGEX.test(trimmed)) {
    candidate = endOfDay ? `${trimmed}T23:59:59.999Z` : `${trimmed}T00:00:00.000Z`;
  }
  const timestamp = Date.parse(candidate);
  if (Number.isNaN(timestamp)) return null;
  return new Date(timestamp);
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

const listFeedbackQuerySchema = z.object({
  page: strictPositiveIntQuery(1, 10000, "page"),
  pageSize: strictPositiveIntQuery(20, 100, "pageSize"),
  status: z.enum(FEEDBACK_STATUSES, { error: "Invalid feedback status filter." }).optional(),
  topic: z.enum(FEEDBACK_TOPICS, { error: "Invalid feedback topic filter." }).optional(),
  kind: z.enum(FEEDBACK_KINDS, { error: "Invalid feedback kind filter." }).optional(),
  from: z.string().trim().optional(),
  to: z.string().trim().optional(),
  reference: z.string().trim().max(40, "Reference search is too long.").optional(),
});

const addFeedbackNoteSchema = z.object({
  note: z
    .string({ error: "Internal note is required." })
    .trim()
    .min(3, "Internal note must be at least 3 characters.")
    .max(1500, "Internal note must be 1500 characters or fewer."),
});

const optionalTransitionNoteSchema = z.preprocess(
  (val) => {
    if (val === undefined || val === null) return null;
    if (typeof val === "string") {
      const trimmed = val.trim();
      return trimmed === "" ? null : trimmed;
    }
    return val;
  },
  z
    .string({ error: "Note must be a string." })
    .min(3, "Note must be at least 3 characters when provided.")
    .max(1500, "Note must be 1500 characters or fewer.")
    .nullable()
);

const advanceFeedbackStatusSchema = z.object({
  status: z.enum(FEEDBACK_STATUSES, { error: "Invalid feedback status." }),
  note: optionalTransitionNoteSchema.optional().default(null),
});

const optionalNoteBodySchema = z.object({
  note: optionalTransitionNoteSchema.optional().default(null),
});

function formatZodIssues(zodError, fallbackField = "body") {
  const errors = {};
  for (const issue of zodError.issues) {
    const field = issue.path[0] ? String(issue.path[0]) : fallbackField;
    if (!errors[field]) errors[field] = issue.message;
  }
  return errors;
}

function assertStatusTransitionRole(user, operation) {
  if (!user || user.isActive === false) {
    throw new AppError("You do not have permission to update feedback status.", 403);
  }
  if (operation === "REOPEN") {
    if (user.role !== "MANAGEMENT") {
      throw new AppError("Only Management can reopen archived feedback.", 403);
    }
    return;
  }
  if (!FULL_READ_ROLES.has(user.role)) {
    throw new AppError("You do not have permission to update feedback status.", 403);
  }
}

function resolveFeedbackTransition({ role, operation, currentStatus, targetStatus }) {
  if (operation === "ADVANCE") {
    if (targetStatus === "ARCHIVED") {
      throw new AppError("Use the dedicated archive endpoint to archive feedback.", 400, {
        status: "Use POST /api/v1/staff/feedback/:id/archive to archive feedback.",
      });
    }
    if (targetStatus === "NEW") {
      throw new AppError("Use the dedicated reopen endpoint to reopen archived feedback.", 400, {
        status: "Use POST /api/v1/staff/feedback/:id/reopen to reopen archived feedback.",
      });
    }
    const expectedNext = NORMAL_NEXT_STATUS[currentStatus];
    if (!expectedNext || targetStatus !== expectedNext) {
      throw new AppError(
        `Cannot transition feedback from ${currentStatus} to ${targetStatus}.`,
        409
      );
    }
    return {
      nextStatus: targetStatus,
      activityAction: "STATUS_CHANGED",
      auditAction: AUDIT_ACTIONS.FEEDBACK_STATUS_CHANGED,
    };
  }

  if (operation === "ARCHIVE") {
    if (currentStatus === "ARCHIVED") {
      throw new AppError("Feedback is already archived.", 409);
    }
    if (role === "FRONT_DESK" && !FRONT_DESK_ARCHIVABLE_STATUSES.has(currentStatus)) {
      throw new AppError(
        "Front Desk can only archive feedback in REVIEWED or COMPLETED status.",
        403
      );
    }
    if (role !== "MANAGEMENT" && role !== "FRONT_DESK") {
      throw new AppError("You do not have permission to archive feedback.", 403);
    }
    return {
      nextStatus: "ARCHIVED",
      activityAction: "ARCHIVED",
      auditAction: AUDIT_ACTIONS.FEEDBACK_ARCHIVED,
    };
  }

  if (operation === "REOPEN") {
    if (role !== "MANAGEMENT") {
      throw new AppError("Only Management can reopen archived feedback.", 403);
    }
    if (currentStatus !== "ARCHIVED") {
      throw new AppError("Only archived feedback can be reopened.", 409);
    }
    return {
      nextStatus: "NEW",
      activityAction: "REOPENED",
      auditAction: AUDIT_ACTIONS.FEEDBACK_REOPENED,
    };
  }

  throw new AppError("Unsupported feedback transition operation.", 400);
}

function assertStaffFeedbackRole(user) {
  if (!user || user.isActive === false) {
    throw new AppError("You do not have permission to access feedback.", 403);
  }
  if (FULL_READ_ROLES.has(user.role)) {
    return "FULL";
  }
  if (
    user.role === "DEPARTMENT" &&
    Boolean(user.departmentKey) &&
    user.department?.isActive !== false
  ) {
    return "DEPARTMENT";
  }
  throw new AppError("You do not have permission to access feedback.", 403);
}

function getSummarySelectForScope(scope) {
  return scope === "FULL"
    ? FULL_STAFF_FEEDBACK_SUMMARY_SELECT
    : DEPARTMENT_FEEDBACK_SUMMARY_SELECT;
}

export async function listStaffFeedback(user, rawQuery = {}) {
  const scope = assertStaffFeedbackRole(user);

  // Drop empty string optional filter params so omitted/blank query params don't fail enum checks
  const cleanedQuery = {};
  for (const [key, value] of Object.entries(rawQuery || {})) {
    if (value !== "" && value !== undefined && value !== null) {
      cleanedQuery[key] = value;
    }
  }

  const parsed = listFeedbackQuerySchema.safeParse(cleanedQuery);
  if (!parsed.success) {
    const errors = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0] ? String(issue.path[0]) : "query";
      if (!errors[field]) errors[field] = issue.message;
    }
    throw new AppError("Invalid feedback filter parameters.", 400, errors);
  }

  const { page, pageSize, status, topic, kind, from, to, reference } = parsed.data;

  const fromDate = parseIsoDateBoundary(from, false);
  if (fromDate === null) {
    throw new AppError("Invalid feedback filter parameters.", 400, {
      from: "Provide a valid ISO date for from.",
    });
  }

  const toDate = parseIsoDateBoundary(to, true);
  if (toDate === null) {
    throw new AppError("Invalid feedback filter parameters.", 400, {
      to: "Provide a valid ISO date for to.",
    });
  }

  if (fromDate && toDate && fromDate > toDate) {
    throw new AppError("Invalid feedback filter parameters.", 400, {
      from: "Start date must be on or before end date.",
    });
  }

  const where = {};
  if (status) where.status = status;
  if (topic) where.topic = topic;
  if (kind) where.kind = kind;
  if (fromDate || toDate) {
    where.createdAt = {
      ...(fromDate ? { gte: fromDate } : {}),
      ...(toDate ? { lte: toDate } : {}),
    };
  }
  if (reference) {
    // Strictly search Feedback.reference only — never email, phone, or guestName
    where.reference = {
      contains: reference.toUpperCase(),
      mode: "insensitive",
    };
  }

  const select = getSummarySelectForScope(scope);
  const skip = (page - 1) * pageSize;

  const [total, items] = await Promise.all([
    prisma.feedback.count({ where }),
    prisma.feedback.findMany({
      where,
      select,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip,
      take: pageSize,
    }),
  ]);

  return {
    items,
    pagination: {
      page,
      pageSize,
      total,
      totalPages: total === 0 ? 0 : Math.ceil(total / pageSize),
    },
  };
}

export async function getStaffFeedbackById(user, feedbackId) {
  const scope = assertStaffFeedbackRole(user);
  const summarySelect = getSummarySelectForScope(scope);

  const feedback = await prisma.feedback.findUnique({
    where: { id: feedbackId },
    select: {
      ...summarySelect,
      activities: {
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        select: FEEDBACK_ACTIVITY_SELECT,
      },
    },
  });

  if (!feedback) {
    throw new AppError("Feedback not found.", 404);
  }

  return feedback;
}

export async function addStaffFeedbackNote(
  user,
  feedbackId,
  rawBody,
  { requestId, auditRecorder = recordAuditEvent } = {}
) {
  assertStaffFeedbackRole(user);

  const parsed = addFeedbackNoteSchema.safeParse(rawBody ?? {});
  if (!parsed.success) {
    const errors = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0] ? String(issue.path[0]) : "note";
      if (!errors[field]) errors[field] = issue.message;
    }
    throw new AppError("Please correct the highlighted fields.", 400, errors);
  }

  const { note } = parsed.data;

  const { activity, reference } = await prisma.$transaction(async (tx) => {
    const existing = await tx.feedback.findUnique({
      where: { id: feedbackId },
      select: {
        id: true,
        reference: true,
        status: true,
      },
    });

    if (!existing) {
      throw new AppError("Feedback not found.", 404);
    }

    const createdActivity = await tx.feedbackActivity.create({
      data: {
        feedbackId: existing.id,
        actorAccountId: user.id,
        actorRole: user.role,
        actorLabel: user.displayName,
        action: "NOTE_ADDED",
        fromStatus: null,
        toStatus: null,
        note,
      },
      select: {
        id: true,
        feedbackId: true,
        actorRole: true,
        actorLabel: true,
        action: true,
        fromStatus: true,
        toStatus: true,
        note: true,
        createdAt: true,
      },
    });

    await auditRecorder(tx, {
      actor: buildStaffActor(user),
      action: AUDIT_ACTIONS.FEEDBACK_NOTE_ADDED,
      entityType: AUDIT_ENTITY_TYPES.FEEDBACK,
      entityId: existing.id,
      metadata: {
        reference: existing.reference,
        activityId: createdActivity.id,
        feedbackStatus: existing.status,
      },
      requestId,
    });

    return { activity: createdActivity, reference: existing.reference };
  });

  logger.info("feedback_note_added", {
    requestId,
    reference,
    actorRole: user.role,
  });

  return activity;
}

async function executeFeedbackStatusTransition(
  user,
  feedbackId,
  { operation, targetStatus = null, note = null, requestId, auditRecorder = recordAuditEvent }
) {
  assertStatusTransitionRole(user, operation);

  const { feedback, reference, fromStatus, toStatus, activityAction } = await prisma.$transaction(
    async (tx) => {
      const lockedRows = await tx.$queryRaw`
        SELECT "id" FROM "Feedback" WHERE "id" = ${feedbackId} FOR UPDATE
      `;
      if (!Array.isArray(lockedRows) || lockedRows.length === 0) {
        throw new AppError("Feedback not found.", 404);
      }

      const existing = await tx.feedback.findUnique({
        where: { id: feedbackId },
        select: {
          id: true,
          reference: true,
          status: true,
          version: true,
        },
      });
      if (!existing) {
        throw new AppError("Feedback not found.", 404);
      }

      const transition = resolveFeedbackTransition({
        role: user.role,
        operation,
        currentStatus: existing.status,
        targetStatus,
      });

      const updated = await tx.feedback.updateMany({
        where: {
          id: existing.id,
          version: existing.version,
          status: existing.status,
        },
        data: {
          status: transition.nextStatus,
          version: { increment: 1 },
        },
      });

      if (updated.count !== 1) {
        throw new AppError("Feedback was modified concurrently. Please retry.", 409);
      }

      const createdActivity = await tx.feedbackActivity.create({
        data: {
          feedbackId: existing.id,
          actorAccountId: user.id,
          actorRole: user.role,
          actorLabel: user.displayName,
          action: transition.activityAction,
          fromStatus: existing.status,
          toStatus: transition.nextStatus,
          note,
        },
        select: { id: true },
      });

      const nextVersion = existing.version + 1;
      await auditRecorder(tx, {
        actor: buildStaffActor(user),
        action: transition.auditAction,
        entityType: AUDIT_ENTITY_TYPES.FEEDBACK,
        entityId: existing.id,
        metadata: {
          reference: existing.reference,
          activityId: createdActivity.id,
          fromStatus: existing.status,
          toStatus: transition.nextStatus,
          version: nextVersion,
        },
        requestId,
      });

      const refreshed = await tx.feedback.findUnique({
        where: { id: existing.id },
        select: {
          ...FULL_STAFF_FEEDBACK_SUMMARY_SELECT,
          version: true,
          activities: {
            orderBy: [{ createdAt: "asc" }, { id: "asc" }],
            select: FEEDBACK_ACTIVITY_SELECT,
          },
        },
      });

      return {
        feedback: refreshed,
        reference: existing.reference,
        fromStatus: existing.status,
        toStatus: transition.nextStatus,
        activityAction: transition.activityAction,
      };
    }
  );

  logger.info("feedback_status_transitioned", {
    requestId,
    reference,
    actorRole: user.role,
    action: activityAction,
    fromStatus,
    toStatus,
  });

  return feedback;
}

export async function updateStaffFeedbackStatus(
  user,
  feedbackId,
  rawBody,
  { requestId, auditRecorder = recordAuditEvent } = {}
) {
  assertStatusTransitionRole(user, "ADVANCE");

  const parsed = advanceFeedbackStatusSchema.safeParse(rawBody ?? {});
  if (!parsed.success) {
    throw new AppError(
      "Please correct the highlighted fields.",
      400,
      formatZodIssues(parsed.error, "status")
    );
  }

  const { status, note } = parsed.data;
  if (status === "ARCHIVED") {
    throw new AppError("Use the dedicated archive endpoint to archive feedback.", 400, {
      status: "Use POST /api/v1/staff/feedback/:id/archive to archive feedback.",
    });
  }
  if (status === "NEW") {
    throw new AppError("Use the dedicated reopen endpoint to reopen archived feedback.", 400, {
      status: "Use POST /api/v1/staff/feedback/:id/reopen to reopen archived feedback.",
    });
  }

  return executeFeedbackStatusTransition(user, feedbackId, {
    operation: "ADVANCE",
    targetStatus: status,
    note,
    requestId,
    auditRecorder,
  });
}

export async function archiveStaffFeedback(
  user,
  feedbackId,
  rawBody,
  { requestId, auditRecorder = recordAuditEvent } = {}
) {
  assertStatusTransitionRole(user, "ARCHIVE");

  const parsed = optionalNoteBodySchema.safeParse(rawBody ?? {});
  if (!parsed.success) {
    throw new AppError(
      "Please correct the highlighted fields.",
      400,
      formatZodIssues(parsed.error, "note")
    );
  }

  return executeFeedbackStatusTransition(user, feedbackId, {
    operation: "ARCHIVE",
    note: parsed.data.note,
    requestId,
    auditRecorder,
  });
}

export async function reopenStaffFeedback(
  user,
  feedbackId,
  rawBody,
  { requestId, auditRecorder = recordAuditEvent } = {}
) {
  assertStatusTransitionRole(user, "REOPEN");

  const parsed = optionalNoteBodySchema.safeParse(rawBody ?? {});
  if (!parsed.success) {
    throw new AppError(
      "Please correct the highlighted fields.",
      400,
      formatZodIssues(parsed.error, "note")
    );
  }

  return executeFeedbackStatusTransition(user, feedbackId, {
    operation: "REOPEN",
    note: parsed.data.note,
    requestId,
    auditRecorder,
  });
}
