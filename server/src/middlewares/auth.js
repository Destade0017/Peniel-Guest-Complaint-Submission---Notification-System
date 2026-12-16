import jwt from "jsonwebtoken";
import prisma from "../db/prisma.js";
import { env } from "../config/env.js";
import { AppError } from "../utils/app-error.js";

export async function requireAuth(req, res, next) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) {
    return next(new AppError("Authentication required.", 401));
  }

  const token = header.slice("Bearer ".length).trim();
  if (!token) {
    return next(new AppError("Authentication required.", 401));
  }

  try {
    const decoded = jwt.verify(token, env.JWT_SECRET);
    const account = await prisma.staffAccount.findUnique({
      where: { id: decoded.sub },
      select: {
        id: true,
        email: true,
        role: true,
        departmentKey: true,
        displayName: true,
        isActive: true,
        tokenVersion: true,
        mustChangePassword: true,
        department: {
          select: {
            key: true,
            isActive: true,
            isAssignable: true,
            isLegacy: true,
          },
        },
      },
    });

    if (
      !account ||
      !account.isActive ||
      typeof decoded.tokenVersion !== "number" ||
      !Number.isInteger(decoded.tokenVersion) ||
      decoded.tokenVersion !== account.tokenVersion
    ) {
      return next(new AppError("Invalid or expired session.", 401));
    }

    if (account.role === "DEPARTMENT" && (!account.departmentKey || (account.department && !account.department.isActive))) {
      return next(new AppError("Invalid or expired session.", 401));
    }

    const { tokenVersion: _ignoredTokenVersion, ...safeAccount } = account;
    req.user = safeAccount;
    return next();
  } catch {
    return next(new AppError("Invalid or expired session.", 401));
  }
}

export function requirePasswordChanged(req, res, next) {
  if (req.user?.mustChangePassword) {
    return next(
      new AppError("Password change required before accessing this resource.", 403)
    );
  }
  return next();
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return next(new AppError("You do not have permission to perform this action.", 403));
    }
    return next();
  };
}
