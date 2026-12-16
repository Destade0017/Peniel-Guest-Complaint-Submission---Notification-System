import bcrypt from "bcryptjs";
import { z } from "zod";
import prisma from "../db/prisma.js";
import { AppError } from "../utils/app-error.js";
import { logger } from "../utils/logger.js";
import { passwordPolicySchema } from "../utils/password-policy.js";
import {
  AUDIT_ACTIONS,
  AUDIT_ENTITY_TYPES,
  buildStaffActor,
  recordAuditEvent,
} from "./audit.service.js";

const ALLOWED_STAFF_ROLES = Object.freeze(["MANAGEMENT", "FRONT_DESK", "DEPARTMENT"]);
// Dedicated transaction-scoped advisory lock key for Management deactivation serialization
const MANAGEMENT_LIFECYCLE_LOCK_KEY = 60201;

// Strictly omits passwordHash, tokenVersion, and failedLoginCount at the Prisma query level
const STAFF_ACCOUNT_SAFE_SELECT = Object.freeze({
  id: true,
  email: true,
  role: true,
  departmentKey: true,
  department: {
    select: {
      key: true,
      name: true,
      isActive: true,
      isAssignable: true,
      isLegacy: true,
    },
  },
  displayName: true,
  isActive: true,
  mustChangePassword: true,
  lockedUntil: true,
  passwordChangedAt: true,
  lastLoginAt: true,
  deactivatedAt: true,
  createdAt: true,
  updatedAt: true,
});

function toSafeAccountView(account, now = new Date()) {
  return {
    ...account,
    isLocked: Boolean(account.lockedUntil && account.lockedUntil > now),
  };
}

function assertManagementRole(user) {
  if (!user || user.isActive === false || user.role !== "MANAGEMENT") {
    throw new AppError("Only Management can administer staff accounts.", 403);
  }
}

function formatZodErrors(zodError, fallbackField = "body") {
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

const optionalBooleanQuery = z.preprocess((val) => {
  if (val === undefined || val === null || val === "") return undefined;
  if (typeof val === "boolean") return val;
  if (typeof val === "string") {
    const lower = val.trim().toLowerCase();
    if (lower === "true") return true;
    if (lower === "false") return false;
  }
  return val;
}, z.boolean({ error: "isActive filter must be true or false." }).optional());

const listAccountsQuerySchema = z.object({
  page: strictPositiveIntQuery(1, 10000, "page"),
  pageSize: strictPositiveIntQuery(20, 100, "pageSize"),
  role: z.enum(ALLOWED_STAFF_ROLES, { error: "Invalid role filter." }).optional(),
  isActive: optionalBooleanQuery,
  departmentKey: z
    .string({ error: "Invalid departmentKey filter." })
    .trim()
    .toUpperCase()
    .min(1)
    .max(64)
    .optional(),
});

const optionalDepartmentKeySchema = z.preprocess(
  (val) => {
    if (val === undefined || val === null) return null;
    if (typeof val === "string") {
      const trimmed = val.trim().toUpperCase();
      return trimmed === "" ? null : trimmed;
    }
    return val;
  },
  z
    .string({ error: "departmentKey must be a string." })
    .min(1, "departmentKey must not be empty.")
    .max(64, "departmentKey is too long.")
    .nullable()
);

const createStaffAccountSchema = z.object({
  email: z
    .string({ error: "Email address is required." })
    .trim()
    .toLowerCase()
    .max(254, "Email address is too long.")
    .email("Enter a valid email address."),
  displayName: z
    .string({ error: "Display name is required." })
    .trim()
    .min(2, "Display name must be at least 2 characters.")
    .max(100, "Display name must be 100 characters or fewer."),
  role: z.enum(ALLOWED_STAFF_ROLES, {
    error: "Role must be MANAGEMENT, FRONT_DESK, or DEPARTMENT.",
  }),
  departmentKey: optionalDepartmentKeySchema.optional().default(null),
  temporaryPassword: passwordPolicySchema,
});

const updateStaffAccountSchema = z
  .object({
    displayName: z
      .string({ error: "Display name is required." })
      .trim()
      .min(2, "Display name must be at least 2 characters.")
      .max(100, "Display name must be 100 characters or fewer."),
  })
  .strict();

const resetPasswordSchema = z
  .object({
    temporaryPassword: passwordPolicySchema,
  })
  .strict();

function isUniqueEmailConstraintError(error) {
  if (error?.code !== "P2002") return false;
  if (Array.isArray(error?.meta?.target) && error.meta.target.includes("email")) return true;
  if (String(error?.meta?.target || "").includes("email")) return true;
  const driverFields = error?.meta?.driverAdapterError?.cause?.constraint?.fields;
  if (Array.isArray(driverFields) && driverFields.includes("email")) return true;
  return String(error?.message || "").includes("email");
}

export async function listStaffAccounts(user, rawQuery = {}) {
  assertManagementRole(user);

  const cleanedQuery = {};
  for (const [key, value] of Object.entries(rawQuery || {})) {
    if (value !== "" && value !== undefined && value !== null) {
      cleanedQuery[key] = value;
    }
  }

  const parsed = listAccountsQuerySchema.safeParse(cleanedQuery);
  if (!parsed.success) {
    throw new AppError(
      "Invalid staff account filter parameters.",
      400,
      formatZodErrors(parsed.error, "query")
    );
  }

  const { page, pageSize, role, isActive, departmentKey } = parsed.data;
  const where = {};
  if (role !== undefined) where.role = role;
  if (isActive !== undefined) where.isActive = isActive;
  if (departmentKey !== undefined) where.departmentKey = departmentKey;

  const skip = (page - 1) * pageSize;
  const [total, rows] = await Promise.all([
    prisma.staffAccount.count({ where }),
    prisma.staffAccount.findMany({
      where,
      select: STAFF_ACCOUNT_SAFE_SELECT,
      orderBy: [{ role: "asc" }, { displayName: "asc" }, { id: "asc" }],
      skip,
      take: pageSize,
    }),
  ]);

  const now = new Date();
  return {
    items: rows.map((row) => toSafeAccountView(row, now)),
    pagination: {
      page,
      pageSize,
      total,
      totalPages: total === 0 ? 0 : Math.ceil(total / pageSize),
    },
  };
}

export async function getStaffAccountById(user, accountId) {
  assertManagementRole(user);

  const account = await prisma.staffAccount.findUnique({
    where: { id: accountId },
    select: STAFF_ACCOUNT_SAFE_SELECT,
  });

  if (!account) {
    throw new AppError("Staff account not found.", 404);
  }

  return toSafeAccountView(account);
}

export async function createStaffAccount(
  user,
  rawBody,
  { requestId, auditRecorder = recordAuditEvent } = {}
) {
  assertManagementRole(user);

  const parsed = createStaffAccountSchema.safeParse(rawBody ?? {});
  if (!parsed.success) {
    throw new AppError(
      "Please correct the highlighted fields.",
      400,
      formatZodErrors(parsed.error, "body")
    );
  }

  const { email, displayName, role, departmentKey, temporaryPassword } = parsed.data;

  if (role === "DEPARTMENT" && !departmentKey) {
    throw new AppError("Please correct the highlighted fields.", 400, {
      departmentKey: "Department is required for DEPARTMENT accounts.",
    });
  }

  if (role !== "DEPARTMENT" && departmentKey !== null) {
    throw new AppError("Please correct the highlighted fields.", 400, {
      departmentKey: "Only DEPARTMENT accounts may be assigned to a department.",
    });
  }

  const passwordHash = await bcrypt.hash(temporaryPassword, 10);

  let created;
  try {
    created = await prisma.$transaction(async (tx) => {
      if (role === "DEPARTMENT") {
        const dept = await tx.department.findUnique({
          where: { key: departmentKey },
          select: {
            key: true,
            isActive: true,
            isAssignable: true,
            isLegacy: true,
          },
        });

        if (!dept) {
          throw new AppError("Please correct the highlighted fields.", 400, {
            departmentKey: "Selected department does not exist.",
          });
        }
        if (!dept.isActive || !dept.isAssignable || dept.isLegacy) {
          throw new AppError("Please correct the highlighted fields.", 400, {
            departmentKey:
              "New DEPARTMENT accounts must be assigned to an active, assignable department.",
          });
        }
      }

      const existing = await tx.staffAccount.findUnique({
        where: { email },
        select: { id: true },
      });
      if (existing) {
        throw new AppError("A staff account with this email already exists.", 409);
      }

      const newAccount = await tx.staffAccount.create({
        data: {
          email,
          passwordHash,
          role,
          departmentKey: role === "DEPARTMENT" ? departmentKey : null,
          displayName,
          isActive: true,
          mustChangePassword: true,
          tokenVersion: 1,
          failedLoginCount: 0,
          lockedUntil: null,
        },
        select: STAFF_ACCOUNT_SAFE_SELECT,
      });

      await auditRecorder(tx, {
        actor: buildStaffActor(user),
        action: AUDIT_ACTIONS.ACCOUNT_CREATED,
        entityType: AUDIT_ENTITY_TYPES.STAFF_ACCOUNT,
        entityId: newAccount.id,
        metadata: {
          role: newAccount.role,
          departmentKey: newAccount.departmentKey,
          mustChangePassword: true,
        },
        requestId,
      });

      return newAccount;
    });
  } catch (error) {
    if (isUniqueEmailConstraintError(error)) {
      throw new AppError("A staff account with this email already exists.", 409);
    }
    throw error;
  }

  logger.info("staff_account_created", {
    requestId,
    accountId: created.id,
    role: created.role,
    departmentKey: created.departmentKey,
    actorRole: user.role,
  });

  return toSafeAccountView(created);
}

export async function updateStaffAccount(
  user,
  accountId,
  rawBody,
  { requestId, auditRecorder = recordAuditEvent } = {}
) {
  assertManagementRole(user);

  const parsed = updateStaffAccountSchema.safeParse(rawBody ?? {});
  if (!parsed.success) {
    throw new AppError(
      "Please correct the highlighted fields.",
      400,
      formatZodErrors(parsed.error, "body")
    );
  }

  const { displayName } = parsed.data;

  const updated = await prisma.$transaction(async (tx) => {
    const lockedRows = await tx.$queryRaw`
      SELECT "id" FROM "StaffAccount" WHERE "id" = ${accountId} FOR UPDATE
    `;
    if (!Array.isArray(lockedRows) || lockedRows.length === 0) {
      throw new AppError("Staff account not found.", 404);
    }

    const saved = await tx.staffAccount.update({
      where: { id: accountId },
      data: { displayName },
      select: STAFF_ACCOUNT_SAFE_SELECT,
    });

    await auditRecorder(tx, {
      actor: buildStaffActor(user),
      action: AUDIT_ACTIONS.ACCOUNT_UPDATED,
      entityType: AUDIT_ENTITY_TYPES.STAFF_ACCOUNT,
      entityId: saved.id,
      metadata: {
        updatedFields: ["displayName"],
      },
      requestId,
    });

    return saved;
  });

  logger.info("staff_account_updated", {
    requestId,
    accountId: updated.id,
    actorRole: user.role,
  });

  return toSafeAccountView(updated);
}

export async function deactivateStaffAccount(
  user,
  accountId,
  { requestId, auditRecorder = recordAuditEvent } = {}
) {
  assertManagementRole(user);

  if (accountId === user.id) {
    throw new AppError("You cannot deactivate your own account.", 409);
  }

  const updated = await prisma.$transaction(async (tx) => {
    // Serialize concurrent Management deactivation checks without circular row-lock deadlocks
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${MANAGEMENT_LIFECYCLE_LOCK_KEY}::bigint)`;

    const lockedRows = await tx.$queryRaw`
      SELECT "id" FROM "StaffAccount" WHERE "id" = ${accountId} FOR UPDATE
    `;
    if (!Array.isArray(lockedRows) || lockedRows.length === 0) {
      throw new AppError("Staff account not found.", 404);
    }

    const target = await tx.staffAccount.findUnique({
      where: { id: accountId },
      select: {
        id: true,
        role: true,
        isActive: true,
        tokenVersion: true,
      },
    });
    if (!target) {
      throw new AppError("Staff account not found.", 404);
    }

    if (!target.isActive) {
      throw new AppError("Staff account is already deactivated.", 409);
    }

    if (target.role === "MANAGEMENT") {
      const activeManagementRows = await tx.$queryRaw`
        SELECT "id"
        FROM "StaffAccount"
        WHERE "role" = 'MANAGEMENT'::"StaffRole" AND "isActive" = true
        ORDER BY "id" ASC
        FOR UPDATE
      `;
      if (!Array.isArray(activeManagementRows) || activeManagementRows.length <= 1) {
        throw new AppError("Cannot deactivate the last active Management account.", 409);
      }
    }

    const now = new Date();
    const nextTokenVersion = target.tokenVersion + 1;

    const saved = await tx.staffAccount.update({
      where: { id: target.id },
      data: {
        isActive: false,
        deactivatedAt: now,
        tokenVersion: { increment: 1 },
      },
      select: STAFF_ACCOUNT_SAFE_SELECT,
    });

    await auditRecorder(tx, {
      actor: buildStaffActor(user),
      action: AUDIT_ACTIONS.ACCOUNT_DEACTIVATED,
      entityType: AUDIT_ENTITY_TYPES.STAFF_ACCOUNT,
      entityId: saved.id,
      metadata: {
        tokenVersion: nextTokenVersion,
      },
      requestId,
    });

    return saved;
  });

  logger.info("staff_account_deactivated", {
    requestId,
    accountId: updated.id,
    actorRole: user.role,
  });

  return toSafeAccountView(updated);
}

export async function activateStaffAccount(
  user,
  accountId,
  { requestId, auditRecorder = recordAuditEvent } = {}
) {
  assertManagementRole(user);

  const updated = await prisma.$transaction(async (tx) => {
    const lockedRows = await tx.$queryRaw`
      SELECT "id" FROM "StaffAccount" WHERE "id" = ${accountId} FOR UPDATE
    `;
    if (!Array.isArray(lockedRows) || lockedRows.length === 0) {
      throw new AppError("Staff account not found.", 404);
    }

    const target = await tx.staffAccount.findUnique({
      where: { id: accountId },
      select: {
        id: true,
        isActive: true,
        failedLoginCount: true,
        lockedUntil: true,
      },
    });
    if (!target) {
      throw new AppError("Staff account not found.", 404);
    }

    if (target.isActive) {
      throw new AppError("Staff account is already active.", 409);
    }

    const clearedLockout = Boolean(target.failedLoginCount > 0 || target.lockedUntil !== null);

    // Do not decrease or reset tokenVersion — old sessions remain revoked
    const saved = await tx.staffAccount.update({
      where: { id: target.id },
      data: {
        isActive: true,
        deactivatedAt: null,
        failedLoginCount: 0,
        lockedUntil: null,
      },
      select: STAFF_ACCOUNT_SAFE_SELECT,
    });

    await auditRecorder(tx, {
      actor: buildStaffActor(user),
      action: AUDIT_ACTIONS.ACCOUNT_ACTIVATED,
      entityType: AUDIT_ENTITY_TYPES.STAFF_ACCOUNT,
      entityId: saved.id,
      metadata: {
        clearedLockout,
      },
      requestId,
    });

    return saved;
  });

  logger.info("staff_account_activated", {
    requestId,
    accountId: updated.id,
    actorRole: user.role,
  });

  return toSafeAccountView(updated);
}

export async function resetStaffAccountPassword(
  user,
  accountId,
  rawBody,
  { requestId, auditRecorder = recordAuditEvent } = {}
) {
  assertManagementRole(user);

  const parsed = resetPasswordSchema.safeParse(rawBody ?? {});
  if (!parsed.success) {
    throw new AppError(
      "Please correct the highlighted fields.",
      400,
      formatZodErrors(parsed.error, "temporaryPassword")
    );
  }

  const passwordHash = await bcrypt.hash(parsed.data.temporaryPassword, 10);

  const updated = await prisma.$transaction(async (tx) => {
    const lockedRows = await tx.$queryRaw`
      SELECT "id" FROM "StaffAccount" WHERE "id" = ${accountId} FOR UPDATE
    `;
    if (!Array.isArray(lockedRows) || lockedRows.length === 0) {
      throw new AppError("Staff account not found.", 404);
    }

    const target = await tx.staffAccount.findUnique({
      where: { id: accountId },
      select: {
        id: true,
        tokenVersion: true,
        failedLoginCount: true,
        lockedUntil: true,
      },
    });
    if (!target) {
      throw new AppError("Staff account not found.", 404);
    }

    const now = new Date();
    const nextTokenVersion = target.tokenVersion + 1;
    const clearedLockout = Boolean(target.failedLoginCount > 0 || target.lockedUntil !== null);

    // Do not change isActive or deactivatedAt — deactivated accounts stay deactivated
    const saved = await tx.staffAccount.update({
      where: { id: target.id },
      data: {
        passwordHash,
        mustChangePassword: true,
        tokenVersion: { increment: 1 },
        failedLoginCount: 0,
        lockedUntil: null,
        passwordChangedAt: now,
      },
      select: STAFF_ACCOUNT_SAFE_SELECT,
    });

    await auditRecorder(tx, {
      actor: buildStaffActor(user),
      action: AUDIT_ACTIONS.ACCOUNT_PASSWORD_RESET,
      entityType: AUDIT_ENTITY_TYPES.STAFF_ACCOUNT,
      entityId: saved.id,
      metadata: {
        tokenVersion: nextTokenVersion,
        mustChangePassword: true,
        clearedLockout,
      },
      requestId,
    });

    return saved;
  });

  logger.info("staff_account_password_reset", {
    requestId,
    accountId: updated.id,
    actorRole: user.role,
  });

  return toSafeAccountView(updated);
}
