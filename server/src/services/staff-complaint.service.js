import { z } from "zod";
import prisma from "../db/prisma.js";
import {
  getCategoryLabel,
  resolveDepartmentRecipients,
  resolveManagementRecipients,
} from "../config/complaint-routing.js";
import { AppError } from "../utils/app-error.js";
import { triggerWorkerCycle } from "../workers/notification.worker.js";
import {
  ANONYMISED_EMAIL_PLACEHOLDER,
  GUEST_NOTIFICATION_TYPES,
  scrubGuestPiiFromNotificationPayload,
  scrubTrackingUrlFromPayload,
} from "./notification.service.js";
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

const legacyStatusCloseSchema = z.object({
  status: z.literal("CLOSED", {
    error: "Legacy status endpoint only permits closing verified historical RESOLVED complaints.",
  }),
  note: z.string().trim().max(500).optional(),
});

const progressUpdateSchema = z.object({
  message: z
    .string({ error: "Update message is required." })
    .trim()
    .min(5, "Update message must be at least 5 characters.")
    .max(1500, "Update message must be 1500 characters or fewer."),
  visibility: z.enum(["INTERNAL", "GUEST_VISIBLE"]).optional(),
  kind: z.enum(["NOTE", "ACTION_TAKEN", "PROGRESS"]).optional(),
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
  anonymisedAt: true,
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
    anonymisedAt: complaint.anonymisedAt ?? null,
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

const ALLOWED_STATUS_LIST = Object.freeze([...ALLOWED_STATUS_FILTERS]);

const listStaffComplaintsQuerySchema = z
  .object({
    page: strictPositiveIntQuery(1, 10000, "page"),
    pageSize: strictPositiveIntQuery(20, 100, "pageSize"),
    status: z
      .preprocess(
        (val) => (val === "" ? undefined : typeof val === "string" ? val.trim().toUpperCase() : val),
        z.enum(ALLOWED_STATUS_LIST, {
          error: "Invalid complaint status filter.",
        })
      )
      .optional(),
    departmentKey: z
      .preprocess(
        (val) => (val === "" ? undefined : typeof val === "string" ? val.trim().toUpperCase() : val),
        z
          .string({ error: "Invalid departmentKey filter." })
          .min(1, "Invalid departmentKey filter.")
          .max(64, "Invalid departmentKey filter.")
      )
      .optional(),
  })
  .strict();

export async function listStaffComplaints(user, query = {}) {
  const scope = assertComplaintReadRole(user);

  const parsed = listStaffComplaintsQuerySchema.safeParse(query ?? {});
  if (!parsed.success) {
    const errors = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0] ? String(issue.path[0]) : "query";
      if (!errors[field]) errors[field] = issue.message;
    }
    throw new AppError("Invalid complaint list filter parameters.", 400, errors);
  }

  const { page, pageSize, status, departmentKey } = parsed.data;
  const where = {};

  if (scope === "DEPARTMENT") {
    where.departmentKey = user.departmentKey;
  } else if (departmentKey) {
    where.departmentKey = departmentKey;
  }

  if (status) {
    where.status = status;
  }

  const skip = (page - 1) * pageSize;
  const orderBy = [{ createdAt: "desc" }, { id: "desc" }];

  const [complaints, total] = await prisma.$transaction([
    prisma.complaint.findMany({
      where,
      select: scope === "DEPARTMENT" ? DEPARTMENT_SUMMARY_SELECT : FULL_STAFF_SUMMARY_SELECT,
      orderBy,
      skip,
      take: pageSize,
    }),
    prisma.complaint.count({ where }),
  ]);

  const items =
    scope === "DEPARTMENT"
      ? complaints.map(formatDepartmentComplaintSummary)
      : complaints.map(formatFullStaffComplaintSummary);

  return {
    items,
    pagination: {
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    },
  };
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

export async function updateComplaintStatus(
  user,
  complaintId,
  rawBody,
  { requestId, auditRecorder = recordAuditEvent } = {}
) {
  assertManagementRole(user);

  const parsed = legacyStatusCloseSchema.safeParse(rawBody ?? {});
  if (!parsed.success) {
    const errors = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0] ? String(issue.path[0]) : "status";
      if (!errors[field]) errors[field] = issue.message;
    }
    throw new AppError(
      "Legacy status endpoint only permits closing verified historical RESOLVED complaints.",
      400,
      errors
    );
  }

  const { note } = parsed.data;
  const now = new Date();
  const terminalExpiresAt = computeTerminalTokenExpiry(now);

  const updated = await prisma.$transaction(async (tx) => {
    const { complaint: existing, assignmentState } =
      await lockAndLoadComplaintForManagementMutation(tx, complaintId);

    if (existing.status !== "RESOLVED") {
      throw new AppError(
        "Only verified historical legacy RESOLVED complaints can be closed through this endpoint.",
        409
      );
    }

    const totalResolutionCount = await tx.complaintResolution.count({
      where: { complaintId: existing.id },
    });

    if (
      assignmentState.mode !== "LEGACY" ||
      existing.assignments.length !== 0 ||
      totalResolutionCount !== 0
    ) {
      throw new AppError(
        "Complaint is not an eligible historical legacy RESOLVED record.",
        409
      );
    }

    const nextVersion = existing.version + 1;
    const updateResult = await tx.complaint.updateMany({
      where: {
        id: existing.id,
        version: existing.version,
        status: "RESOLVED",
      },
      data: {
        status: "CLOSED",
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
        fromStatus: "RESOLVED",
        toStatus: "CLOSED",
        changedByRole: user.role,
        changedByLabel: user.displayName,
        note: note || "Historical legacy resolved complaint closed by Management.",
      },
    });

    await auditRecorder(tx, {
      actor: buildStaffActor(user),
      action: AUDIT_ACTIONS.COMPLAINT_CLOSED,
      entityType: AUDIT_ENTITY_TYPES.COMPLAINT,
      entityId: existing.id,
      metadata: {
        reference: existing.reference,
        fromStatus: "RESOLVED",
        toStatus: "CLOSED",
        legacyClosure: true,
        version: nextVersion,
      },
      requestId,
    });

    return tx.complaint.findUnique({
      where: { id: existing.id },
      select: FULL_STAFF_DETAIL_SELECT,
    });
  });

  logger.info("legacy_complaint_closed", {
    requestId,
    reference: updated.reference,
    actorRole: user.role,
  });

  return formatFullStaffComplaintDetail(updated);
}

export async function addComplaintProgressUpdate(
  user,
  complaintId,
  rawBody,
  { requestId, auditRecorder = recordAuditEvent } = {}
) {
  const scope = assertComplaintReadRole(user);

  const parsed = progressUpdateSchema.safeParse(rawBody ?? {});
  if (!parsed.success) {
    const errors = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0] ? String(issue.path[0]) : "message";
      if (!errors[field]) errors[field] = issue.message;
    }
    throw new AppError("Please correct the highlighted fields.", 400, errors);
  }

  if (scope === "DEPARTMENT") {
    if (parsed.data.visibility === "GUEST_VISIBLE") {
      throw new AppError("Departments cannot publish guest-visible updates.", 403);
    }
    throw new AppError(
      "Private internal notes have been retired. Use the complaint Internal Conversation instead.",
      403
    );
  }

  if (parsed.data.visibility !== "GUEST_VISIBLE") {
    throw new AppError(
      "Only guest-visible tracking updates can be created here. Use Internal Conversation for staff communication.",
      400,
      {
        visibility:
          "Only guest-visible tracking updates can be created here. Use Internal Conversation for staff communication.",
      }
    );
  }

  const effectiveVisibility = "GUEST_VISIBLE";

  const effectiveKind = parsed.data.kind || "NOTE";

  const { updateRecord, reference } = await prisma.$transaction(async (tx) => {
    let existing;
    if (scope === "DEPARTMENT") {
      const loaded = await lockAndLoadComplaintForDepartmentMutation(tx, user, complaintId);
      existing = loaded.complaint;

      if (isTerminalComplaintStatus(existing.status)) {
        throw new AppError("Departments cannot add updates to closed or rejected complaints.", 400);
      }
    } else {
      const loaded = await lockAndLoadComplaintForManagementMutation(tx, complaintId);
      existing = loaded.complaint;
    }

    const created = await tx.complaintUpdate.create({
      data: {
        complaintId: existing.id,
        authorAccountId: user.id,
        authorRole: user.role,
        authorLabel: user.displayName,
        visibility: effectiveVisibility,
        kind: effectiveKind,
        message: parsed.data.message,
      },
      select: {
        id: true,
        complaintId: true,
        authorRole: true,
        authorLabel: true,
        visibility: true,
        kind: true,
        message: true,
        createdAt: true,
      },
    });

    await auditRecorder(tx, {
      actor: buildStaffActor(user),
      action: AUDIT_ACTIONS.COMPLAINT_UPDATE_ADDED,
      entityType: AUDIT_ENTITY_TYPES.COMPLAINT,
      entityId: existing.id,
      metadata: {
        reference: existing.reference,
        updateId: created.id,
        visibility: effectiveVisibility,
        kind: effectiveKind,
        complaintStatus: existing.status,
      },
      requestId,
    });

    return { updateRecord: created, reference: existing.reference };
  });

  logger.info("complaint_update_added", {
    requestId,
    reference,
    actorRole: user.role,
    visibility: effectiveVisibility,
  });

  return updateRecord;
}

function assertTrackingTokenManager(user) {
  if (user?.role === "MANAGEMENT" || user?.role === "FRONT_DESK") return;
  throw new AppError("You do not have permission to manage tracking tokens.", 403);
}

/**
 * Scrub plaintext `trackingUrl` from all GUEST_CONFIRMATION notifications linked to a complaint
 * inside the caller's transaction while preserving all unrelated payload properties.
 */
async function scrubGuestConfirmationTrackingUrlsForComplaint(tx, complaintId) {
  const rows = await tx.$queryRaw`
    SELECT "id", "payload"
    FROM "Notification"
    WHERE "complaintId" = ${complaintId}
      AND "type" = 'GUEST_CONFIRMATION'::"NotificationType"
      AND "payload" IS NOT NULL
    FOR UPDATE
  `;

  for (const row of rows) {
    const scrubbed = scrubTrackingUrlFromPayload(row.payload);
    if (scrubbed !== undefined) {
      await tx.notification.update({
        where: { id: row.id },
        data: { payload: scrubbed },
      });
    }
  }
}

export async function revokeComplaintTrackingToken(
  user,
  complaintId,
  { requestId, auditRecorder = recordAuditEvent } = {}
) {
  assertTrackingTokenManager(user);

  const updated = await prisma.$transaction(async (tx) => {
    // Lock Complaint FIRST (Complaint -> Notification lock order matches all other mutations)
    const locked = await tx.$queryRaw`
      SELECT "id"
      FROM "Complaint"
      WHERE "id" = ${complaintId}
      FOR UPDATE
    `;
    if (!Array.isArray(locked) || locked.length === 0) {
      throw new AppError("Complaint not found.", 404);
    }

    const existing = await tx.complaint.findUnique({
      where: { id: complaintId },
      select: { id: true, reference: true, status: true, anonymisedAt: true },
    });
    if (!existing) {
      throw new AppError("Complaint not found.", 404);
    }
    if (existing.anonymisedAt) {
      throw new AppError("Tracking tokens cannot be regenerated for an anonymised complaint.", 409);
    }

    const now = new Date();
    const complaint = await tx.complaint.update({
      where: { id: existing.id },
      data: { trackingTokenRevokedAt: now },
      select: {
        id: true,
        reference: true,
        trackingTokenRevokedAt: true,
      },
    });

    await scrubGuestConfirmationTrackingUrlsForComplaint(tx, existing.id);

    await auditRecorder(tx, {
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

export async function regenerateComplaintTrackingToken(
  user,
  complaintId,
  { requestId, auditRecorder = recordAuditEvent } = {}
) {
  assertTrackingTokenManager(user);

  const { complaint: updated, token } = await prisma.$transaction(async (tx) => {
    // Lock Complaint FIRST so terminal-status expiry calculation uses authoritative locked state
    const locked = await tx.$queryRaw`
      SELECT "id"
      FROM "Complaint"
      WHERE "id" = ${complaintId}
      FOR UPDATE
    `;
    if (!Array.isArray(locked) || locked.length === 0) {
      throw new AppError("Complaint not found.", 404);
    }

    const existing = await tx.complaint.findUnique({
      where: { id: complaintId },
      select: { id: true, reference: true, status: true, anonymisedAt: true },
    });
    if (!existing) {
      throw new AppError("Complaint not found.", 404);
    }
    if (existing.anonymisedAt) {
      throw new AppError("Tracking tokens cannot be regenerated for an anonymised complaint.", 409);
    }

    const now = new Date();
    const terminal = isTerminalComplaintStatus(existing.status);
    const { token: rawToken, tokenHash, expiresAt } = generateTrackingToken({ terminal, now });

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

    await scrubGuestConfirmationTrackingUrlsForComplaint(tx, existing.id);

    await auditRecorder(tx, {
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

    return { complaint, token: rawToken };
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
        awaitingGuestCommunication: true,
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
        awaitingGuestCommunication: true,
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
        awaitingGuestCommunication: true,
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
        awaitingGuestCommunication: true,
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
        awaitingGuestCommunication: true,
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

const GUEST_COMMUNICATION_SELECT = Object.freeze({
  id: true,
  complaintId: true,
  sentByRole: true,
  sentByLabel: true,
  toEmail: true,
  subject: true,
  bodyText: true,
  clientRequestId: true,
  notificationId: true,
  createdAt: true,
});

const queueGuestCommunicationSchema = z
  .object({
    subject: z
      .string({ error: "Subject is required." })
      .trim()
      .min(3, "Subject must be at least 3 characters.")
      .max(160, "Subject must be 160 characters or fewer."),
    bodyText: z
      .string({ error: "Message body is required." })
      .trim()
      .min(5, "Message body must be at least 5 characters.")
      .max(5000, "Message body must be 5000 characters or fewer."),
    clientRequestId: z
      .string({ error: "clientRequestId is required." })
      .trim()
      .min(4, "clientRequestId must be at least 4 characters.")
      .max(120, "clientRequestId must be 120 characters or fewer."),
  })
  .strict();

function assertGuestCommunicationRole(user) {
  if (
    !user ||
    user.isActive === false ||
    (user.role !== "MANAGEMENT" && user.role !== "FRONT_DESK")
  ) {
    throw new AppError("Only Management and Front Desk can manage guest communications.", 403);
  }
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

export async function queueGuestCommunication(
  user,
  complaintId,
  rawBody,
  {
    requestId,
    auditRecorder = recordAuditEvent,
    notificationCreator,
    triggerWorker = triggerWorkerCycle,
  } = {}
) {
  assertGuestCommunicationRole(user);

  const parsed = queueGuestCommunicationSchema.safeParse(rawBody ?? {});
  if (!parsed.success) {
    const errors = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0] ? String(issue.path[0]) : "body";
      if (!errors[field]) errors[field] = issue.message;
    }
    throw new AppError("Please correct the highlighted fields.", 400, errors);
  }

  const { subject, bodyText, clientRequestId } = parsed.data;

  let txResult;
  try {
    txResult = await prisma.$transaction(async (tx) => {
      const lockedRows = await tx.$queryRaw`
        SELECT "id" FROM "Complaint" WHERE "id" = ${complaintId} FOR UPDATE
      `;
      if (!Array.isArray(lockedRows) || lockedRows.length === 0) {
        throw new AppError("Complaint not found.", 404);
      }

      const existingComm = await tx.guestCommunication.findUnique({
        where: {
          sentByAccountId_clientRequestId: {
            sentByAccountId: user.id,
            clientRequestId,
          },
        },
        select: GUEST_COMMUNICATION_SELECT,
      });

      if (existingComm) {
        if (existingComm.complaintId !== complaintId) {
          throw new AppError(
            "This clientRequestId has already been used for another complaint.",
            409
          );
        }
        return { communication: existingComm, duplicate: true };
      }

      const complaint = await tx.complaint.findUnique({
        where: { id: complaintId },
        select: {
          id: true,
          reference: true,
          email: true,
          status: true,
          awaitingGuestCommunication: true,
          version: true,
        },
      });
      if (!complaint) {
        throw new AppError("Complaint not found.", 404);
      }

      const recipientEmail = typeof complaint.email === "string" ? complaint.email.trim() : "";
      if (!recipientEmail) {
        throw new AppError(
          "Guest email is unavailable because this complaint has been anonymised.",
          409
        );
      }

      const createNotif =
        typeof notificationCreator === "function"
          ? notificationCreator
          : (client, data) => client.notification.create({ data });

      const notification = await createNotif(tx, {
        complaintId: complaint.id,
        type: "GUEST_CUSTOM_MESSAGE",
        toEmail: recipientEmail,
        ccEmails: [],
        payload: {
          subject,
          bodyText,
        },
        status: "PENDING",
      });

      const communication = await tx.guestCommunication.create({
        data: {
          complaintId: complaint.id,
          sentByAccountId: user.id,
          sentByRole: user.role,
          sentByLabel: user.displayName,
          toEmail: recipientEmail,
          subject,
          bodyText,
          clientRequestId,
          notificationId: notification.id,
        },
        select: GUEST_COMMUNICATION_SELECT,
      });

      const now = new Date();
      const updated = await tx.complaint.updateMany({
        where: {
          id: complaint.id,
          version: complaint.version,
        },
        data: {
          awaitingGuestCommunication: false,
          lastGuestCommunicationAt: now,
          version: { increment: 1 },
        },
      });
      if (updated.count !== 1) {
        throw new AppError("Complaint was modified concurrently. Please retry.", 409);
      }

      await auditRecorder(tx, {
        actor: buildStaffActor(user),
        action: AUDIT_ACTIONS.GUEST_EMAIL_QUEUED,
        entityType: AUDIT_ENTITY_TYPES.COMPLAINT,
        entityId: complaint.id,
        metadata: {
          reference: complaint.reference,
          communicationId: communication.id,
          notificationId: notification.id,
          clearedAwaitingFlag: Boolean(complaint.awaitingGuestCommunication),
        },
        requestId,
      });

      return { communication, duplicate: false };
    });
  } catch (error) {
    if (isDuplicateClientRequestError(error)) {
      const existingComm = await prisma.guestCommunication.findUnique({
        where: {
          sentByAccountId_clientRequestId: {
            sentByAccountId: user.id,
            clientRequestId,
          },
        },
        select: GUEST_COMMUNICATION_SELECT,
      });
      if (existingComm && existingComm.complaintId === complaintId) {
        return { communication: existingComm, duplicate: true };
      }
      throw new AppError(
        "This clientRequestId has already been used for another complaint.",
        409
      );
    }
    throw error;
  }

  if (!txResult.duplicate) {
    try {
      triggerWorker();
    } catch {
      // Notification remains safely persisted in outbox for worker polling
    }
  }

  return txResult;
}

export async function dismissAwaitingGuestCommunication(
  user,
  complaintId,
  { requestId, auditRecorder = recordAuditEvent } = {}
) {
  assertGuestCommunicationRole(user);

  const result = await prisma.$transaction(async (tx) => {
    const lockedRows = await tx.$queryRaw`
      SELECT "id" FROM "Complaint" WHERE "id" = ${complaintId} FOR UPDATE
    `;
    if (!Array.isArray(lockedRows) || lockedRows.length === 0) {
      throw new AppError("Complaint not found.", 404);
    }

    const existing = await tx.complaint.findUnique({
      where: { id: complaintId },
      select: {
        id: true,
        reference: true,
        awaitingGuestCommunication: true,
        version: true,
      },
    });
    if (!existing) {
      throw new AppError("Complaint not found.", 404);
    }

    if (!existing.awaitingGuestCommunication) {
      throw new AppError("Awaiting guest communication flag is already cleared.", 409);
    }

    const nextVersion = existing.version + 1;
    const updated = await tx.complaint.updateMany({
      where: {
        id: existing.id,
        version: existing.version,
        awaitingGuestCommunication: true,
      },
      data: {
        awaitingGuestCommunication: false,
        version: { increment: 1 },
      },
    });
    if (updated.count !== 1) {
      throw new AppError("Complaint was modified concurrently. Please retry.", 409);
    }

    await auditRecorder(tx, {
      actor: buildStaffActor(user),
      action: AUDIT_ACTIONS.COMPLAINT_AWAITING_COMM_DISMISSED,
      entityType: AUDIT_ENTITY_TYPES.COMPLAINT,
      entityId: existing.id,
      metadata: {
        reference: existing.reference,
        version: nextVersion,
      },
      requestId,
    });

    return tx.complaint.findUnique({
      where: { id: existing.id },
      select: FULL_STAFF_DETAIL_SELECT,
    });
  });

  return formatFullStaffComplaintDetail(result);
}

const escalateComplaintSchema = z
  .object({
    reason: z
      .string({ error: "Escalation reason is required." })
      .trim()
      .min(3, "Escalation reason must be at least 3 characters.")
      .max(1500, "Escalation reason must be 1500 characters or fewer."),
  })
  .strict();

const requestManagementAttentionSchema = z
  .object({
    reason: z
      .string({ error: "Attention request reason is required." })
      .trim()
      .min(3, "Attention request reason must be at least 3 characters.")
      .max(1500, "Attention request reason must be 1500 characters or fewer."),
    clientRequestId: z
      .string({ error: "clientRequestId is required." })
      .trim()
      .min(4, "clientRequestId must be at least 4 characters.")
      .max(120, "clientRequestId must be 120 characters or fewer."),
  })
  .strict();

function assertManagementOnlyForEscalation(user) {
  if (!user || user.isActive === false || user.role !== "MANAGEMENT") {
    throw new AppError("Only Management can perform formal complaint escalation actions.", 403);
  }
}

function assertFrontDeskOnlyForAttention(user) {
  if (!user || user.isActive === false || user.role !== "FRONT_DESK") {
    throw new AppError("Only Front Desk can request Management attention.", 403);
  }
}

function isDuplicateDedupeKeyError(error) {
  if (error?.code !== "P2002") return false;
  const driverFields = error?.meta?.driverAdapterError?.cause?.constraint?.fields;
  if (Array.isArray(driverFields) && driverFields.includes("dedupeKey")) return true;
  if (Array.isArray(error?.meta?.target) && error.meta.target.includes("dedupeKey")) return true;
  return String(error?.message || "").includes("dedupeKey");
}

export async function escalateComplaint(
  user,
  complaintId,
  rawBody,
  {
    requestId,
    auditRecorder = recordAuditEvent,
    notificationCreator,
    triggerWorker = triggerWorkerCycle,
  } = {}
) {
  assertManagementOnlyForEscalation(user);

  const parsed = escalateComplaintSchema.safeParse(rawBody ?? {});
  if (!parsed.success) {
    const errors = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0] ? String(issue.path[0]) : "reason";
      if (!errors[field]) errors[field] = issue.message;
    }
    throw new AppError("Please correct the highlighted fields.", 400, errors);
  }

  const { reason } = parsed.data;
  const mgmtRecipients = resolveManagementRecipients();
  const createNotif =
    typeof notificationCreator === "function"
      ? notificationCreator
      : (client, data) => client.notification.create({ data });

  const result = await prisma.$transaction(async (tx) => {
    const lockedRows = await tx.$queryRaw`
      SELECT "id" FROM "Complaint" WHERE "id" = ${complaintId} FOR UPDATE
    `;
    if (!Array.isArray(lockedRows) || lockedRows.length === 0) {
      throw new AppError("Complaint not found.", 404);
    }

    const existing = await tx.complaint.findUnique({
      where: { id: complaintId },
      select: {
        id: true,
        reference: true,
        status: true,
        departmentKey: true,
        department: {
          select: {
            key: true,
            name: true,
            isActive: true,
            isAssignable: true,
          },
        },
        assignments: {
          where: { endedAt: null },
          select: {
            id: true,
            toDepartmentKey: true,
            endedAt: true,
          },
        },
        version: true,
        escalationRequestedAt: true,
        escalationAcknowledgedAt: true,
      },
    });
    if (!existing) {
      throw new AppError("Complaint not found.", 404);
    }

    if (existing.escalationRequestedAt !== null && existing.escalationAcknowledgedAt === null) {
      throw new AppError(
        "An active unacknowledged formal escalation already exists for this complaint.",
        409
      );
    }

    const now = new Date();
    const isReEscalation = existing.escalationRequestedAt !== null;
    const nextVersion = existing.version + 1;

    const updated = await tx.complaint.updateMany({
      where: {
        id: existing.id,
        version: existing.version,
      },
      data: {
        escalationRequestedAt: now,
        escalationReason: reason,
        escalationRequestedByAccountId: user.id,
        escalationAcknowledgedAt: null,
        escalationAcknowledgedByAccountId: null,
        version: { increment: 1 },
      },
    });
    if (updated.count !== 1) {
      throw new AppError("Complaint was modified concurrently. Please retry.", 409);
    }

    const departmentName = existing.department?.name || existing.departmentKey || "Unassigned";
    const versionKey = `v${nextVersion}`;

    const mgmtNotification = await createNotif(tx, {
      complaintId: existing.id,
      type: "INTERNAL_COMPLAINT_ESCALATED",
      dedupeKey: `escalation:${existing.id}:${versionKey}:MGMT`,
      toEmail: mgmtRecipients.to,
      ccEmails: mgmtRecipients.cc,
      payload: {
        eventKind: "FORMAL_ESCALATION",
        audience: "MANAGEMENT",
        escalationReason: reason,
        escalatedByLabel: user.displayName,
        departmentName,
      },
      status: "PENDING",
    });

    const activeAssignment = (existing.assignments || []).find(
      (a) => a.endedAt === null || a.endedAt === undefined
    );
    const activeDepartmentKey =
      !isTerminalComplaintStatus(existing.status) && activeAssignment?.toDepartmentKey
        ? activeAssignment.toDepartmentKey
        : null;

    let deptNotification = null;
    if (activeDepartmentKey && existing.department?.isActive !== false) {
      let deptRecipients = null;
      try {
        deptRecipients = resolveDepartmentRecipients(activeDepartmentKey);
      } catch {
        deptRecipients = null;
      }

      if (deptRecipients?.to) {
        deptNotification = await createNotif(tx, {
          complaintId: existing.id,
          type: "INTERNAL_COMPLAINT_ESCALATED",
          dedupeKey: `escalation:${existing.id}:${versionKey}:DEPT`,
          toEmail: deptRecipients.to,
          ccEmails: deptRecipients.cc || [],
          payload: {
            eventKind: "FORMAL_ESCALATION",
            audience: "DEPARTMENT",
            escalationReason: reason,
            escalatedByLabel: user.displayName,
            departmentName,
          },
          status: "PENDING",
        });
      }
    }

    await auditRecorder(tx, {
      actor: buildStaffActor(user),
      action: AUDIT_ACTIONS.COMPLAINT_ESCALATED,
      entityType: AUDIT_ENTITY_TYPES.COMPLAINT,
      entityId: existing.id,
      metadata: {
        reference: existing.reference,
        version: nextVersion,
        isReEscalation,
        notifiedDepartment: Boolean(deptNotification),
        managementNotificationId: mgmtNotification.id,
        departmentNotificationId: deptNotification?.id || null,
      },
      requestId,
    });

    return tx.complaint.findUnique({
      where: { id: existing.id },
      select: FULL_STAFF_DETAIL_SELECT,
    });
  });

  try {
    triggerWorker();
  } catch {
    // Non-blocking after commit
  }

  return formatFullStaffComplaintDetail(result);
}

export async function acknowledgeComplaintEscalation(
  user,
  complaintId,
  { requestId, auditRecorder = recordAuditEvent } = {}
) {
  assertManagementOnlyForEscalation(user);

  const result = await prisma.$transaction(async (tx) => {
    const lockedRows = await tx.$queryRaw`
      SELECT "id" FROM "Complaint" WHERE "id" = ${complaintId} FOR UPDATE
    `;
    if (!Array.isArray(lockedRows) || lockedRows.length === 0) {
      throw new AppError("Complaint not found.", 404);
    }

    const existing = await tx.complaint.findUnique({
      where: { id: complaintId },
      select: {
        id: true,
        reference: true,
        version: true,
        escalationRequestedAt: true,
        escalationAcknowledgedAt: true,
      },
    });
    if (!existing) {
      throw new AppError("Complaint not found.", 404);
    }

    if (existing.escalationRequestedAt === null) {
      throw new AppError("No formal escalation exists for this complaint.", 409);
    }
    if (existing.escalationAcknowledgedAt !== null) {
      throw new AppError("The current formal escalation has already been acknowledged.", 409);
    }

    const now = new Date();
    const nextVersion = existing.version + 1;
    const updated = await tx.complaint.updateMany({
      where: {
        id: existing.id,
        version: existing.version,
        escalationAcknowledgedAt: null,
      },
      data: {
        escalationAcknowledgedAt: now,
        escalationAcknowledgedByAccountId: user.id,
        version: { increment: 1 },
      },
    });
    if (updated.count !== 1) {
      throw new AppError("Complaint was modified concurrently. Please retry.", 409);
    }

    await auditRecorder(tx, {
      actor: buildStaffActor(user),
      action: AUDIT_ACTIONS.COMPLAINT_ESCALATION_ACKNOWLEDGED,
      entityType: AUDIT_ENTITY_TYPES.COMPLAINT,
      entityId: existing.id,
      metadata: {
        reference: existing.reference,
        version: nextVersion,
      },
      requestId,
    });

    return tx.complaint.findUnique({
      where: { id: existing.id },
      select: FULL_STAFF_DETAIL_SELECT,
    });
  });

  return formatFullStaffComplaintDetail(result);
}

export async function requestManagementAttention(
  user,
  complaintId,
  rawBody,
  {
    requestId,
    auditRecorder = recordAuditEvent,
    notificationCreator,
    triggerWorker = triggerWorkerCycle,
  } = {}
) {
  assertFrontDeskOnlyForAttention(user);

  const parsed = requestManagementAttentionSchema.safeParse(rawBody ?? {});
  if (!parsed.success) {
    const errors = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0] ? String(issue.path[0]) : "body";
      if (!errors[field]) errors[field] = issue.message;
    }
    throw new AppError("Please correct the highlighted fields.", 400, errors);
  }

  const { reason, clientRequestId } = parsed.data;
  const dedupeKey = `attention:${complaintId}:${user.id}:${clientRequestId}`;
  const mgmtRecipients = resolveManagementRecipients();
  const createNotif =
    typeof notificationCreator === "function"
      ? notificationCreator
      : (client, data) => client.notification.create({ data });

  let txResult;
  try {
    txResult = await prisma.$transaction(async (tx) => {
      const lockedRows = await tx.$queryRaw`
        SELECT "id" FROM "Complaint" WHERE "id" = ${complaintId} FOR UPDATE
      `;
      if (!Array.isArray(lockedRows) || lockedRows.length === 0) {
        throw new AppError("Complaint not found.", 404);
      }

      const existingNotif = await tx.notification.findUnique({
        where: { dedupeKey },
        select: { id: true, complaintId: true, createdAt: true },
      });
      if (existingNotif) {
        const refreshed = await tx.complaint.findUnique({
          where: { id: complaintId },
          select: FULL_STAFF_DETAIL_SELECT,
        });
        return {
          complaint: formatFullStaffComplaintDetail(refreshed),
          notificationId: existingNotif.id,
          duplicate: true,
        };
      }

      const complaint = await tx.complaint.findUnique({
        where: { id: complaintId },
        select: {
          id: true,
          reference: true,
          departmentKey: true,
          department: { select: { name: true } },
        },
      });
      if (!complaint) {
        throw new AppError("Complaint not found.", 404);
      }

      const note = await tx.complaintUpdate.create({
        data: {
          complaintId: complaint.id,
          authorAccountId: user.id,
          authorRole: "FRONT_DESK",
          authorLabel: user.displayName,
          visibility: "INTERNAL",
          kind: "NOTE",
          message: `[Management Attention Request] ${reason}`,
        },
        select: { id: true },
      });

      const notification = await createNotif(tx, {
        complaintId: complaint.id,
        type: "INTERNAL_COMPLAINT_ESCALATED",
        dedupeKey,
        toEmail: mgmtRecipients.to,
        ccEmails: mgmtRecipients.cc,
        payload: {
          eventKind: "MANAGEMENT_ATTENTION_REQUEST",
          audience: "MANAGEMENT",
          escalationReason: reason,
          escalatedByLabel: user.displayName,
          departmentName: complaint.department?.name || complaint.departmentKey || "Unassigned",
        },
        status: "PENDING",
      });

      await auditRecorder(tx, {
        actor: buildStaffActor(user),
        action: AUDIT_ACTIONS.COMPLAINT_UPDATE_ADDED,
        entityType: AUDIT_ENTITY_TYPES.COMPLAINT,
        entityId: complaint.id,
        metadata: {
          reference: complaint.reference,
          updateId: note.id,
          notificationId: notification.id,
          kind: "MANAGEMENT_ATTENTION_REQUEST",
        },
        requestId,
      });

      const refreshed = await tx.complaint.findUnique({
        where: { id: complaint.id },
        select: FULL_STAFF_DETAIL_SELECT,
      });

      return {
        complaint: formatFullStaffComplaintDetail(refreshed),
        notificationId: notification.id,
        duplicate: false,
      };
    });
  } catch (error) {
    if (isDuplicateDedupeKeyError(error)) {
      const existingNotif = await prisma.notification.findUnique({
        where: { dedupeKey },
        select: { id: true },
      });
      const refreshed = await prisma.complaint.findUnique({
        where: { id: complaintId },
        select: FULL_STAFF_DETAIL_SELECT,
      });
      if (existingNotif && refreshed) {
        return {
          complaint: formatFullStaffComplaintDetail(refreshed),
          notificationId: existingNotif.id,
          duplicate: true,
        };
      }
    }
    throw error;
  }

  if (!txResult.duplicate) {
    try {
      triggerWorker();
    } catch {
      // Non-blocking after commit
    }
  }

  return txResult;
}

/**
 * Permanently anonymise guest PII on an eligible CLOSED or REJECTED complaint (Q-13).
 * Eligibility requires Management role, terminal status (CLOSED/REJECTED), and at least
 * 12 full calendar months elapsed since the authoritative closedAt/rejectedAt timestamp
 * evaluated against PostgreSQL UTC clock.
 */
export async function anonymiseComplaintPii(
  user,
  complaintId,
  { requestId, auditRecorder = recordAuditEvent } = {}
) {
  if (!user || user.isActive === false || user.role !== "MANAGEMENT") {
    throw new AppError("Only management can perform this action.", 403);
  }

  const updated = await prisma.$transaction(async (tx) => {
    // Lock Complaint row FIRST (preserving acyclic Complaint -> Notification lock order)
    // and evaluate 12-month retention eligibility against authoritative PostgreSQL UTC time.
    const lockedRows = await tx.$queryRaw`
      SELECT
        "id",
        (NOW() AT TIME ZONE 'UTC') AS "dbNow",
        CASE
          WHEN "status" = 'CLOSED'::"ComplaintStatus" AND "closedAt" IS NOT NULL
            THEN ("closedAt" + INTERVAL '12 months') <= (NOW() AT TIME ZONE 'UTC')
          WHEN "status" = 'REJECTED'::"ComplaintStatus" AND "rejectedAt" IS NOT NULL
            THEN ("rejectedAt" + INTERVAL '12 months') <= (NOW() AT TIME ZONE 'UTC')
          ELSE false
        END AS "isRetentionEligible"
      FROM "Complaint"
      WHERE "id" = ${complaintId}
      FOR UPDATE
    `;

    if (!Array.isArray(lockedRows) || lockedRows.length === 0) {
      throw new AppError("Complaint not found.", 404);
    }

    const lockedRow = lockedRows[0];
    const existing = await tx.complaint.findUnique({
      where: { id: complaintId },
      select: {
        id: true,
        reference: true,
        status: true,
        closedAt: true,
        rejectedAt: true,
        trackingTokenRevokedAt: true,
        anonymisedAt: true,
        version: true,
      },
    });

    if (!existing) {
      throw new AppError("Complaint not found.", 404);
    }

    if (existing.anonymisedAt) {
      throw new AppError("Complaint has already been anonymised.", 409);
    }

    if (existing.status !== "CLOSED" && existing.status !== "REJECTED") {
      throw new AppError("Only CLOSED or REJECTED complaints can be anonymised.", 409);
    }

    const terminalTimestamp =
      existing.status === "CLOSED" ? existing.closedAt : existing.rejectedAt;
    if (!terminalTimestamp) {
      throw new AppError(
        "Complaint is missing its terminal closure or rejection timestamp and cannot be anonymised.",
        409
      );
    }

    if (!lockedRow.isRetentionEligible) {
      throw new AppError(
        "Complaint is not yet eligible for anonymisation. Complaints must be closed or rejected for at least 12 months.",
        409
      );
    }

    const now = lockedRow.dbNow instanceof Date ? lockedRow.dbNow : new Date();

    const complaintUpdate = await tx.complaint.updateMany({
      where: {
        id: existing.id,
        anonymisedAt: null,
        version: existing.version,
      },
      data: {
        guestName: null,
        roomNumber: null,
        block: null,
        phone: null,
        email: null,
        trackingTokenRevokedAt: existing.trackingTokenRevokedAt ?? now,
        awaitingGuestCommunication: false,
        anonymisedAt: now,
        anonymisedByAccountId: user.id,
        version: { increment: 1 },
      },
    });

    if (complaintUpdate.count !== 1) {
      throw new AppError("Complaint was modified concurrently. Please retry.", 409);
    }

    // Redact guest recipient email on historical GuestCommunication records while preserving narratives
    await tx.guestCommunication.updateMany({
      where: { complaintId: existing.id },
      data: { toEmail: ANONYMISED_EMAIL_PLACEHOLDER },
    });

    // Cancel pending/in-flight guest notifications, redact guest recipient emails, and scrub
    // trackingUrl + guest-identifying payload fields while preserving unrelated payload data.
    const guestNotifications = await tx.notification.findMany({
      where: {
        complaintId: existing.id,
        type: { in: GUEST_NOTIFICATION_TYPES },
      },
      select: {
        id: true,
        status: true,
        toEmail: true,
        payload: true,
      },
    });

    let cancelledGuestNotificationCount = 0;
    let scrubbedGuestNotificationCount = 0;

    for (const notif of guestNotifications) {
      const scrubbedPayload = scrubGuestPiiFromNotificationPayload(notif.payload);
      const isPendingOrProcessing =
        notif.status === "PENDING" || notif.status === "PROCESSING";
      const needsEmailRedaction = notif.toEmail !== ANONYMISED_EMAIL_PLACEHOLDER;

      if (!isPendingOrProcessing && scrubbedPayload === undefined && !needsEmailRedaction) {
        continue;
      }

      if (isPendingOrProcessing) {
        cancelledGuestNotificationCount += 1;
      }
      if (scrubbedPayload !== undefined) {
        scrubbedGuestNotificationCount += 1;
      }

      await tx.notification.update({
        where: { id: notif.id },
        data: {
          toEmail: ANONYMISED_EMAIL_PLACEHOLDER,
          ...(scrubbedPayload !== undefined ? { payload: scrubbedPayload } : {}),
          ...(isPendingOrProcessing
            ? {
                status: "FAILED",
                nextAttemptAt: null,
                lastErrorCode: "COMPLAINT_ANONYMISED",
                lastErrorMessage:
                  "Notification cancelled because the complaint has been anonymised.",
              }
            : {}),
        },
      });
    }

    await auditRecorder(tx, {
      actor: buildStaffActor(user),
      action: AUDIT_ACTIONS.PII_ANONYMISED,
      entityType: AUDIT_ENTITY_TYPES.COMPLAINT,
      entityId: existing.id,
      metadata: {
        complaintId: existing.id,
        reference: existing.reference,
        terminalStatus: existing.status,
        terminalTimestamp: terminalTimestamp.toISOString(),
        anonymisedAt: now.toISOString(),
        cancelledGuestNotifications: cancelledGuestNotificationCount,
        scrubbedGuestNotifications: scrubbedGuestNotificationCount,
        retentionMonths: 12,
      },
      requestId,
    });

    return tx.complaint.findUnique({
      where: { id: existing.id },
      select: FULL_STAFF_DETAIL_SELECT,
    });
  });

  logger.info("complaint_pii_anonymised", {
    requestId,
    reference: updated.reference,
    actorRole: user.role,
  });

  return formatFullStaffComplaintDetail(updated);
}
