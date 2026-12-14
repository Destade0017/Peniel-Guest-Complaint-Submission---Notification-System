import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { z } from "zod";
import prisma from "../db/prisma.js";
import { env } from "../config/env.js";
import { AppError } from "../utils/app-error.js";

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
