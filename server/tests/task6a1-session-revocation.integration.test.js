import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import request from "supertest";
import { describe, it, expect, beforeEach, afterAll } from "vitest";
import app from "../src/app.js";
import prisma from "../src/db/prisma.js";
import { env } from "../src/config/env.js";
import { seedDepartments } from "../prisma/seed-departments.js";
import { seedStaffAccounts } from "../prisma/seed-staff.js";
import { changeStaffPassword } from "../src/services/auth.service.js";
import { cleanTestDatabase } from "./helpers/test-db-cleanup.js";

describe("Task 6A-1 — Session Revocation, Forced Password Change & Inactive Department Login", () => {
  let mgmt;
  let facilityAcct;

  beforeEach(async () => {
    await cleanTestDatabase(prisma);
    await seedDepartments({
      extraLegacyKeys: ["MAINTENANCE", "RESERVATIONS", "FINANCE", "FACILITIES"],
    });
    await seedStaffAccounts({ password: "TestPassword123!" });

    const passwordHash = await bcrypt.hash("TestPassword123!", 10);
    facilityAcct = await prisma.staffAccount.create({
      data: {
        email: "facility@peniel.example",
        passwordHash,
        role: "DEPARTMENT",
        departmentKey: "FACILITY",
        displayName: "Facility Department",
        isActive: true,
      },
    });

    mgmt = await prisma.staffAccount.findUnique({
      where: { email: "management@peniel.example" },
    });
  });

  afterAll(async () => {
    await cleanTestDatabase(prisma);
    await prisma.$disconnect();
  });

  describe("1. JWT tokenVersion enforcement", () => {
    it("embeds tokenVersion in newly issued JWTs, accepts matching versions, and rejects missing/invalid/mismatched tokenVersion with 401", async () => {
      const loginRes = await request(app).post("/api/v1/auth/login").send({
        email: "management@peniel.example",
        password: "TestPassword123!",
      });
      expect(loginRes.status).toBe(200);
      expect(loginRes.body.data.user.mustChangePassword).toBe(false);

      const token = loginRes.body.data.token;
      const decoded = jwt.verify(token, env.JWT_SECRET);
      expect(decoded.tokenVersion).toBe(1);

      // Valid matching tokenVersion -> 200
      const meOk = await request(app)
        .get("/api/v1/auth/me")
        .set("Authorization", `Bearer ${token}`);
      expect(meOk.status).toBe(200);
      expect(meOk.body.data.mustChangePassword).toBe(false);

      // Legacy token missing tokenVersion -> 401
      const legacyToken = jwt.sign(
        { sub: mgmt.id, role: mgmt.role, departmentKey: null, displayName: mgmt.displayName },
        env.JWT_SECRET,
        { expiresIn: "1h" }
      );
      expect(
        (await request(app).get("/api/v1/auth/me").set("Authorization", `Bearer ${legacyToken}`))
          .status
      ).toBe(401);

      // Non-numeric tokenVersion -> 401
      const nonNumericToken = jwt.sign(
        { sub: mgmt.id, role: mgmt.role, tokenVersion: "1" },
        env.JWT_SECRET,
        { expiresIn: "1h" }
      );
      expect(
        (
          await request(app)
            .get("/api/v1/auth/me")
            .set("Authorization", `Bearer ${nonNumericToken}`)
        ).status
      ).toBe(401);

      // Mismatched tokenVersion -> 401
      const staleToken = jwt.sign(
        { sub: mgmt.id, role: mgmt.role, tokenVersion: 99 },
        env.JWT_SECRET,
        { expiresIn: "1h" }
      );
      expect(
        (await request(app).get("/api/v1/auth/me").set("Authorization", `Bearer ${staleToken}`))
          .status
      ).toBe(401);
    });
  });

  describe("2. Password change transaction, session revocation & audit rollback", () => {
    it("increments tokenVersion, populates passwordChangedAt, revokes old JWT immediately, records safe audit, and forces fresh login", async () => {
      const loginRes = await request(app).post("/api/v1/auth/login").send({
        email: "management@peniel.example",
        password: "TestPassword123!",
      });
      const oldToken = loginRes.body.data.token;

      const changeRes = await request(app)
        .post("/api/v1/auth/change-password")
        .set("Authorization", `Bearer ${oldToken}`)
        .set("X-Request-Id", "req-pw-change")
        .send({
          currentPassword: "TestPassword123!",
          newPassword: "RotatedPassword#2026!",
        });

      expect(changeRes.status).toBe(200);
      expect(changeRes.body.message).toMatch(/sign in again/i);
      expect(changeRes.body.token).toBeUndefined();
      expect(changeRes.body.data?.token).toBeUndefined();

      const updatedAcct = await prisma.staffAccount.findUnique({ where: { id: mgmt.id } });
      expect(updatedAcct.tokenVersion).toBe(2);
      expect(updatedAcct.mustChangePassword).toBe(false);
      expect(updatedAcct.passwordChangedAt).toBeInstanceOf(Date);

      // Previous JWT is immediately rejected on /auth/me and /staff/*
      expect(
        (await request(app).get("/api/v1/auth/me").set("Authorization", `Bearer ${oldToken}`))
          .status
      ).toBe(401);
      expect(
        (
          await request(app)
            .get("/api/v1/staff/feedback")
            .set("Authorization", `Bearer ${oldToken}`)
        ).status
      ).toBe(401);

      // Audit event written without password/token/PII
      const audits = await prisma.auditEvent.findMany({
        where: {
          entityType: "STAFF_ACCOUNT",
          entityId: mgmt.id,
          action: "ACCOUNT_PASSWORD_CHANGED",
        },
      });
      expect(audits).toHaveLength(1);
      expect(audits[0].metadata).toEqual({
        tokenVersion: 2,
        clearedMustChangePassword: false,
      });
      const serialized = JSON.stringify(audits);
      expect(serialized).not.toContain("RotatedPassword#2026!");
      expect(serialized).not.toContain("TestPassword123!");
      expect(serialized).not.toContain("management@peniel.example");

      // Fresh login with new password issues tokenVersion 2 and succeeds
      const freshLogin = await request(app).post("/api/v1/auth/login").send({
        email: "management@peniel.example",
        password: "RotatedPassword#2026!",
      });
      expect(freshLogin.status).toBe(200);
      const freshDecoded = jwt.verify(freshLogin.body.data.token, env.JWT_SECRET);
      expect(freshDecoded.tokenVersion).toBe(2);
    });

    it("rolls back passwordHash, tokenVersion, mustChangePassword and passwordChangedAt if audit fails", async () => {
      await prisma.staffAccount.update({
        where: { id: mgmt.id },
        data: { mustChangePassword: true },
      });
      const before = await prisma.staffAccount.findUnique({ where: { id: mgmt.id } });

      await expect(
        changeStaffPassword(
          mgmt.id,
          {
            currentPassword: "TestPassword123!",
            newPassword: "RolledBackPass#2026!",
          },
          {
            auditRecorder: async () => {
              throw new Error("Simulated password audit failure");
            },
          }
        )
      ).rejects.toThrow("Simulated password audit failure");

      const after = await prisma.staffAccount.findUnique({ where: { id: mgmt.id } });
      expect(after.passwordHash).toBe(before.passwordHash);
      expect(after.tokenVersion).toBe(before.tokenVersion);
      expect(after.mustChangePassword).toBe(true);
      expect(after.passwordChangedAt).toBeNull();
    });
  });

  describe("3. Forced password change (mustChangePassword) enforcement", () => {
    it("allows /auth/me and /auth/change-password, blocks all /api/v1/staff/* with 403, and restores access after password change + re-login", async () => {
      await prisma.staffAccount.update({
        where: { id: mgmt.id },
        data: { mustChangePassword: true },
      });

      const loginRes = await request(app).post("/api/v1/auth/login").send({
        email: "management@peniel.example",
        password: "TestPassword123!",
      });
      expect(loginRes.status).toBe(200);
      expect(loginRes.body.data.user.mustChangePassword).toBe(true);
      const token = loginRes.body.data.token;

      // /auth/me remains accessible and reports mustChangePassword: true
      const meRes = await request(app)
        .get("/api/v1/auth/me")
        .set("Authorization", `Bearer ${token}`);
      expect(meRes.status).toBe(200);
      expect(meRes.body.data.mustChangePassword).toBe(true);

      // Operational staff endpoints blocked with 403
      expect(
        (
          await request(app)
            .get("/api/v1/staff/complaints")
            .set("Authorization", `Bearer ${token}`)
        ).status
      ).toBe(403);
      expect(
        (
          await request(app)
            .get("/api/v1/staff/feedback")
            .set("Authorization", `Bearer ${token}`)
        ).status
      ).toBe(403);

      // Public guest routes remain unaffected
      expect((await request(app).get("/api/v1/complaints/categories")).status).toBe(200);

      // /auth/change-password remains accessible and clears mustChangePassword
      const changeRes = await request(app)
        .post("/api/v1/auth/change-password")
        .set("Authorization", `Bearer ${token}`)
        .send({
          currentPassword: "TestPassword123!",
          newPassword: "ForcedChange#2026!",
        });
      expect(changeRes.status).toBe(200);

      // Old token revoked -> 401
      expect(
        (
          await request(app)
            .get("/api/v1/staff/feedback")
            .set("Authorization", `Bearer ${token}`)
        ).status
      ).toBe(401);

      // Re-login with new password unlocks /staff/*
      const freshLogin = await request(app).post("/api/v1/auth/login").send({
        email: "management@peniel.example",
        password: "ForcedChange#2026!",
      });
      expect(freshLogin.status).toBe(200);
      expect(freshLogin.body.data.user.mustChangePassword).toBe(false);

      expect(
        (
          await request(app)
            .get("/api/v1/staff/feedback")
            .set("Authorization", `Bearer ${freshLogin.body.data.token}`)
        ).status
      ).toBe(200);
    });
  });

  describe("4. Inactive department & inactive account login protection", () => {
    it("rejects login for DEPARTMENT accounts with an inactive department using generic 401 and preserves inactive-account checks", async () => {
      // Active department login succeeds
      const okLogin = await request(app).post("/api/v1/auth/login").send({
        email: "facility@peniel.example",
        password: "TestPassword123!",
      });
      expect(okLogin.status).toBe(200);
      const deptToken = okLogin.body.data.token;

      // Deactivate department -> both login and existing token rejected with 401
      await prisma.department.update({
        where: { key: "FACILITY" },
        data: { isActive: false },
      });

      const blockedLogin = await request(app).post("/api/v1/auth/login").send({
        email: "facility@peniel.example",
        password: "TestPassword123!",
      });
      expect(blockedLogin.status).toBe(401);
      expect(blockedLogin.body.message).toBe("Invalid email or password.");

      expect(
        (
          await request(app)
            .get("/api/v1/staff/feedback")
            .set("Authorization", `Bearer ${deptToken}`)
        ).status
      ).toBe(401);

      // Reactivate department, deactivate account -> rejected with generic 401
      await prisma.department.update({
        where: { key: "FACILITY" },
        data: { isActive: true },
      });
      await prisma.staffAccount.update({
        where: { id: facilityAcct.id },
        data: { isActive: false },
      });

      const inactiveAcctLogin = await request(app).post("/api/v1/auth/login").send({
        email: "facility@peniel.example",
        password: "TestPassword123!",
      });
      expect(inactiveAcctLogin.status).toBe(401);
      expect(inactiveAcctLogin.body.message).toBe("Invalid email or password.");
    });
  });
});
