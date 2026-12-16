import { z } from "zod";
import prisma from "../db/prisma.js";
import {
  getCategoryLabel,
  resolveDepartmentRecipients,
  resolveManagementRecipients,
} from "../config/complaint-routing.js";
import { AppError } from "../utils/app-error.js";
import { triggerWorkerCycle } from "../workers/notification.worker.js";
import { logger } from "../utils/logger.js";
import {
  buildTrackingUrl,
  computeTerminalTokenExpiry,
  generateTrackingToken,
  isTerminalComplaintStatus,
} from "../utils/tracking-token.js";
import {
  AUDIT_ACTIONS,
  AUDIT_ENTITY_TYPES,
  buildStaffActor,
  recordAuditEvent,
} from "./audit.service.js";

const ALLOWED_TRANSITIONS = Object.freeze({
  SUBMITTED: ["IN_PROGRESS"],
  IN_PROGRESS: ["RESOLVED"],
  RESOLVED: ["CLOSED"],
  CLOSED: [],
});

const statusUpdateSchema = z.object({
  status: z.enum(["SUBMITTED", "IN_PROGRESS", "RESOLVED", "CLOSED"]),
  resolutionSummary: z
    .string()
    .trim()
    .min(5, "Resolution summary must be at least 5 characters.")
    .max(2000, "Resolution summary must be 2000 characters or fewer.")
    .optional(),
  note: z.string().trim().max(500).optional(),
});

const progressUpdateSchema = z.object({
  message: z
    .string({ error: "Progress update message is required." })
    .trim()
    .min(5, "Update message must be at least 5 characters.")
    .max(1500, "Update message must be 1500 characters or fewer."),
});

/**
 * Validate the 5-case legacy vs. v2 assignment invariant.
 * Never silently falls back to legacy behaviour for inconsistent v2 records.
 */
export function evaluateComplaintAssignmentState(complaint, assignments = []) {
  const list = Array.isArray(assignments) ? assignments : [];
  const activeAssignments = list.filter((a) => a.endedAt === null || a.endedAt === undefined);

  if (activeAssignments.length > 1) {
    return { ok: false, code: "MULTIPLE_ACTIVE_ASSIGNMENTS" };
  }

  const active = activeAssignments[0] || null;

  // Case 4: Active assignment department mismatches Complaint.departmentKey
  if (active && active.toDepartmentKey !== complaint.departmentKey) {
    return { ok: false, code: "ASSIGNMENT_DEPARTMENT_MISMATCH" };
  }

  // Case 5: Closed complaint with historical assignments and no active assignment
  if (complaint.status === "CLOSED") {
    if (active) {
      return { ok: false, code: "CLOSED_COMPLAINT_WITH_ACTIVE_ASSIGNMENT" };
    }
    return { ok: true, mode: list.length === 0 ? "LEGACY" : "V2_CLOSED" };
  }

  if (complaint.status === "SUBMITTED" || complaint.status === "REJECTED") {
    if (active) {
      return { ok: false, code: "UNASSIGNED_STATUS_WITH_ACTIVE_ASSIGNMENT" };
    }
    return { ok: true, mode: "UNASSIGNED" };
  }

  // Statuses requiring an assigned department: ASSIGNED, IN_PROGRESS, RESOLUTION_SUBMITTED, (legacy RESOLVED)
  if (!complaint.departmentKey) {
    return { ok: false, code: "MISSING_DEPARTMENT_KEY" };
  }

  // Case 2: Valid v2 active assignment
  if (active) {
    return { ok: true, mode: "V2_ACTIVE", activeAssignment: active };
  }

  // Case 1: Legacy pre-v2 complaint (IN_PROGRESS or legacy RESOLVED with 0 assignment rows)
  if (
    (complaint.status === "IN_PROGRESS" || complaint.status === "RESOLVED") &&
    list.length === 0
  ) {
    return { ok: true, mode: "LEGACY" };
  }

  // Case 3: Inconsistent v2 record (ASSIGNED / RESOLUTION_SUBMITTED without active assignment,
  // or IN_PROGRESS that has historical assignments yet 0 active assignments)
  return { ok: false, code: "MISSING_ACTIVE_ASSIGNMENT" };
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

const FULL_READ_ROLES = Object.freeze(new Set(["MANAGEMENT", "FRONT_DESK"]));

const ALLOWED_STATUS_FILTERS = Object.freeze(
  new Set([
    "SUBMITTED",
    "ASSIGNED",
    "IN_PROGRESS",
    "RESOLUTION_SUBMITTED",
    "RESOLVED",
    "CLOSED",
    "REJECTED",
  ])
);

const FULL_STAFF_SUMMARY_SELECT = Object.freeze({
  id: true,
  reference: true,
  guestName: true,
  roomNumber: true,
  block: true,
  phone: true,
  email: true,
  category: true,
  suggestedDepartmentKey: true,
  departmentKey: true,
  subject: true,
  status: true,
  awaitingGuestCommunication: true,
  lastGuestCommunicationAt: true,
  escalationRequestedAt: true,
  escalationAcknowledgedAt: true,
  rejectedAt: true,
  resolvedAt: true,
  closedAt: true,
  createdAt: true,
  updatedAt: true,
});

const FULL_STAFF_DETAIL_SELECT = Object.freeze({
  ...FULL_STAFF_SUMMARY_SELECT,
  description: true,
  resolutionSummary: true,
  rejectionReason: true,
  escalationReason: true,
  escalationRequestedByAccountId: true,
  escalationAcknowledgedByAccountId: true,
  version: true,
  updates: {
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      authorRole: true,
      authorLabel: true,
      visibility: true,
      kind: true,
      message: true,
      createdAt: true,
    },
  },
  statusHistory: {
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      fromStatus: true,
      toStatus: true,
      changedByRole: true,
      changedByLabel: true,
      note: true,
      createdAt: true,
    },
  },
  assignments: {
    orderBy: { assignedAt: "asc" },
    select: {
      id: true,
      fromDepartmentKey: true,
      toDepartmentKey: true,
      assignedByLabel: true,
      reason: true,
      assignedAt: true,
      endedAt: true,
    },
  },
  resolutions: {
    orderBy: { submittedAt: "asc" },
    select: {
      id: true,
      summary: true,
      submittedByLabel: true,
      submittedAt: true,
      status: true,
      reviewedByLabel: true,
      reviewNote: true,
      reviewedAt: true,
    },
  },
  communications: {
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      sentByRole: true,
      sentByLabel: true,
      toEmail: true,
      subject: true,
      bodyText: true,
      createdAt: true,
    },
  },
});

const DEPARTMENT_SUMMARY_SELECT = Object.freeze({
  id: true,
  reference: true,
  guestName: true,
  roomNumber: true,
  block: true,
  category: true,
  departmentKey: true,
  subject: true,
  status: true,
  createdAt: true,
  updatedAt: true,
});

function buildDepartmentDetailSelect(departmentKey) {
  return {
    ...DEPARTMENT_SUMMARY_SELECT,
    description: true,
    resolutionSummary: true,
    resolvedAt: true,
    closedAt: true,
    // Minimal fields required for assignment invariant validation; never serialized as full history
    assignments: {
      orderBy: { assignedAt: "asc" },
      select: {
        toDepartmentKey: true,
        assignedAt: true,
        endedAt: true,
      },
    },
    // Approved decision: DEPARTMENT sees only GUEST_VISIBLE updates + INTERNAL updates authored by own department
    updates: {
      where: {
        OR: [
          { visibility: "GUEST_VISIBLE" },
          {
            visibility: "INTERNAL",
            authorRole: "DEPARTMENT",
            authorAccount: {
              is: {
                departmentKey,
              },
            },
          },
        ],
      },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        authorRole: true,
        authorLabel: true,
        visibility: true,
        kind: true,
        message: true,
        createdAt: true,
      },
    },
    // Only resolutions submitted by the department itself
    resolutions: {
      where: {
        submittedBy: {
          is: {
            role: "DEPARTMENT",
            departmentKey,
          },
        },
      },
      orderBy: { submittedAt: "asc" },
      select: {
        id: true,
        summary: true,
        submittedByLabel: true,
        submittedAt: true,
        status: true,
        reviewedByLabel: true,
        reviewNote: true,
        reviewedAt: true,
      },
    },
  };
}

function assertComplaintReadRole(user) {
  if (user && FULL_READ_ROLES.has(user.role)) {
    return "FULL";
  }
  if (
    user?.role === "DEPARTMENT" &&
    Boolean(user.departmentKey) &&
    user.department?.isActive !== false
  ) {
    return "DEPARTMENT";
  }
  throw new AppError("You do not have permission to access complaints.", 403);
}

function assertDepartmentAccess(user, complaint) {
  if (user?.role === "MANAGEMENT") return;
  if (
    user?.role === "DEPARTMENT" &&
    Boolean(user.departmentKey) &&
    user.department?.isActive !== false &&
    Boolean(complaint.departmentKey) &&
    user.departmentKey === complaint.departmentKey
  ) {
    return;
  }
  throw new AppError("You do not have permission to access this complaint.", 403);
}

function formatFullStaffComplaintSummary(complaint) {
  return {
    id: complaint.id,
    reference: complaint.reference,
    guestName: complaint.guestName,
    roomNumber: complaint.roomNumber,
    block: complaint.block,
    phone: complaint.phone,
    email: complaint.email,
    category: complaint.category,
    categoryLabel: getCategoryLabel(complaint.category),
    suggestedDepartmentKey: complaint.suggestedDepartmentKey,
    departmentKey: complaint.departmentKey,
    subject: complaint.subject,
    status: complaint.status,
    awaitingGuestCommunication: complaint.awaitingGuestCommunication,
    lastGuestCommunicationAt: complaint.lastGuestCommunicationAt,
    escalationRequestedAt: complaint.escalationRequestedAt,
    escalationAcknowledgedAt: complaint.escalationAcknowledgedAt,
    rejectedAt: complaint.rejectedAt,
    resolvedAt: complaint.resolvedAt,
    closedAt: complaint.closedAt,
    createdAt: complaint.createdAt,
    updatedAt: complaint.updatedAt,
  };
}

function formatFullStaffComplaintDetail(complaint) {
  return {
    ...formatFullStaffComplaintSummary(complaint),
    description: complaint.description,
    resolutionSummary: complaint.resolutionSummary,
    rejectionReason: complaint.rejectionReason,
    escalationReason: complaint.escalationReason,
    escalationRequestedByAccountId: complaint.escalationRequestedByAccountId,
    escalationAcknowledgedByAccountId: complaint.escalationAcknowledgedByAccountId,
    version: complaint.version,
    updates: complaint.updates || [],
    statusHistory: complaint.statusHistory || [],
    assignments: complaint.assignments || [],
    resolutions: complaint.resolutions || [],
    communications: complaint.communications || [],
  };
}

function formatDepartmentComplaintSummary(complaint) {
  return {
    id: complaint.id,
    reference: complaint.reference,
    guestName: complaint.guestName,
    roomNumber: complaint.roomNumber,
    block: complaint.block,
    category: complaint.category,
    categoryLabel: getCategoryLabel(complaint.category),
    departmentKey: complaint.departmentKey,
    subject: complaint.subject,
    status: complaint.status,
    createdAt: complaint.createdAt,
    updatedAt: complaint.updatedAt,
  };
}

function formatDepartmentComplaintDetail(complaint, assignmentState) {
  const activeAssignment =
    assignmentState?.activeAssignment ||
    (complaint.assignments || []).find((a) => a.endedAt === null || a.endedAt === undefined) ||
    null;

  return {
    ...formatDepartmentComplaintSummary(complaint),
    description: complaint.description,
    resolutionSummary: complaint.resolutionSummary,
    resolvedAt: complaint.resolvedAt,
    closedAt: complaint.closedAt,
    currentAssignment: activeAssignment
      ? {
          departmentKey: activeAssignment.toDepartmentKey,
          assignedAt: activeAssignment.assignedAt,
        }
      : null,
    updates: complaint.updates || [],
    resolutions: complaint.resolutions || [],
  };
}

export async function listStaffComplaints(user, query = {}) {
  const scope = assertComplaintReadRole(user);
  const where = {};

  if (scope === "DEPARTMENT") {
    where.departmentKey = user.departmentKey;
  } else if (query.departmentKey) {
    where.departmentKey = String(query.departmentKey).toUpperCase();
  }

  if (query.status && ALLOWED_STATUS_FILTERS.has(query.status)) {
    where.status = query.status;
  }

  if (scope === "DEPARTMENT") {
    const complaints = await prisma.complaint.findMany({
      where,
      select: DEPARTMENT_SUMMARY_SELECT,
      orderBy: { createdAt: "desc" },
    });
    return complaints.map(formatDepartmentComplaintSummary);
  }

  const complaints = await prisma.complaint.findMany({
    where,
    select: FULL_STAFF_SUMMARY_SELECT,
    orderBy: { createdAt: "desc" },
  });

  return complaints.map(formatFullStaffComplaintSummary);
}

export async function getStaffComplaintById(user, complaintId) {
  const scope = assertComplaintReadRole(user);

  if (scope === "DEPARTMENT") {
    // Enforce current department ownership in the query so out-of-scope records return 404
    // and never trigger assignment-state invariant checks (409) before access verification.
    const complaint = await prisma.complaint.findFirst({
      where: {
        id: complaintId,
        departmentKey: user.departmentKey,
      },
      select: buildDepartmentDetailSelect(user.departmentKey),
    });

    if (!complaint) {
      throw new AppError("Complaint not found.", 404);
    }

    const assignmentState = assertValidAssignmentState(complaint);
    return formatDepartmentComplaintDetail(complaint, assignmentState);
  }

  const complaint = await prisma.complaint.findUnique({
    where: { id: complaintId },
    select: FULL_STAFF_DETAIL_SELECT,
  });

  if (!complaint) {
    throw new AppError("Complaint not found.", 404);
  }

  assertValidAssignmentState(complaint);
  return formatFullStaffComplaintDetail(complaint);
}

export async function updateComplaintStatus(user, complaintId, rawBody) {
  const parsed = statusUpdateSchema.safeParse(rawBody ?? {});
  if (!parsed.success) {
    const errors = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0] ? String(issue.path[0]) : "status";
      if (!errors[field]) errors[field] = issue.message;
    }
    throw new AppError("Please correct the highlighted fields.", 400, errors);
  }

  const { status: nextStatus, resolutionSummary, note } = parsed.data;

  const existing = await prisma.complaint.findUnique({
    where: { id: complaintId },
    include: { assignments: { orderBy: { assignedAt: "asc" } } },
  });
  if (!existing) {
    throw new AppError("Complaint not found.", 404);
  }

  assertDepartmentAccess(user, existing);
  assertValidAssignmentState(existing);

  if (existing.status === nextStatus) {
    throw new AppError(`Complaint is already ${nextStatus}.`, 400);
  }

  const allowed = ALLOWED_TRANSITIONS[existing.status] || [];
  if (!allowed.includes(nextStatus)) {
    throw new AppError(
      `Invalid status transition from ${existing.status} to ${nextStatus}.`,
      400
    );
  }

  if (nextStatus === "CLOSED" && user.role !== "MANAGEMENT") {
    throw new AppError("Only management can close a resolved complaint.", 403);
  }

  if (nextStatus === "RESOLVED" && !resolutionSummary) {
    throw new AppError("Please provide a resolution summary.", 400, {
      resolutionSummary: "Resolution summary is required when marking a complaint resolved.",
    });
  }

  const now = new Date();
  const notificationType =
    nextStatus === "RESOLVED"
      ? "GUEST_RESOLVED"
      : nextStatus === "CLOSED"
        ? "GUEST_CLOSED"
        : "GUEST_STATUS_UPDATE";

  const updated = await prisma.$transaction(async (tx) => {
    const complaint = await tx.complaint.update({
      where: { id: existing.id },
      data: {
        status: nextStatus,
        ...(nextStatus === "RESOLVED" ? { resolutionSummary, resolvedAt: now } : {}),
        ...(nextStatus === "CLOSED"
          ? { closedAt: now, trackingTokenExpiresAt: computeTerminalTokenExpiry(now) }
          : {}),
      },
      include: {
        updates: { orderBy: { createdAt: "asc" } },
        statusHistory: { orderBy: { createdAt: "asc" } },
      },
    });

    await tx.complaintStatusHistory.create({
      data: {
        complaintId: existing.id,
        actorAccountId: user.id,
        fromStatus: existing.status,
        toStatus: nextStatus,
        changedByRole: user.role,
        changedByLabel: user.displayName,
        note: note || (nextStatus === "RESOLVED" ? resolutionSummary : null),
      },
    });

    if (existing.email) {
      await tx.notification.create({
        data: {
          complaintId: existing.id,
          type: notificationType,
          toEmail: existing.email,
          ccEmails: [],
          payload: {
            fromStatus: existing.status,
            toStatus: nextStatus,
            resolutionSummary: nextStatus === "RESOLVED" ? resolutionSummary : existing.resolutionSummary,
            changedByLabel: user.displayName,
          },
          status: "PENDING",
          attempts: 0,
        },
      });
    }

    const detailSelect =
      user.role === "DEPARTMENT"
        ? buildDepartmentDetailSelect(user.departmentKey)
        : FULL_STAFF_DETAIL_SELECT;

    return tx.complaint.findUnique({
      where: { id: complaint.id },
      select: detailSelect,
    });
  });

  logger.info("complaint_status_updated", {
    reference: updated.reference,
    fromStatus: existing.status,
    toStatus: nextStatus,
    actorRole: user.role,
  });

  try {
    triggerWorkerCycle();
  } catch {
    // Non-blocking
  }

  return user.role === "DEPARTMENT"
    ? formatDepartmentComplaintDetail(updated)
    : formatFullStaffComplaintDetail(updated);
}

export async function addComplaintProgressUpdate(user, complaintId, rawBody) {
  const parsed = progressUpdateSchema.safeParse(rawBody ?? {});
  if (!parsed.success) {
    const errors = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0] ? String(issue.path[0]) : "message";
      if (!errors[field]) errors[field] = issue.message;
    }
    throw new AppError("Please correct the highlighted fields.", 400, errors);
  }

  const existing = await prisma.complaint.findUnique({
    where: { id: complaintId },
    include: { assignments: { orderBy: { assignedAt: "asc" } } },
  });
  if (!existing) {
    throw new AppError("Complaint not found.", 404);
  }

  assertDepartmentAccess(user, existing);
  assertValidAssignmentState(existing);

  if (existing.status === "CLOSED") {
    throw new AppError("Cannot add updates to a closed complaint.", 400);
  }

  const updateRecord = await prisma.$transaction(async (tx) => {
    const created = await tx.complaintUpdate.create({
      data: {
        complaintId: existing.id,
        authorAccountId: user.id,
        authorRole: user.role,
        authorLabel: user.displayName,
        visibility: "GUEST_VISIBLE",
        message: parsed.data.message,
      },
    });

    if (existing.email) {
      await tx.notification.create({
        data: {
          complaintId: existing.id,
          type: "GUEST_PROGRESS_UPDATE",
          toEmail: existing.email,
          ccEmails: [],
          payload: {
            authorLabel: user.displayName,
            message: parsed.data.message,
          },
          status: "PENDING",
          attempts: 0,
        },
      });
    }

    return created;
  });

  logger.info("complaint_progress_update_added", {
    reference: existing.reference,
    actorRole: user.role,
  });

  try {
    triggerWorkerCycle();
  } catch {
    // Non-blocking
  }

  return updateRecord;
}

function assertTrackingTokenManager(user) {
  if (user?.role === "MANAGEMENT" || user?.role === "FRONT_DESK") return;
  throw new AppError("You do not have permission to manage tracking tokens.", 403);
}

export async function revokeComplaintTrackingToken(user, complaintId, { requestId } = {}) {
  assertTrackingTokenManager(user);

  const existing = await prisma.complaint.findUnique({ where: { id: complaintId } });
  if (!existing) {
    throw new AppError("Complaint not found.", 404);
  }

  const now = new Date();
  const updated = await prisma.$transaction(async (tx) => {
    const complaint = await tx.complaint.update({
      where: { id: existing.id },
      data: { trackingTokenRevokedAt: now },
      select: {
        id: true,
        reference: true,
        trackingTokenRevokedAt: true,
      },
    });

    await recordAuditEvent(tx, {
      actor: buildStaffActor(user),
      action: AUDIT_ACTIONS.TRACKING_TOKEN_REVOKED,
      entityType: AUDIT_ENTITY_TYPES.COMPLAINT,
      entityId: existing.id,
      metadata: {
        complaintId: existing.id,
        status: existing.status,
        revokedAt: now.toISOString(),
      },
      requestId,
    });

    return complaint;
  });

  logger.info("complaint_tracking_token_revoked", {
    requestId,
    reference: updated.reference,
    actorRole: user.role,
  });

  return {
    complaintId: updated.id,
    reference: updated.reference,
    trackingTokenRevokedAt: updated.trackingTokenRevokedAt,
  };
}

export async function regenerateComplaintTrackingToken(user, complaintId, { requestId } = {}) {
  assertTrackingTokenManager(user);

  const existing = await prisma.complaint.findUnique({ where: { id: complaintId } });
  if (!existing) {
    throw new AppError("Complaint not found.", 404);
  }

  const now = new Date();
  const terminal = isTerminalComplaintStatus(existing.status);
  const { token, tokenHash, expiresAt } = generateTrackingToken({ terminal, now });

  const updated = await prisma.$transaction(async (tx) => {
    const complaint = await tx.complaint.update({
      where: { id: existing.id },
      data: {
        trackingTokenHash: tokenHash,
        trackingTokenRevokedAt: null,
        trackingTokenExpiresAt: expiresAt,
      },
      select: {
        id: true,
        reference: true,
        trackingTokenExpiresAt: true,
      },
    });

    await recordAuditEvent(tx, {
      actor: buildStaffActor(user),
      action: AUDIT_ACTIONS.TRACKING_TOKEN_REGENERATED,
      entityType: AUDIT_ENTITY_TYPES.COMPLAINT,
      entityId: existing.id,
      metadata: {
        complaintId: existing.id,
        status: existing.status,
        hasExpiry: expiresAt !== null,
        regeneratedAt: now.toISOString(),
      },
      requestId,
    });

    return complaint;
  });

  logger.info("complaint_tracking_token_regenerated", {
    requestId,
    reference: updated.reference,
    actorRole: user.role,
  });

  return {
    complaintId: updated.id,
    reference: updated.reference,
    trackingToken: token,
    trackingUrl: buildTrackingUrl(token),
    trackingTokenExpiresAt: updated.trackingTokenExpiresAt,
  };
}

const assignComplaintSchema = z.object({
  departmentKey: z
    .string({ error: "Target department is required." })
    .trim()
    .min(1, "Target department is required."),
  note: z.string().trim().max(1000).optional(),
  reason: z.string().trim().max(1000).optional(),
});

const reassignComplaintSchema = z.object({
  departmentKey: z
    .string({ error: "Target department is required." })
    .trim()
    .min(1, "Target department is required."),
  reason: z
    .string({ error: "Reassignment reason is required." })
    .trim()
    .min(1, "Reassignment reason is required.")
    .max(1000, "Reassignment reason must be 1000 characters or fewer."),
});

const rejectComplaintSchema = z.object({
  reason: z
    .string({ error: "Rejection reason is required." })
    .trim()
    .min(1, "Rejection reason is required.")
    .max(1000, "Rejection reason must be 1000 characters or fewer."),
});

function assertManagementRole(user) {
  if (user?.role === "MANAGEMENT") return;
  throw new AppError("Only management can perform this action.", 403);
}

function parseBodyOrThrow(schema, rawBody, fallbackField) {
  const parsed = schema.safeParse(rawBody ?? {});
  if (!parsed.success) {
    const errors = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0] ? String(issue.path[0]) : fallbackField;
      if (!errors[field]) errors[field] = issue.message;
    }
    throw new AppError("Please correct the highlighted fields.", 400, errors);
  }
  return parsed.data;
}

async function lockAndLoadComplaintForManagementMutation(tx, complaintId) {
  const locked = await tx.$queryRaw`
    SELECT "id"
    FROM "Complaint"
    WHERE "id" = ${complaintId}
    FOR UPDATE
  `;

  if (!locked || locked.length === 0) {
    throw new AppError("Complaint not found.", 404);
  }

  const complaint = await tx.complaint.findUnique({
    where: { id: complaintId },
    include: {
      assignments: { orderBy: { assignedAt: "asc" } },
      resolutions: {
        where: { status: "PENDING" },
        select: {
          id: true,
          summary: true,
          submittedByAccountId: true,
          submittedByLabel: true,
          status: true,
        },
      },
    },
  });

  if (!complaint) {
    throw new AppError("Complaint not found.", 404);
  }

  const assignmentState = assertValidAssignmentState(complaint);
  return { complaint, assignmentState };
}

async function resolveAssignableCanonicalDepartment(tx, rawDepartmentKey) {
  const normalizedKey = String(rawDepartmentKey || "").trim().toUpperCase();
  if (!normalizedKey || normalizedKey === "FRONT_DESK") {
    throw new AppError("Please select an active, assignable operational department.", 400, {
      departmentKey: "Selected department is not assignable.",
    });
  }

  const department = await tx.department.findUnique({
    where: { key: normalizedKey },
    select: {
      key: true,
      name: true,
      isActive: true,
      isAssignable: true,
      isLegacy: true,
    },
  });

  if (!department || !department.isActive || !department.isAssignable || department.isLegacy) {
    throw new AppError("Please select an active, assignable operational department.", 400, {
      departmentKey: "Selected department is invalid, inactive, legacy, or not assignable.",
    });
  }

  let recipients;
  try {
    recipients = resolveDepartmentRecipients(department.key);
  } catch {
    throw new AppError("Selected department notification routing is not configured.", 400, {
      departmentKey: "Selected department is not an assignable canonical department.",
    });
  }

  return { department, recipients };
}

export async function assignComplaintToDepartment(
  user,
  complaintId,
  rawBody,
  {
    requestId,
    auditRecorder = recordAuditEvent,
    notificationCreator = (tx, data) => tx.notification.create({ data }),
  } = {}
) {
  assertManagementRole(user);
  const input = parseBodyOrThrow(assignComplaintSchema, rawBody, "departmentKey");
  const optionalNote = (input.reason || input.note || "").trim() || null;

  const now = new Date();
  const updated = await prisma.$transaction(async (tx) => {
    const { complaint: existing } = await lockAndLoadComplaintForManagementMutation(tx, complaintId);

    if (existing.status !== "SUBMITTED" || existing.departmentKey !== null) {
      throw new AppError("Only unassigned SUBMITTED complaints can be assigned.", 409);
    }

    const { department, recipients } = await resolveAssignableCanonicalDepartment(
      tx,
      input.departmentKey
    );

    const nextVersion = existing.version + 1;
    const updateResult = await tx.complaint.updateMany({
      where: {
        id: existing.id,
        version: existing.version,
        status: "SUBMITTED",
        departmentKey: null,
      },
      data: {
        departmentKey: department.key,
        status: "ASSIGNED",
        version: { increment: 1 },
      },
    });

    if (updateResult.count !== 1) {
      throw new AppError("Complaint was modified concurrently. Please retry.", 409);
    }

    await tx.complaintAssignment.create({
      data: {
        complaintId: existing.id,
        fromDepartmentKey: null,
        toDepartmentKey: department.key,
        assignedByAccountId: user.id,
        assignedByLabel: user.displayName,
        reason: optionalNote,
        assignedAt: now,
        endedAt: null,
      },
    });

    await tx.complaintStatusHistory.create({
      data: {
        complaintId: existing.id,
        actorAccountId: user.id,
        fromStatus: "SUBMITTED",
        toStatus: "ASSIGNED",
        changedByRole: user.role,
        changedByLabel: user.displayName,
        note: optionalNote || `Assigned to ${department.name}.`,
      },
    });

    await auditRecorder(tx, {
      actor: buildStaffActor(user),
      action: AUDIT_ACTIONS.COMPLAINT_ASSIGNED,
      entityType: AUDIT_ENTITY_TYPES.COMPLAINT,
      entityId: existing.id,
      metadata: {
        reference: existing.reference,
        fromStatus: "SUBMITTED",
        toStatus: "ASSIGNED",
        departmentKey: department.key,
        version: nextVersion,
      },
      requestId,
    });

    await notificationCreator(tx, {
      complaintId: existing.id,
      type: "INTERNAL_COMPLAINT_ASSIGNED",
      toEmail: recipients.to,
      ccEmails: recipients.cc,
      payload: {
        departmentKey: department.key,
        assignedByLabel: user.displayName,
        assignedAt: now.toISOString(),
        ...(optionalNote ? { reason: optionalNote } : {}),
        ...(requestId ? { requestId } : {}),
      },
      status: "PENDING",
      attempts: 0,
    });

    return tx.complaint.findUnique({
      where: { id: existing.id },
      select: FULL_STAFF_DETAIL_SELECT,
    });
  });

  logger.info("complaint_assigned", {
    requestId,
    reference: updated.reference,
    departmentKey: updated.departmentKey,
    actorRole: user.role,
  });

  try {
    triggerWorkerCycle();
  } catch {
    // Non-blocking after commit
  }

  return formatFullStaffComplaintDetail(updated);
}

export async function reassignComplaintToDepartment(
  user,
  complaintId,
  rawBody,
  {
    requestId,
    auditRecorder = recordAuditEvent,
    notificationCreator = (tx, data) => tx.notification.create({ data }),
  } = {}
) {
  assertManagementRole(user);
  const input = parseBodyOrThrow(reassignComplaintSchema, rawBody, "departmentKey");
  const reason = input.reason;

  const now = new Date();
  const updated = await prisma.$transaction(async (tx) => {
    const { complaint: existing, assignmentState } = await lockAndLoadComplaintForManagementMutation(
      tx,
      complaintId
    );

    if (existing.status === "RESOLUTION_SUBMITTED" || existing.resolutions.length > 0) {
      throw new AppError(
        "Cannot reassign a complaint while a proposed resolution is pending Management review.",
        409
      );
    }

    if (existing.status !== "ASSIGNED" && existing.status !== "IN_PROGRESS") {
      throw new AppError("Only ASSIGNED or IN_PROGRESS complaints can be reassigned.", 409);
    }

    const { department, recipients } = await resolveAssignableCanonicalDepartment(
      tx,
      input.departmentKey
    );

    if (existing.departmentKey === department.key) {
      throw new AppError("Complaint is already assigned to this department.", 400, {
        departmentKey: "Select a different department for reassignment.",
      });
    }

    const previousDepartmentKey = existing.departmentKey;
    const nextVersion = existing.version + 1;

    let expectedEndedCount;
    if (assignmentState.mode === "V2_ACTIVE") {
      expectedEndedCount = 1;
    } else if (
      assignmentState.mode === "LEGACY" &&
      existing.status === "IN_PROGRESS" &&
      existing.assignments.length === 0
    ) {
      expectedEndedCount = 0;
    } else {
      throw new AppError(
        "Complaint assignment state is inconsistent and requires remediation.",
        409
      );
    }

    const endedResult = await tx.complaintAssignment.updateMany({
      where: {
        complaintId: existing.id,
        endedAt: null,
      },
      data: {
        endedAt: now,
      },
    });

    if (endedResult.count !== expectedEndedCount) {
      logger.error("complaint_reassignment_end_count_mismatch", {
        complaintId: existing.id,
        mode: assignmentState.mode,
        expectedEndedCount,
        actualEndedCount: endedResult.count,
      });
      throw new AppError(
        "Complaint assignment state changed concurrently or is inconsistent.",
        409
      );
    }

    await tx.complaintAssignment.create({
      data: {
        complaintId: existing.id,
        fromDepartmentKey: previousDepartmentKey,
        toDepartmentKey: department.key,
        assignedByAccountId: user.id,
        assignedByLabel: user.displayName,
        reason,
        assignedAt: now,
        endedAt: null,
      },
    });

    const updateResult = await tx.complaint.updateMany({
      where: {
        id: existing.id,
        version: existing.version,
        status: existing.status,
      },
      data: {
        departmentKey: department.key,
        status: "ASSIGNED",
        version: { increment: 1 },
      },
    });

    if (updateResult.count !== 1) {
      throw new AppError("Complaint was modified concurrently. Please retry.", 409);
    }

    await tx.complaintStatusHistory.create({
      data: {
        complaintId: existing.id,
        actorAccountId: user.id,
        fromStatus: existing.status,
        toStatus: "ASSIGNED",
        changedByRole: user.role,
        changedByLabel: user.displayName,
        note: reason,
      },
    });

    await auditRecorder(tx, {
      actor: buildStaffActor(user),
      action: AUDIT_ACTIONS.COMPLAINT_REASSIGNED,
      entityType: AUDIT_ENTITY_TYPES.COMPLAINT,
      entityId: existing.id,
      metadata: {
        reference: existing.reference,
        fromStatus: existing.status,
        toStatus: "ASSIGNED",
        fromDepartmentKey: previousDepartmentKey,
        toDepartmentKey: department.key,
        version: nextVersion,
      },
      requestId,
    });

    await notificationCreator(tx, {
      complaintId: existing.id,
      type: "INTERNAL_COMPLAINT_ASSIGNED",
      toEmail: recipients.to,
      ccEmails: recipients.cc,
      payload: {
        departmentKey: department.key,
        assignedByLabel: user.displayName,
        assignedAt: now.toISOString(),
        reason,
        ...(requestId ? { requestId } : {}),
      },
      status: "PENDING",
      attempts: 0,
    });

    return tx.complaint.findUnique({
      where: { id: existing.id },
      select: FULL_STAFF_DETAIL_SELECT,
    });
  });

  logger.info("complaint_reassigned", {
    requestId,
    reference: updated.reference,
    departmentKey: updated.departmentKey,
    actorRole: user.role,
  });

  try {
    triggerWorkerCycle();
  } catch {
    // Non-blocking after commit
  }

  return formatFullStaffComplaintDetail(updated);
}

export async function rejectSubmittedComplaint(
  user,
  complaintId,
  rawBody,
  { requestId, auditRecorder = recordAuditEvent } = {}
) {
  assertManagementRole(user);
  const { reason } = parseBodyOrThrow(rejectComplaintSchema, rawBody, "reason");

  const now = new Date();
  const terminalExpiresAt = computeTerminalTokenExpiry(now);

  const updated = await prisma.$transaction(async (tx) => {
    const { complaint: existing } = await lockAndLoadComplaintForManagementMutation(tx, complaintId);

    if (existing.status !== "SUBMITTED") {
      throw new AppError("Only SUBMITTED complaints can be rejected.", 409);
    }

    const nextVersion = existing.version + 1;
    const updateResult = await tx.complaint.updateMany({
      where: {
        id: existing.id,
        version: existing.version,
        status: "SUBMITTED",
      },
      data: {
        status: "REJECTED",
        rejectionReason: reason,
        rejectedAt: now,
        trackingTokenExpiresAt: terminalExpiresAt,
        version: { increment: 1 },
      },
    });

    if (updateResult.count !== 1) {
      throw new AppError("Complaint was modified concurrently. Please retry.", 409);
    }

    await tx.complaintStatusHistory.create({
      data: {
        complaintId: existing.id,
        actorAccountId: user.id,
        fromStatus: "SUBMITTED",
        toStatus: "REJECTED",
        changedByRole: user.role,
        changedByLabel: user.displayName,
        note: "Complaint rejected by Management.",
      },
    });

    await auditRecorder(tx, {
      actor: buildStaffActor(user),
      action: AUDIT_ACTIONS.COMPLAINT_REJECTED,
      entityType: AUDIT_ENTITY_TYPES.COMPLAINT,
      entityId: existing.id,
      metadata: {
        reference: existing.reference,
        fromStatus: "SUBMITTED",
        toStatus: "REJECTED",
        version: nextVersion,
      },
      requestId,
    });

    return tx.complaint.findUnique({
      where: { id: existing.id },
      select: FULL_STAFF_DETAIL_SELECT,
    });
  });

  logger.info("complaint_rejected", {
    requestId,
    reference: updated.reference,
    actorRole: user.role,
  });

  return formatFullStaffComplaintDetail(updated);
}

const submitResolutionSchema = z
  .object({
    summary: z
      .string()
      .trim()
      .min(5, "Resolution summary must be at least 5 characters.")
      .max(2000, "Resolution summary must be 2000 characters or fewer.")
      .optional(),
    resolutionSummary: z
      .string()
      .trim()
      .min(5, "Resolution summary must be at least 5 characters.")
      .max(2000, "Resolution summary must be 2000 characters or fewer.")
      .optional(),
  })
  .refine((data) => Boolean(data.summary || data.resolutionSummary), {
    path: ["summary"],
    message: "Resolution summary is required.",
  });

const approveResolutionSchema = z.object({
  reviewNote: z.string().trim().max(1000).optional(),
  note: z.string().trim().max(1000).optional(),
});

const returnResolutionSchema = z
  .object({
    reviewNote: z
      .string()
      .trim()
      .min(1, "Review note is required when returning a resolution.")
      .max(1000, "Review note must be 1000 characters or fewer.")
      .optional(),
    reason: z
      .string()
      .trim()
      .min(1, "Review note is required when returning a resolution.")
      .max(1000, "Review note must be 1000 characters or fewer.")
      .optional(),
  })
  .refine((data) => Boolean(data.reviewNote || data.reason), {
    path: ["reviewNote"],
    message: "Review note is required when returning a resolution.",
  });

function assertActiveDepartmentRole(user) {
  if (
    user?.role === "DEPARTMENT" &&
    Boolean(user.departmentKey) &&
    user.department?.isActive !== false
  ) {
    return;
  }
  throw new AppError("Only the assigned department can perform this action.", 403);
}

async function lockAndLoadComplaintForDepartmentMutation(tx, user, complaintId) {
  const locked = await tx.$queryRaw`
    SELECT "id"
    FROM "Complaint"
    WHERE "id" = ${complaintId}
    FOR UPDATE
  `;

  if (!locked || locked.length === 0) {
    throw new AppError("Complaint not found.", 404);
  }

  const complaint = await tx.complaint.findUnique({
    where: { id: complaintId },
    include: {
      assignments: { orderBy: { assignedAt: "asc" } },
      resolutions: {
        where: { status: "PENDING" },
        select: { id: true },
      },
    },
  });

  // Check current department ownership BEFORE invariant/status checks to prevent existence/state leaks
  if (!complaint || complaint.departmentKey !== user.departmentKey) {
    throw new AppError("Complaint not found.", 404);
  }

  const assignmentState = assertValidAssignmentState(complaint);
  return { complaint, assignmentState };
}

export async function startComplaintWork(
  user,
  complaintId,
  { requestId, auditRecorder = recordAuditEvent } = {}
) {
  assertActiveDepartmentRole(user);

  const { updated, assignmentState } = await prisma.$transaction(async (tx) => {
    const { complaint: existing, assignmentState: state } =
      await lockAndLoadComplaintForDepartmentMutation(tx, user, complaintId);

    if (existing.status !== "ASSIGNED" || state.mode !== "V2_ACTIVE") {
      throw new AppError("Only ASSIGNED complaints can be started.", 409);
    }

    const nextVersion = existing.version + 1;
    const updateResult = await tx.complaint.updateMany({
      where: {
        id: existing.id,
        version: existing.version,
        status: "ASSIGNED",
        departmentKey: user.departmentKey,
      },
      data: {
        status: "IN_PROGRESS",
        version: { increment: 1 },
      },
    });

    if (updateResult.count !== 1) {
      throw new AppError("Complaint was modified concurrently. Please retry.", 409);
    }

    await tx.complaintStatusHistory.create({
      data: {
        complaintId: existing.id,
        actorAccountId: user.id,
        fromStatus: "ASSIGNED",
        toStatus: "IN_PROGRESS",
        changedByRole: user.role,
        changedByLabel: user.displayName,
        note: `Work started by ${user.displayName}.`,
      },
    });

    await auditRecorder(tx, {
      actor: buildStaffActor(user),
      action: AUDIT_ACTIONS.COMPLAINT_STATUS_CHANGED,
      entityType: AUDIT_ENTITY_TYPES.COMPLAINT,
      entityId: existing.id,
      metadata: {
        reference: existing.reference,
        fromStatus: "ASSIGNED",
        toStatus: "IN_PROGRESS",
        departmentKey: user.departmentKey,
        version: nextVersion,
      },
      requestId,
    });

    const refreshed = await tx.complaint.findUnique({
      where: { id: existing.id },
      select: buildDepartmentDetailSelect(user.departmentKey),
    });

    return { updated: refreshed, assignmentState: state };
  });

  logger.info("complaint_work_started", {
    requestId,
    reference: updated.reference,
    departmentKey: user.departmentKey,
    actorRole: user.role,
  });

  return formatDepartmentComplaintDetail(updated, assignmentState);
}

export async function submitComplaintResolution(
  user,
  complaintId,
  rawBody,
  {
    requestId,
    auditRecorder = recordAuditEvent,
    notificationCreator = (tx, data) => tx.notification.create({ data }),
  } = {}
) {
  assertActiveDepartmentRole(user);
  const input = parseBodyOrThrow(submitResolutionSchema, rawBody, "summary");
  const summary = input.summary || input.resolutionSummary;

  const mgmtRecipients = resolveManagementRecipients();
  const now = new Date();

  const { updated, assignmentState } = await prisma.$transaction(async (tx) => {
    const { complaint: existing, assignmentState: state } =
      await lockAndLoadComplaintForDepartmentMutation(tx, user, complaintId);

    if (existing.status !== "IN_PROGRESS") {
      throw new AppError("Only IN_PROGRESS complaints can submit a proposed resolution.", 409);
    }

    if (existing.resolutions.length > 0) {
      throw new AppError("A proposed resolution is already pending Management review.", 409);
    }

    let resolution;
    try {
      resolution = await tx.complaintResolution.create({
        data: {
          complaintId: existing.id,
          summary,
          submittedByAccountId: user.id,
          submittedByLabel: user.displayName,
          submittedAt: now,
          status: "PENDING",
        },
      });
    } catch (error) {
      if (error?.code === "P2002") {
        throw new AppError("A proposed resolution is already pending Management review.", 409);
      }
      throw error;
    }

    const nextVersion = existing.version + 1;
    const updateResult = await tx.complaint.updateMany({
      where: {
        id: existing.id,
        version: existing.version,
        status: "IN_PROGRESS",
        departmentKey: user.departmentKey,
      },
      data: {
        status: "RESOLUTION_SUBMITTED",
        version: { increment: 1 },
      },
    });

    if (updateResult.count !== 1) {
      throw new AppError("Complaint was modified concurrently. Please retry.", 409);
    }

    await tx.complaintStatusHistory.create({
      data: {
        complaintId: existing.id,
        actorAccountId: user.id,
        fromStatus: "IN_PROGRESS",
        toStatus: "RESOLUTION_SUBMITTED",
        changedByRole: user.role,
        changedByLabel: user.displayName,
        note: "Proposed resolution submitted for Management review.",
      },
    });

    await auditRecorder(tx, {
      actor: buildStaffActor(user),
      action: AUDIT_ACTIONS.COMPLAINT_RESOLUTION_SUBMITTED,
      entityType: AUDIT_ENTITY_TYPES.COMPLAINT,
      entityId: existing.id,
      metadata: {
        reference: existing.reference,
        resolutionId: resolution.id,
        fromStatus: "IN_PROGRESS",
        toStatus: "RESOLUTION_SUBMITTED",
        departmentKey: user.departmentKey,
        version: nextVersion,
      },
      requestId,
    });

    await notificationCreator(tx, {
      complaintId: existing.id,
      type: "INTERNAL_RESOLUTION_SUBMITTED",
      toEmail: mgmtRecipients.to,
      ccEmails: mgmtRecipients.cc,
      payload: {
        departmentKey: user.departmentKey,
        submittedByLabel: user.displayName,
        submittedAt: now.toISOString(),
        resolutionSummary: summary,
        ...(requestId ? { requestId } : {}),
      },
      status: "PENDING",
      attempts: 0,
    });

    const refreshed = await tx.complaint.findUnique({
      where: { id: existing.id },
      select: buildDepartmentDetailSelect(user.departmentKey),
    });

    return { updated: refreshed, assignmentState: state };
  });

  logger.info("complaint_resolution_submitted", {
    requestId,
    reference: updated.reference,
    departmentKey: user.departmentKey,
    actorRole: user.role,
  });

  try {
    triggerWorkerCycle();
  } catch {
    // Non-blocking after commit
  }

  return formatDepartmentComplaintDetail(updated, assignmentState);
}

export async function approveComplaintResolution(
  user,
  complaintId,
  rawBody,
  {
    requestId,
    auditRecorder = recordAuditEvent,
    assignmentEnder = (tx, { complaintId: cid, endedAt }) =>
      tx.complaintAssignment.updateMany({
        where: { complaintId: cid, endedAt: null },
        data: { endedAt },
      }),
  } = {}
) {
  assertManagementRole(user);
  const input = parseBodyOrThrow(approveResolutionSchema, rawBody, "reviewNote");
  const optionalReviewNote = (input.reviewNote || input.note || "").trim() || null;

  const now = new Date();
  const terminalExpiresAt = computeTerminalTokenExpiry(now);

  const updated = await prisma.$transaction(async (tx) => {
    const { complaint: existing, assignmentState } =
      await lockAndLoadComplaintForManagementMutation(tx, complaintId);

    if (existing.status !== "RESOLUTION_SUBMITTED") {
      throw new AppError("Only complaints in RESOLUTION_SUBMITTED status can be approved.", 409);
    }

    if (existing.resolutions.length !== 1) {
      throw new AppError("No valid pending resolution found for this complaint.", 409);
    }

    const pendingResolution = existing.resolutions[0];
    if (pendingResolution.submittedByAccountId === user.id) {
      throw new AppError("Management cannot approve a resolution submitted by the same account.", 403);
    }

    if (assignmentState.mode !== "V2_ACTIVE") {
      throw new AppError(
        "Complaint assignment state is inconsistent and requires remediation.",
        409
      );
    }

    const resUpdate = await tx.complaintResolution.updateMany({
      where: {
        id: pendingResolution.id,
        status: "PENDING",
      },
      data: {
        status: "APPROVED",
        reviewedByAccountId: user.id,
        reviewedByLabel: user.displayName,
        reviewNote: optionalReviewNote,
        reviewedAt: now,
      },
    });

    if (resUpdate.count !== 1) {
      throw new AppError("Pending resolution was modified concurrently. Please retry.", 409);
    }

    const endedResult = await assignmentEnder(tx, {
      complaintId: existing.id,
      endedAt: now,
    });

    if (endedResult.count !== 1) {
      logger.error("complaint_approval_assignment_end_count_mismatch", {
        complaintId: existing.id,
        expectedEndedCount: 1,
        actualEndedCount: endedResult.count,
      });
      throw new AppError(
        "Complaint assignment state changed concurrently or is inconsistent.",
        409
      );
    }

    const nextVersion = existing.version + 1;
    const updateResult = await tx.complaint.updateMany({
      where: {
        id: existing.id,
        version: existing.version,
        status: "RESOLUTION_SUBMITTED",
      },
      data: {
        status: "CLOSED",
        resolutionSummary: pendingResolution.summary,
        resolvedAt: now,
        closedAt: now,
        trackingTokenExpiresAt: terminalExpiresAt,
        version: { increment: 1 },
      },
    });

    if (updateResult.count !== 1) {
      throw new AppError("Complaint was modified concurrently. Please retry.", 409);
    }

    await tx.complaintStatusHistory.create({
      data: {
        complaintId: existing.id,
        actorAccountId: user.id,
        fromStatus: "RESOLUTION_SUBMITTED",
        toStatus: "CLOSED",
        changedByRole: user.role,
        changedByLabel: user.displayName,
        note: optionalReviewNote || "Resolution approved and complaint closed by Management.",
      },
    });

    await auditRecorder(tx, {
      actor: buildStaffActor(user),
      action: AUDIT_ACTIONS.COMPLAINT_RESOLUTION_APPROVED,
      entityType: AUDIT_ENTITY_TYPES.COMPLAINT,
      entityId: existing.id,
      metadata: {
        reference: existing.reference,
        resolutionId: pendingResolution.id,
        fromStatus: "RESOLUTION_SUBMITTED",
        toStatus: "CLOSED",
        departmentKey: existing.departmentKey,
        version: nextVersion,
      },
      requestId,
    });

    await auditRecorder(tx, {
      actor: buildStaffActor(user),
      action: AUDIT_ACTIONS.COMPLAINT_CLOSED,
      entityType: AUDIT_ENTITY_TYPES.COMPLAINT,
      entityId: existing.id,
      metadata: {
        reference: existing.reference,
        resolutionId: pendingResolution.id,
        fromStatus: "RESOLUTION_SUBMITTED",
        toStatus: "CLOSED",
        departmentKey: existing.departmentKey,
        version: nextVersion,
      },
      requestId,
    });

    return tx.complaint.findUnique({
      where: { id: existing.id },
      select: FULL_STAFF_DETAIL_SELECT,
    });
  });

  logger.info("complaint_resolution_approved", {
    requestId,
    reference: updated.reference,
    actorRole: user.role,
  });

  return formatFullStaffComplaintDetail(updated);
}

export async function returnComplaintResolution(
  user,
  complaintId,
  rawBody,
  {
    requestId,
    auditRecorder = recordAuditEvent,
    notificationCreator = (tx, data) => tx.notification.create({ data }),
  } = {}
) {
  assertManagementRole(user);
  const input = parseBodyOrThrow(returnResolutionSchema, rawBody, "reviewNote");
  const reviewNote = input.reviewNote || input.reason;

  const now = new Date();
  const updated = await prisma.$transaction(async (tx) => {
    const { complaint: existing } = await lockAndLoadComplaintForManagementMutation(tx, complaintId);

    if (existing.status !== "RESOLUTION_SUBMITTED") {
      throw new AppError("Only complaints in RESOLUTION_SUBMITTED status can be returned.", 409);
    }

    if (existing.resolutions.length !== 1) {
      throw new AppError("No valid pending resolution found for this complaint.", 409);
    }

    const pendingResolution = existing.resolutions[0];

    let deptRecipients;
    try {
      deptRecipients = resolveDepartmentRecipients(existing.departmentKey);
    } catch {
      throw new AppError("Assigned department notification routing is not configured.", 400);
    }

    const resUpdate = await tx.complaintResolution.updateMany({
      where: {
        id: pendingResolution.id,
        status: "PENDING",
      },
      data: {
        status: "RETURNED",
        reviewedByAccountId: user.id,
        reviewedByLabel: user.displayName,
        reviewNote,
        reviewedAt: now,
      },
    });

    if (resUpdate.count !== 1) {
      throw new AppError("Pending resolution was modified concurrently. Please retry.", 409);
    }

    const nextVersion = existing.version + 1;
    const updateResult = await tx.complaint.updateMany({
      where: {
        id: existing.id,
        version: existing.version,
        status: "RESOLUTION_SUBMITTED",
      },
      data: {
        status: "IN_PROGRESS",
        version: { increment: 1 },
      },
    });

    if (updateResult.count !== 1) {
      throw new AppError("Complaint was modified concurrently. Please retry.", 409);
    }

    await tx.complaintStatusHistory.create({
      data: {
        complaintId: existing.id,
        actorAccountId: user.id,
        fromStatus: "RESOLUTION_SUBMITTED",
        toStatus: "IN_PROGRESS",
        changedByRole: user.role,
        changedByLabel: user.displayName,
        note: reviewNote,
      },
    });

    await auditRecorder(tx, {
      actor: buildStaffActor(user),
      action: AUDIT_ACTIONS.COMPLAINT_RESOLUTION_RETURNED,
      entityType: AUDIT_ENTITY_TYPES.COMPLAINT,
      entityId: existing.id,
      metadata: {
        reference: existing.reference,
        resolutionId: pendingResolution.id,
        fromStatus: "RESOLUTION_SUBMITTED",
        toStatus: "IN_PROGRESS",
        departmentKey: existing.departmentKey,
        version: nextVersion,
      },
      requestId,
    });

    await notificationCreator(tx, {
      complaintId: existing.id,
      type: "INTERNAL_RESOLUTION_RETURNED",
      toEmail: deptRecipients.to,
      ccEmails: deptRecipients.cc,
      payload: {
        departmentKey: existing.departmentKey,
        reviewedByLabel: user.displayName,
        reviewedAt: now.toISOString(),
        reviewNote,
        ...(requestId ? { requestId } : {}),
      },
      status: "PENDING",
      attempts: 0,
    });

    return tx.complaint.findUnique({
      where: { id: existing.id },
      select: FULL_STAFF_DETAIL_SELECT,
    });
  });

  logger.info("complaint_resolution_returned", {
    requestId,
    reference: updated.reference,
    departmentKey: updated.departmentKey,
    actorRole: user.role,
  });

  try {
    triggerWorkerCycle();
  } catch {
    // Non-blocking after commit
  }

  return formatFullStaffComplaintDetail(updated);
}
