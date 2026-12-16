import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { z } from "zod";
import prisma from "../db/prisma.js";
import { env } from "../config/env.js";
import { AppError } from "../utils/app-error.js";
import { passwordPolicySchema } from "../utils/password-policy.js";
import {
  ANONYMOUS_ACTOR,
  AUDIT_ACTIONS,
  AUDIT_ENTITY_TYPES,
  buildStaffActor,
  recordAuditEvent,
} from "./audit.service.js";

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address."),
  password: z.string().min(1, "Password is required."),
});

export async function loginStaff(
  rawInput,
  {
    requestId,
    now = () => new Date(),
    maxFailedLogins = env.AUTH_MAX_FAILED_LOGINS,
    lockoutMinutes = env.AUTH_LOCKOUT_MINUTES,
    auditRecorder = recordAuditEvent,
  } = {}
) {
  const parsed = loginSchema.safeParse(rawInput ?? {});
  if (!parsed.success) {
    throw new AppError("Invalid login credentials.", 400);
  }

  const { email, password } = parsed.data;

  const txResult = await prisma.$transaction(async (tx) => {
    const lockedRows = await tx.$queryRaw`
      SELECT "id" FROM "StaffAccount" WHERE "email" = ${email} FOR UPDATE
    `;

    if (!Array.isArray(lockedRows) || lockedRows.length === 0) {
      await auditRecorder(tx, {
        actor: ANONYMOUS_ACTOR,
        action: AUDIT_ACTIONS.LOGIN_FAILED,
        entityType: AUDIT_ENTITY_TYPES.STAFF_ACCOUNT,
        entityId: "unknown",
        metadata: { reason: "UNKNOWN_ACCOUNT" },
        requestId,
      });
      return { ok: false };
    }

    const account = await tx.staffAccount.findUnique({
      where: { id: lockedRows[0].id },
      include: {
        department: {
          select: {
            key: true,
            isActive: true,
          },
        },
      },
    });

    if (!account || !account.isActive) {
      await auditRecorder(tx, {
        actor: ANONYMOUS_ACTOR,
        action: AUDIT_ACTIONS.LOGIN_FAILED,
        entityType: AUDIT_ENTITY_TYPES.STAFF_ACCOUNT,
        entityId: account ? account.id : "unknown",
        metadata: { reason: "ACCOUNT_INACTIVE" },
        requestId,
      });
      return { ok: false };
    }

    if (
      account.role === "DEPARTMENT" &&
      (!account.departmentKey || !account.department || !account.department.isActive)
    ) {
      await auditRecorder(tx, {
        actor: ANONYMOUS_ACTOR,
        action: AUDIT_ACTIONS.LOGIN_FAILED,
        entityType: AUDIT_ENTITY_TYPES.STAFF_ACCOUNT,
        entityId: account.id,
        metadata: { reason: "DEPARTMENT_INACTIVE" },
        requestId,
      });
      return { ok: false };
    }

    const currentTime = now();
    if (account.lockedUntil && account.lockedUntil > currentTime) {
      await auditRecorder(tx, {
        actor: ANONYMOUS_ACTOR,
        action: AUDIT_ACTIONS.LOGIN_FAILED,
        entityType: AUDIT_ENTITY_TYPES.STAFF_ACCOUNT,
        entityId: account.id,
        metadata: {
          reason: "ACCOUNT_LOCKED",
          failedLoginCount: account.failedLoginCount,
          locked: true,
        },
        requestId,
      });
      return { ok: false };
    }

    // If a prior lockout expired, start a fresh attempt window
    const baseFailedCount =
      account.lockedUntil && account.lockedUntil <= currentTime ? 0 : account.failedLoginCount;

    const matches = await bcrypt.compare(password, account.passwordHash);
    if (!matches) {
      const nextFailedCount = baseFailedCount + 1;
      const shouldLock = nextFailedCount >= maxFailedLogins;
      const nextLockedUntil = shouldLock
        ? new Date(currentTime.getTime() + lockoutMinutes * 60 * 1000)
        : null;

      await tx.staffAccount.update({
        where: { id: account.id },
        data: {
          failedLoginCount: nextFailedCount,
          lockedUntil: nextLockedUntil,
        },
      });

      await auditRecorder(tx, {
        actor: ANONYMOUS_ACTOR,
        action: AUDIT_ACTIONS.LOGIN_FAILED,
        entityType: AUDIT_ENTITY_TYPES.STAFF_ACCOUNT,
        entityId: account.id,
        metadata: {
          reason: "INVALID_CREDENTIALS",
          failedLoginCount: nextFailedCount,
          locked: shouldLock,
        },
        requestId,
      });
      return { ok: false };
    }

    await tx.staffAccount.update({
      where: { id: account.id },
      data: {
        failedLoginCount: 0,
        lockedUntil: null,
        lastLoginAt: currentTime,
      },
    });

    await auditRecorder(tx, {
      actor: buildStaffActor(account),
      action: AUDIT_ACTIONS.LOGIN_SUCCEEDED,
      entityType: AUDIT_ENTITY_TYPES.STAFF_ACCOUNT,
      entityId: account.id,
      metadata: {
        tokenVersion: account.tokenVersion,
        mustChangePassword: Boolean(account.mustChangePassword),
      },
      requestId,
    });

    return { ok: true, account };
  });

  if (!txResult.ok) {
    throw new AppError("Invalid email or password.", 401);
  }

  const { account } = txResult;
  const payload = {
    sub: account.id,
    role: account.role,
    departmentKey: account.departmentKey,
    displayName: account.displayName,
    tokenVersion: account.tokenVersion,
  };

  const token = jwt.sign(payload, env.JWT_SECRET, { expiresIn: env.JWT_EXPIRES_IN });

  return {
    token,
    user: {
      id: account.id,
      email: account.email,
      role: account.role,
      departmentKey: account.departmentKey,
      displayName: account.displayName,
      mustChangePassword: account.mustChangePassword,
    },
  };
}

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Current password is required."),
  newPassword: passwordPolicySchema,
});

export async function changeStaffPassword(
  accountId,
  rawInput,
  { requestId, auditRecorder = recordAuditEvent } = {}
) {
  const parsed = changePasswordSchema.safeParse(rawInput ?? {});
  if (!parsed.success) {
    const errors = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0] ? String(issue.path[0]) : "newPassword";
      if (!errors[field]) errors[field] = issue.message;
    }
    throw new AppError("Please correct the highlighted fields.", 400, errors);
  }

  const { currentPassword, newPassword } = parsed.data;
  if (currentPassword === newPassword) {
    throw new AppError("New password must be different from your current password.", 400, {
      newPassword: "New password must be different from your current password.",
    });
  }

  await prisma.$transaction(async (tx) => {
    const lockedRows = await tx.$queryRaw`
      SELECT "id" FROM "StaffAccount" WHERE "id" = ${accountId} FOR UPDATE
    `;
    if (!Array.isArray(lockedRows) || lockedRows.length === 0) {
      throw new AppError("Account not found or inactive.", 401);
    }

    const account = await tx.staffAccount.findUnique({
      where: { id: accountId },
      select: {
        id: true,
        role: true,
        displayName: true,
        passwordHash: true,
        isActive: true,
        tokenVersion: true,
        mustChangePassword: true,
      },
    });
    if (!account || !account.isActive) {
      throw new AppError("Account not found or inactive.", 401);
    }

    const matches = await bcrypt.compare(currentPassword, account.passwordHash);
    if (!matches) {
      throw new AppError("Current password is incorrect.", 401);
    }

    const newHash = await bcrypt.hash(newPassword, 10);
    const now = new Date();
    const nextTokenVersion = account.tokenVersion + 1;

    await tx.staffAccount.update({
      where: { id: account.id },
      data: {
        passwordHash: newHash,
        mustChangePassword: false,
        passwordChangedAt: now,
        tokenVersion: { increment: 1 },
      },
    });

    await auditRecorder(tx, {
      actor: buildStaffActor(account),
      action: AUDIT_ACTIONS.ACCOUNT_PASSWORD_CHANGED,
      entityType: AUDIT_ENTITY_TYPES.STAFF_ACCOUNT,
      entityId: account.id,
      metadata: {
        tokenVersion: nextTokenVersion,
        clearedMustChangePassword: Boolean(account.mustChangePassword),
      },
      requestId,
    });
  });

  return { message: "Password updated successfully. Please sign in again." };
}
