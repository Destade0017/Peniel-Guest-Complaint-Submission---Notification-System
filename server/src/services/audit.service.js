import { z } from "zod";
import prisma from "../db/prisma.js";
import { AppError } from "../utils/app-error.js";

export const AUDIT_ACTIONS = Object.freeze({
  // Complaints
  COMPLAINT_SUBMITTED: "COMPLAINT_SUBMITTED",
  COMPLAINT_ASSIGNED: "COMPLAINT_ASSIGNED",
  COMPLAINT_REASSIGNED: "COMPLAINT_REASSIGNED",
  COMPLAINT_STATUS_CHANGED: "COMPLAINT_STATUS_CHANGED",
  COMPLAINT_UPDATE_ADDED: "COMPLAINT_UPDATE_ADDED",
  COMPLAINT_MESSAGE_ADDED: "COMPLAINT_MESSAGE_ADDED",
  COMPLAINT_RESOLUTION_PROPOSED: "COMPLAINT_RESOLUTION_PROPOSED",
  COMPLAINT_RESOLUTION_SUBMITTED: "COMPLAINT_RESOLUTION_SUBMITTED",
  COMPLAINT_RESOLUTION_APPROVED: "COMPLAINT_RESOLUTION_APPROVED",
  COMPLAINT_RESOLUTION_RETURNED: "COMPLAINT_RESOLUTION_RETURNED",
  COMPLAINT_REJECTED: "COMPLAINT_REJECTED",
  COMPLAINT_CLOSED: "COMPLAINT_CLOSED",
  COMPLAINT_ESCALATED: "COMPLAINT_ESCALATED",
  COMPLAINT_ESCALATION_ACKNOWLEDGED: "COMPLAINT_ESCALATION_ACKNOWLEDGED",
  COMPLAINT_AWAITING_COMM_DISMISSED: "COMPLAINT_AWAITING_COMM_DISMISSED",
  TRACKING_TOKEN_REVOKED: "TRACKING_TOKEN_REVOKED",
  TRACKING_TOKEN_REGENERATED: "TRACKING_TOKEN_REGENERATED",
  GUEST_EMAIL_QUEUED: "GUEST_EMAIL_QUEUED",
  // Feedback
  FEEDBACK_SUBMITTED: "FEEDBACK_SUBMITTED",
  FEEDBACK_STATUS_CHANGED: "FEEDBACK_STATUS_CHANGED",
  FEEDBACK_ARCHIVED: "FEEDBACK_ARCHIVED",
  FEEDBACK_REOPENED: "FEEDBACK_REOPENED",
  FEEDBACK_NOTE_ADDED: "FEEDBACK_NOTE_ADDED",
  // Auth & Staff Accounts
  LOGIN_SUCCEEDED: "LOGIN_SUCCEEDED",
  LOGIN_FAILED: "LOGIN_FAILED",
  ACCOUNT_CREATED: "ACCOUNT_CREATED",
  ACCOUNT_ACTIVATED: "ACCOUNT_ACTIVATED",
  ACCOUNT_DEACTIVATED: "ACCOUNT_DEACTIVATED",
  ACCOUNT_PASSWORD_RESET: "ACCOUNT_PASSWORD_RESET",
  ACCOUNT_PASSWORD_CHANGED: "ACCOUNT_PASSWORD_CHANGED",
  ACCOUNT_UPDATED: "ACCOUNT_UPDATED",
  // Management Operations
  NOTIFICATION_MANUAL_RETRY: "NOTIFICATION_MANUAL_RETRY",
  PII_ANONYMISED: "PII_ANONYMISED",
});

export const AUDIT_ENTITY_TYPES = Object.freeze({
  COMPLAINT: "COMPLAINT",
  FEEDBACK: "FEEDBACK",
  STAFF_ACCOUNT: "STAFF_ACCOUNT",
  DEPARTMENT: "DEPARTMENT",
  NOTIFICATION: "NOTIFICATION",
});

const STAFF_ROLES = new Set(["MANAGEMENT", "FRONT_DESK", "DEPARTMENT"]);
const VALID_ACTOR_ROLES = new Set(["SYSTEM", "ANONYMOUS", "MANAGEMENT", "FRONT_DESK", "DEPARTMENT"]);
const VALID_ACTIONS = new Set(Object.values(AUDIT_ACTIONS));
const VALID_ENTITY_TYPES = new Set(Object.values(AUDIT_ENTITY_TYPES));
const ANONYMOUS_ALLOWED_ACTIONS = new Set([AUDIT_ACTIONS.LOGIN_FAILED]);

const MAX_REQUEST_ID_LENGTH = 100;
const MAX_METADATA_BYTES = 4096;
const MAX_METADATA_DEPTH = 3;

const FORBIDDEN_METADATA_KEYS = new Set([
  // Credentials & secrets
  "password",
  "passwordhash",
  "currentpassword",
  "newpassword",
  "secret",
  "jwt",
  "token",
  "authorization",
  "cookie",
  "apikey",
  "resendapikey",
  "trackingtoken",
  "trackingtokenhash",
  "trackingurl",
  // Unnecessary guest PII & free-text bodies
  "email",
  "phone",
  "guestname",
  "roomnumber",
  "description",
  "bodytext",
  "message",
]);

export const SYSTEM_ACTOR = Object.freeze({
  actorAccountId: null,
  actorRole: "SYSTEM",
  actorLabel: "System",
});

export const ANONYMOUS_ACTOR = Object.freeze({
  actorAccountId: null,
  actorRole: "ANONYMOUS",
  actorLabel: "Unauthenticated",
});

const nonEmptyTrimmedString = z.string().trim().min(1);

/**
 * Build a validated shared-account actor descriptor from an authenticated staff user.
 */
export function buildStaffActor(user) {
  if (!user || typeof user !== "object") {
    throw new AppError("Valid authenticated staff user is required for audit attribution.", 400);
  }

  const idResult = nonEmptyTrimmedString.safeParse(user.id);
  const labelResult = nonEmptyTrimmedString.safeParse(user.displayName);

  if (!idResult.success) {
    throw new AppError("Staff actor requires a non-empty user.id.", 400);
  }
  if (!STAFF_ROLES.has(user.role)) {
    throw new AppError(`Invalid staff actor role: ${String(user.role)}.`, 400);
  }
  if (!labelResult.success) {
    throw new AppError("Staff actor requires a non-empty user.displayName.", 400);
  }

  return Object.freeze({
    actorAccountId: idResult.data,
    actorRole: user.role,
    actorLabel: labelResult.data,
  });
}

function isPlainObject(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function validateMetadataNode(value, depth, seen) {
  if (value === null) return;

  const valueType = typeof value;
  if (valueType === "string" || valueType === "boolean") return;
  if (valueType === "number") {
    if (!Number.isFinite(value)) {
      throw new AppError("Audit metadata must contain only finite JSON numbers.", 400);
    }
    return;
  }

  if (valueType !== "object") {
    throw new AppError(`Audit metadata contains non-JSON value type: ${valueType}.`, 400);
  }

  if (depth > MAX_METADATA_DEPTH) {
    throw new AppError(
      `Audit metadata exceeds maximum nesting depth of ${MAX_METADATA_DEPTH}.`,
      400
    );
  }

  if (seen.has(value)) {
    throw new AppError("Audit metadata must not contain circular references.", 400);
  }
  seen.add(value);

  if (Array.isArray(value)) {
    for (const item of value) {
      if (item === undefined) {
        throw new AppError("Audit metadata arrays must not contain undefined values.", 400);
      }
      validateMetadataNode(item, depth + 1, seen);
    }
    seen.delete(value);
    return;
  }

  if (!isPlainObject(value)) {
    throw new AppError("Audit metadata must contain only plain JSON objects.", 400);
  }

  for (const [key, nestedValue] of Object.entries(value)) {
    if (FORBIDDEN_METADATA_KEYS.has(key.toLowerCase())) {
      throw new AppError(
        `Audit metadata contains forbidden key "${key}". Sensitive credentials and unnecessary guest PII must not be audited.`,
        400
      );
    }
    if (nestedValue === undefined) {
      throw new AppError(`Audit metadata key "${key}" has an undefined value.`, 400);
    }
    validateMetadataNode(nestedValue, depth + 1, seen);
  }

  seen.delete(value);
}

function validateMetadata(metadata) {
  if (metadata === undefined || metadata === null) {
    return undefined;
  }

  if (!isPlainObject(metadata)) {
    throw new AppError("Audit metadata must be a plain JSON object or null.", 400);
  }

  validateMetadataNode(metadata, 1, new Set());

  const serialized = JSON.stringify(metadata);
  if (Buffer.byteLength(serialized, "utf8") > MAX_METADATA_BYTES) {
    throw new AppError(
      `Audit metadata exceeds maximum serialised size of ${MAX_METADATA_BYTES} bytes.`,
      400
    );
  }

  return metadata;
}

function validateRequestId(requestId) {
  if (requestId === undefined || requestId === null) {
    return null;
  }
  if (typeof requestId !== "string") {
    throw new AppError("Audit requestId must be a string when provided.", 400);
  }
  const trimmed = requestId.trim();
  if (trimmed.length === 0) {
    return null;
  }
  if (trimmed.length > MAX_REQUEST_ID_LENGTH) {
    throw new AppError(
      `Audit requestId must be ${MAX_REQUEST_ID_LENGTH} characters or fewer.`,
      400
    );
  }
  return trimmed;
}

/**
 * Verify that `tx` is a Prisma interactive transaction client, NOT the root PrismaClient.
 * Verified on Prisma 7.10.1: root PrismaClient exposes $connect and $disconnect,
 * whereas interactive transaction clients omit both lifecycle methods.
 */
function assertTransactionClient(tx) {
  if (!tx || typeof tx !== "object" || typeof tx.auditEvent?.create !== "function") {
    throw new AppError(
      "recordAuditEvent requires a Prisma interactive transaction client.",
      500
    );
  }

  if (
    tx === prisma ||
    typeof tx.$connect === "function" ||
    typeof tx.$disconnect === "function"
  ) {
    throw new AppError(
      "recordAuditEvent must be called with a Prisma interactive transaction client, not the root Prisma client.",
      500
    );
  }
}

function validateAuditPayload(data) {
  if (!data || typeof data !== "object") {
    throw new AppError("Audit event data is required.", 400);
  }

  const actor = data.actor ?? {
    actorAccountId: data.actorAccountId,
    actorRole: data.actorRole,
    actorLabel: data.actorLabel,
  };

  const { actorAccountId, actorRole, actorLabel } = actor || {};

  if (!VALID_ACTOR_ROLES.has(actorRole)) {
    throw new AppError(`Invalid audit actorRole: ${String(actorRole)}.`, 400);
  }

  const labelResult = nonEmptyTrimmedString.safeParse(actorLabel);
  if (!labelResult.success) {
    throw new AppError("Audit event requires a non-empty actorLabel.", 400);
  }

  let normalizedAccountId = null;
  if (STAFF_ROLES.has(actorRole)) {
    const idResult = nonEmptyTrimmedString.safeParse(actorAccountId);
    if (!idResult.success) {
      throw new AppError(
        `Staff audit actor (${actorRole}) requires a non-empty actorAccountId.`,
        400
      );
    }
    normalizedAccountId = idResult.data;
  } else if (actorAccountId !== null && actorAccountId !== undefined) {
    throw new AppError(
      `Non-staff audit actor (${actorRole}) must have actorAccountId set to null.`,
      400
    );
  }

  if (!VALID_ACTIONS.has(data.action)) {
    throw new AppError(`Unknown audit action: ${String(data.action)}.`, 400);
  }

  if (actorRole === "ANONYMOUS" && !ANONYMOUS_ALLOWED_ACTIONS.has(data.action)) {
    throw new AppError(
      `ANONYMOUS actor is not permitted for audit action "${data.action}".`,
      400
    );
  }

  if (!VALID_ENTITY_TYPES.has(data.entityType)) {
    throw new AppError(`Unknown audit entityType: ${String(data.entityType)}.`, 400);
  }

  const entityIdResult = nonEmptyTrimmedString.safeParse(data.entityId);
  if (!entityIdResult.success) {
    throw new AppError("Audit event requires a non-empty entityId.", 400);
  }

  const normalizedRequestId = validateRequestId(data.requestId);
  const validatedMetadata = validateMetadata(data.metadata);

  return {
    actorAccountId: normalizedAccountId,
    actorRole,
    actorLabel: labelResult.data,
    action: data.action,
    entityType: data.entityType,
    entityId: entityIdResult.data,
    ...(validatedMetadata !== undefined ? { metadata: validatedMetadata } : {}),
    requestId: normalizedRequestId,
  };
}

/**
 * Record an immutable AuditEvent inside the caller's Prisma interactive transaction.
 * Never swallows errors so failures roll back the enclosing business transaction.
 */
export async function recordAuditEvent(tx, data) {
  assertTransactionClient(tx);
  const validated = validateAuditPayload(data);
  return tx.auditEvent.create({ data: validated });
}

/**
 * Record an immutable AuditEvent for non-mutating security events (e.g. unauthenticated LOGIN_FAILED)
 * that have no enclosing business mutation. Opens its own interactive transaction and delegates.
 */
export async function recordStandaloneAuditEvent(data) {
  validateAuditPayload(data);
  return prisma.$transaction((tx) => recordAuditEvent(tx, data));
}
