import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { z } from "zod";
import prisma from "../db/prisma.js";
import { env } from "../config/env.js";
import { AppError } from "../utils/app-error.js";
import { passwordPolicySchema } from "../utils/password-policy.js";

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address."),
  password: z.string().min(1, "Password is required."),
});

export async function loginStaff(rawInput) {
  const parsed = loginSchema.safeParse(rawInput ?? {});
  if (!parsed.success) {
    throw new AppError("Invalid login credentials.", 400);
  }

  const { email, password } = parsed.data;
  const account = await prisma.staffAccount.findUnique({ where: { email } });

  if (!account || !account.isActive) {
    throw new AppError("Invalid email or password.", 401);
  }

  const matches = await bcrypt.compare(password, account.passwordHash);
  if (!matches) {
    throw new AppError("Invalid email or password.", 401);
  }

  const payload = {
    sub: account.id,
    role: account.role,
    departmentKey: account.departmentKey,
    displayName: account.displayName,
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
    },
  };
}

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Current password is required."),
  newPassword: passwordPolicySchema,
});

export async function changeStaffPassword(accountId, rawInput) {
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

  const account = await prisma.staffAccount.findUnique({ where: { id: accountId } });
  if (!account || !account.isActive) {
    throw new AppError("Account not found or inactive.", 401);
  }

  const matches = await bcrypt.compare(currentPassword, account.passwordHash);
  if (!matches) {
    throw new AppError("Current password is incorrect.", 401);
  }

  const newHash = await bcrypt.hash(newPassword, 10);
  await prisma.staffAccount.update({
    where: { id: account.id },
    data: { passwordHash: newHash },
  });

  return { message: "Password updated successfully." };
}
