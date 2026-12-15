import { z } from "zod";
import prisma from "../db/prisma.js";
import { getCategoryLabel } from "../config/complaint-routing.js";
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

function assertDepartmentAccess(user, complaint) {
  if (user.role === "MANAGEMENT") return;
  if (
    user.role === "DEPARTMENT" &&
    Boolean(user.departmentKey) &&
    Boolean(complaint.departmentKey) &&
    user.departmentKey === complaint.departmentKey
  ) {
    return;
  }
  throw new AppError("You do not have permission to access this complaint.", 403);
}

function formatStaffComplaintSummary(complaint) {
  return {
    id: complaint.id,
    reference: complaint.reference,
    guestName: complaint.guestName,
    roomNumber: complaint.roomNumber,
    phone: complaint.phone,
    email: complaint.email,
    category: complaint.category,
    categoryLabel: getCategoryLabel(complaint.category),
    departmentKey: complaint.departmentKey,
    subject: complaint.subject,
    status: complaint.status,
    createdAt: complaint.createdAt,
    updatedAt: complaint.updatedAt,
  };
}

function formatStaffComplaintDetail(complaint) {
  return {
    ...formatStaffComplaintSummary(complaint),
    description: complaint.description,
    resolutionSummary: complaint.resolutionSummary,
    resolvedAt: complaint.resolvedAt,
    closedAt: complaint.closedAt,
    updates: complaint.updates || [],
    statusHistory: complaint.statusHistory || [],
  };
}

export async function listStaffComplaints(user, query = {}) {
  const where = {};

  if (user.role === "DEPARTMENT") {
    if (!user.departmentKey) {
      throw new AppError("You do not have permission to access complaints.", 403);
    }
    where.departmentKey = user.departmentKey;
  } else if (query.departmentKey) {
    where.departmentKey = String(query.departmentKey).toUpperCase();
  }

  if (query.status && ["SUBMITTED", "IN_PROGRESS", "RESOLVED", "CLOSED"].includes(query.status)) {
    where.status = query.status;
  }

  const complaints = await prisma.complaint.findMany({
    where,
    orderBy: { createdAt: "desc" },
  });

  return complaints.map(formatStaffComplaintSummary);
}

export async function getStaffComplaintById(user, complaintId) {
  const complaint = await prisma.complaint.findUnique({
    where: { id: complaintId },
    include: {
      assignments: { orderBy: { assignedAt: "asc" } },
      updates: { orderBy: { createdAt: "asc" } },
      statusHistory: { orderBy: { createdAt: "asc" } },
    },
  });

  if (!complaint) {
    throw new AppError("Complaint not found.", 404);
  }

  assertValidAssignmentState(complaint);
  assertDepartmentAccess(user, complaint);
  return formatStaffComplaintDetail(complaint);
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

  assertValidAssignmentState(existing);
  assertDepartmentAccess(user, existing);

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

    return tx.complaint.findUnique({
      where: { id: complaint.id },
      include: {
        updates: { orderBy: { createdAt: "asc" } },
        statusHistory: { orderBy: { createdAt: "asc" } },
      },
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

  return formatStaffComplaintDetail(updated);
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

  assertValidAssignmentState(existing);
  assertDepartmentAccess(user, existing);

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
