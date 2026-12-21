import { z } from "zod";
import prisma from "../db/prisma.js";
import { AppError } from "../utils/app-error.js";
import { logger } from "../utils/logger.js";
import { isTerminalComplaintStatus } from "../utils/tracking-token.js";
import {
  AUDIT_ACTIONS,
  AUDIT_ENTITY_TYPES,
  buildStaffActor,
  recordAuditEvent,
} from "./audit.service.js";
import { evaluateComplaintAssignmentState } from "./staff-complaint.service.js";

const FULL_ACCESS_ROLES = Object.freeze(new Set(["MANAGEMENT", "FRONT_DESK"]));

const DEFAULT_PAGE_LIMIT = 50;
const MAX_PAGE_LIMIT = 100;

const MESSAGE_DB_SELECT = Object.freeze({
  id: true,
  complaintId: true,
  assignmentId: true,
  authorAccountId: true,
  authorRole: true,
  authorDepartmentKey: true,
  authorLabel: true,
  body: true,
  createdAt: true,
});

const createMessageSchema = z
  .object({
    body: z
      .string({ error: "Message body is required." })
      .trim()
      .min(1, "Message cannot be empty.")
      .max(2000, "Message must be 2000 characters or fewer."),
    clientRequestId: z
      .string({ error: "clientRequestId is required." })
      .trim()
      .min(4, "clientRequestId must be at least 4 characters.")
      .max(120, "clientRequestId must be 120 characters or fewer."),
  })
  .strict();

const listQuerySchema = z
  .object({
    after: z.string().trim().min(1).max(512).optional(),
    before: z.string().trim().min(1).max(512).optional(),
    limit: z
      .preprocess((val) => {
        if (val === undefined || val === null || val === "") return DEFAULT_PAGE_LIMIT;
        if (typeof val === "number") return val;
        if (typeof val === "string" && /^\d+$/.test(val.trim())) return Number(val.trim());
        return val;
      }, z.number({ error: "limit must be a positive integer." }).int("limit must be a whole number.").min(1, "limit must be at least 1.").max(MAX_PAGE_LIMIT, `limit must be ${MAX_PAGE_LIMIT} or fewer.`))
      .optional(),
  })
  .strict();

const cursorPayloadSchema = z
  .object({
    t: z.string().min(1),
    id: z.string().min(1).max(128),
  })
  .strict();

function assertMessageRole(user) {
  if (user && FULL_ACCESS_ROLES.has(user.role)) {
    return "FULL";
  }
  if (
    user?.role === "DEPARTMENT" &&
    Boolean(user.departmentKey) &&
    user.department?.isActive !== false
  ) {
    return "DEPARTMENT";
  }
  throw new AppError("You do not have permission to access complaint messages.", 403);
}

function assertValidAssignmentState(complaint) {
  const check = evaluateComplaintAssignmentState(complaint, complaint.assignments || []);
  if (!check.ok) {
    logger.error("complaint_assignment_invariant_violation", {
      complaintId: complaint.id,
      status: complaint.status,
      departmentKey: complaint.departmentKey,
      code: check.code,
    });
    throw new AppError(
      "Complaint assignment state is inconsistent and requires remediation.",
      409
    );
  }
  return check;
}

function encodeCursor(message) {
  const payload = {
    t: message.createdAt instanceof Date ? message.createdAt.toISOString() : String(message.createdAt),
    id: message.id,
  };
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
}

function decodeCursor(rawCursor) {
  let decoded;
  try {
    const json = Buffer.from(rawCursor, "base64url").toString("utf8");
    // Ensure canonical base64url encoding without garbage input
    if (Buffer.from(json, "utf8").toString("base64url") !== rawCursor) {
      throw new Error("non-canonical");
    }
    decoded = JSON.parse(json);
  } catch {
    throw new AppError("Invalid pagination cursor.", 400);
  }

  const parsed = cursorPayloadSchema.safeParse(decoded);
  if (!parsed.success) {
    throw new AppError("Invalid pagination cursor.", 400);
  }

  const timestamp = Date.parse(parsed.data.t);
  if (Number.isNaN(timestamp)) {
    throw new AppError("Invalid pagination cursor.", 400);
  }

  return {
    createdAt: new Date(timestamp),
    id: parsed.data.id,
  };
}

function formatMessage(row, viewerAccountId) {
  return {
    id: row.id,
    complaintId: row.complaintId,
    assignmentId: row.assignmentId ?? null,
    authorRole: row.authorRole,
    authorDepartmentKey: row.authorDepartmentKey ?? null,
    authorLabel: row.authorLabel,
    body: row.body,
    createdAt: row.createdAt,
    isOwnAccount: row.authorAccountId === viewerAccountId,
  };
}

function formatValidationErrors(zodError, fallbackField = "body") {
  const errors = {};
  for (const issue of zodError.issues) {
    const field = issue.path[0] ? String(issue.path[0]) : fallbackField;
    if (!errors[field]) errors[field] = issue.message;
  }
  return errors;
}

function isDuplicateClientRequestError(error) {
  if (error?.code !== "P2002") return false;
  const driverFields = error?.meta?.driverAdapterError?.cause?.constraint?.fields;
  if (Array.isArray(driverFields) && driverFields.includes("clientRequestId")) return true;
  if (Array.isArray(error?.meta?.target) && error.meta.target.includes("clientRequestId")) {
    return true;
  }
  return String(error?.message || "").includes("clientRequestId");
}

function pickFinalClosedAssignment(assignments = []) {
  const ended = assignments.filter((a) => a.endedAt !== null && a.endedAt !== undefined);
  if (ended.length === 0) return null;
  ended.sort((a, b) => {
    const endDiff = new Date(b.endedAt).getTime() - new Date(a.endedAt).getTime();
    if (endDiff !== 0) return endDiff;
    return new Date(b.assignedAt).getTime() - new Date(a.assignedAt).getTime();
  });
  return ended[0];
}

export async function listComplaintMessages(user, complaintId, rawQuery = {}) {
  const scope = assertMessageRole(user);

  const parsedQuery = listQuerySchema.safeParse(rawQuery ?? {});
  if (!parsedQuery.success) {
    throw new AppError(
      "Invalid message query parameters.",
      400,
      formatValidationErrors(parsedQuery.error, "query")
    );
  }

  const { after, before } = parsedQuery.data;
  const limit = parsedQuery.data.limit ?? DEFAULT_PAGE_LIMIT;

  if (after && before) {
    throw new AppError("Cannot supply both 'after' and 'before' cursors.", 400);
  }

  const afterCursor = after ? decodeCursor(after) : null;
  const beforeCursor = before ? decodeCursor(before) : null;

  let baseWhere;
  let permissions;

  if (scope === "DEPARTMENT") {
    // Check ownership BEFORE invariant validation to avoid leaking existence/state of other departments' records
    const complaint = await prisma.complaint.findFirst({
      where: {
        id: complaintId,
        departmentKey: user.departmentKey,
      },
      include: {
        assignments: { orderBy: { assignedAt: "asc" } },
      },
    });

    if (!complaint || complaint.status === "REJECTED") {
      throw new AppError("Complaint not found.", 404);
    }

    const assignmentState = assertValidAssignmentState(complaint);

    if (assignmentState.mode === "V2_ACTIVE") {
      if (assignmentState.activeAssignment.toDepartmentKey !== user.departmentKey) {
        throw new AppError("Complaint not found.", 404);
      }
      baseWhere = {
        complaintId: complaint.id,
        assignmentId: assignmentState.activeAssignment.id,
      };
      permissions = {
        canPost: !isTerminalComplaintStatus(complaint.status),
        readOnlyReason: isTerminalComplaintStatus(complaint.status) ? "COMPLAINT_CLOSED" : null,
      };
    } else if (complaint.status === "CLOSED" && assignmentState.mode === "V2_CLOSED") {
      // Phase S3B Option A: final closed assignment department retains read-only access to its own period
      const finalAssignment = pickFinalClosedAssignment(complaint.assignments);
      if (!finalAssignment || finalAssignment.toDepartmentKey !== user.departmentKey) {
        throw new AppError("Complaint not found.", 404);
      }
      baseWhere = {
        complaintId: complaint.id,
        assignmentId: finalAssignment.id,
      };
      permissions = {
        canPost: false,
        readOnlyReason: "COMPLAINT_CLOSED",
      };
    } else {
      // Legacy complaint without assignment history: fail-closed (never expose null-period messages)
      return {
        data: [],
        pageInfo: {
          hasMore: false,
          nextCursor: null,
          prevCursor: null,
          limit,
        },
        permissions: {
          canPost: false,
          readOnlyReason: "LEGACY_NO_ASSIGNMENT_PERIOD",
        },
      };
    }
  } else {
    const complaint = await prisma.complaint.findUnique({
      where: { id: complaintId },
      include: {
        assignments: { orderBy: { assignedAt: "asc" } },
      },
    });

    if (!complaint) {
      throw new AppError("Complaint not found.", 404);
    }

    assertValidAssignmentState(complaint);

    baseWhere = { complaintId: complaint.id };
    permissions = {
      canPost: true,
      readOnlyReason: null,
    };
  }

  if (afterCursor) {
    const rows = await prisma.complaintMessage.findMany({
      where: {
        AND: [
          baseWhere,
          {
            OR: [
              { createdAt: { gt: afterCursor.createdAt } },
              { createdAt: afterCursor.createdAt, id: { gt: afterCursor.id } },
            ],
          },
        ],
      },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: limit + 1,
      select: MESSAGE_DB_SELECT,
    });

    const hasMore = rows.length > limit;
    const ordered = rows.slice(0, limit);
    return {
      data: ordered.map((row) => formatMessage(row, user.id)),
      pageInfo: {
        hasMore,
        nextCursor: ordered.length > 0 ? encodeCursor(ordered[ordered.length - 1]) : after,
        prevCursor: ordered.length > 0 ? encodeCursor(ordered[0]) : null,
        limit,
      },
      permissions,
    };
  }

  if (beforeCursor) {
    const rows = await prisma.complaintMessage.findMany({
      where: {
        AND: [
          baseWhere,
          {
            OR: [
              { createdAt: { lt: beforeCursor.createdAt } },
              { createdAt: beforeCursor.createdAt, id: { lt: beforeCursor.id } },
            ],
          },
        ],
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: limit + 1,
      select: MESSAGE_DB_SELECT,
    });

    const hasMore = rows.length > limit;
    const ordered = rows.slice(0, limit).reverse();
    return {
      data: ordered.map((row) => formatMessage(row, user.id)),
      pageInfo: {
        hasMore,
        nextCursor: ordered.length > 0 ? encodeCursor(ordered[ordered.length - 1]) : null,
        prevCursor: hasMore && ordered.length > 0 ? encodeCursor(ordered[0]) : null,
        limit,
      },
      permissions,
    };
  }

  // Initial load: latest `limit` messages returned in chronological ascending order
  const rows = await prisma.complaintMessage.findMany({
    where: baseWhere,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: limit + 1,
    select: MESSAGE_DB_SELECT,
  });

  const hasMore = rows.length > limit;
  const ordered = rows.slice(0, limit).reverse();
  return {
    data: ordered.map((row) => formatMessage(row, user.id)),
    pageInfo: {
      hasMore,
      nextCursor: ordered.length > 0 ? encodeCursor(ordered[ordered.length - 1]) : null,
      prevCursor: hasMore && ordered.length > 0 ? encodeCursor(ordered[0]) : null,
      limit,
    },
    permissions,
  };
}

function resolveReplayOutcome(existing, complaintId, body, viewerAccountId) {
  if (existing.complaintId !== complaintId) {
    throw new AppError(
      "This clientRequestId has already been used for another complaint.",
      409
    );
  }
  if (existing.body !== body) {
    throw new AppError(
      "This clientRequestId has already been used with a different message body.",
      409
    );
  }
  return {
    message: formatMessage(existing, viewerAccountId),
    duplicate: true,
  };
}

export async function createComplaintMessage(
  user,
  complaintId,
  rawBody,
  { requestId, auditRecorder = recordAuditEvent } = {}
) {
  const scope = assertMessageRole(user);

  const parsed = createMessageSchema.safeParse(rawBody ?? {});
  if (!parsed.success) {
    throw new AppError(
      "Please correct the highlighted fields.",
      400,
      formatValidationErrors(parsed.error, "body")
    );
  }

  const { body, clientRequestId } = parsed.data;

  let txResult;
  try {
    txResult = await prisma.$transaction(async (tx) => {
      // Lock Complaint row to serialize message creation against reassignment/closure transitions
      const lockedRows = await tx.$queryRaw`
        SELECT "id" FROM "Complaint" WHERE "id" = ${complaintId} FOR UPDATE
      `;
      if (!Array.isArray(lockedRows) || lockedRows.length === 0) {
        throw new AppError("Complaint not found.", 404);
      }

      const complaint = await tx.complaint.findUnique({
        where: { id: complaintId },
        include: {
          assignments: { orderBy: { assignedAt: "asc" } },
        },
      });
      if (!complaint) {
        throw new AppError("Complaint not found.", 404);
      }

      // Authorize role & assignment period BEFORE checking idempotent replay
      let targetAssignmentId;
      let authorDepartmentKey;

      if (scope === "DEPARTMENT") {
        if (complaint.departmentKey !== user.departmentKey || complaint.status === "REJECTED") {
          throw new AppError("Complaint not found.", 404);
        }

        const assignmentState = assertValidAssignmentState(complaint);

        if (isTerminalComplaintStatus(complaint.status)) {
          throw new AppError(
            "Departments cannot post messages on closed or rejected complaints.",
            400
          );
        }

        if (
          assignmentState.mode !== "V2_ACTIVE" ||
          assignmentState.activeAssignment.toDepartmentKey !== user.departmentKey
        ) {
          throw new AppError(
            "Complaint has no active assignment period; Management must reassign before department messaging is enabled.",
            409
          );
        }

        targetAssignmentId = assignmentState.activeAssignment.id;
        authorDepartmentKey = user.departmentKey;
      } else {
        const assignmentState = assertValidAssignmentState(complaint);
        targetAssignmentId =
          assignmentState.mode === "V2_ACTIVE" ? assignmentState.activeAssignment.id : null;
        authorDepartmentKey = null;
      }

      const existing = await tx.complaintMessage.findUnique({
        where: {
          authorAccountId_clientRequestId: {
            authorAccountId: user.id,
            clientRequestId,
          },
        },
        select: MESSAGE_DB_SELECT,
      });

      if (existing) {
        return resolveReplayOutcome(existing, complaint.id, body, user.id);
      }

      const created = await tx.complaintMessage.create({
        data: {
          complaintId: complaint.id,
          assignmentId: targetAssignmentId,
          authorAccountId: user.id,
          authorRole: user.role,
          authorDepartmentKey,
          authorLabel: user.displayName,
          body,
          clientRequestId,
        },
        select: MESSAGE_DB_SELECT,
      });

      await auditRecorder(tx, {
        actor: buildStaffActor(user),
        action: AUDIT_ACTIONS.COMPLAINT_MESSAGE_ADDED,
        entityType: AUDIT_ENTITY_TYPES.COMPLAINT,
        entityId: complaint.id,
        metadata: {
          reference: complaint.reference,
          messageId: created.id,
          assignmentId: targetAssignmentId,
          complaintStatus: complaint.status,
          bodyLength: body.length,
        },
        requestId,
      });

      return {
        message: formatMessage(created, user.id),
        duplicate: false,
      };
    });
  } catch (error) {
    if (isDuplicateClientRequestError(error)) {
      const existing = await prisma.complaintMessage.findUnique({
        where: {
          authorAccountId_clientRequestId: {
            authorAccountId: user.id,
            clientRequestId,
          },
        },
        select: MESSAGE_DB_SELECT,
      });
      if (existing) {
        return resolveReplayOutcome(existing, complaintId, body, user.id);
      }
    }
    throw error;
  }

  if (!txResult.duplicate) {
    logger.info("complaint_message_added", {
      requestId,
      complaintId,
      messageId: txResult.message.id,
      actorRole: user.role,
      assignmentId: txResult.message.assignmentId,
    });
  }

  return txResult;
}
