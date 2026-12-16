import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import request from "supertest";
import { describe, it, expect, beforeEach, afterAll } from "vitest";
import app from "../src/app.js";
import prisma from "../src/db/prisma.js";
import { seedDepartments } from "../prisma/seed-departments.js";
import { seedStaffAccounts } from "../prisma/seed-staff.js";
import {
  activateStaffAccount,
  deactivateStaffAccount,
  resetStaffAccountPassword,
  updateStaffAccount,
} from "../src/services/staff-account.service.js";
import { cleanTestDatabase } from "./helpers/test-db-cleanup.js";

async function loginAs(email, password = "TestPassword123!") {
  const res = await request(app).post("/api/v1/auth/login").send({ email, password });
  expect(res.status).toBe(200);
  return res.body.data.token;
}

describe("Task 6B-2 — Management Staff Account Lifecycle Administration", () => {
  let mgmt;
  let frontDesk;
  let facilityAcct;
  let mgmtToken;
  let frontDeskToken;
  let facilityToken;

  beforeEach(async () => {
    await cleanTestDatabase(prisma);
    await seedDepartments({
      extraLegacyKeys: ["MAINTENANCE", "RESERVATIONS", "FINANCE", "FACILITIES"],
    });
    await seedStaffAccounts({ password: "TestPassword123!" });

    const passwordHash = await bcrypt.hash("TestPassword123!", 10);
    frontDesk = await prisma.staffAccount.create({
      data: {
        email: "frontdesk@peniel.example",
        passwordHash,
        role: "FRONT_DESK",
        departmentKey: null,
        displayName: "Front Desk",
        isActive: true,
      },
    });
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

    mgmt = await prisma.staffAccount.findUnique({ where: { email: "management@peniel.example" } });
    mgmtToken = await loginAs("management@peniel.example");
    frontDeskToken = await loginAs("frontdesk@peniel.example");
    facilityToken = await loginAs("facility@peniel.example");
  });

  afterAll(async () => {
    await cleanTestDatabase(prisma);
    await prisma.$disconnect();
  });

  describe("1. Authorization across all 4 lifecycle endpoints", () => {
    it("enforces 401 unauthenticated and 403 for FRONT_DESK, DEPARTMENT, and Management with mustChangePassword=true", async () => {
      // Unauthenticated -> 401
      expect((await request(app).patch(`/api/v1/staff/accounts/${frontDesk.id}`).send({ displayName: "X" })).status).toBe(401);
      expect((await request(app).post(`/api/v1/staff/accounts/${frontDesk.id}/deactivate`)).status).toBe(401);
      expect((await request(app).post(`/api/v1/staff/accounts/${frontDesk.id}/activate`)).status).toBe(401);
      expect((await request(app).post(`/api/v1/staff/accounts/${frontDesk.id}/reset-password`).send({ temporaryPassword: "ValidReset#2026!" })).status).toBe(401);

      // FRONT_DESK & DEPARTMENT -> 403
      for (const token of [frontDeskToken, facilityToken]) {
        expect(
          (await request(app).patch(`/api/v1/staff/accounts/${frontDesk.id}`).set("Authorization", `Bearer ${token}`).send({ displayName: "Blocked" })).status
        ).toBe(403);
        expect(
          (await request(app).post(`/api/v1/staff/accounts/${frontDesk.id}/deactivate`).set("Authorization", `Bearer ${token}`)).status
        ).toBe(403);
        expect(
          (await request(app).post(`/api/v1/staff/accounts/${frontDesk.id}/activate`).set("Authorization", `Bearer ${token}`)).status
        ).toBe(403);
        expect(
          (await request(app).post(`/api/v1/staff/accounts/${frontDesk.id}/reset-password`).set("Authorization", `Bearer ${token}`).send({ temporaryPassword: "ValidReset#2026!" })).status
        ).toBe(403);
      }

      // MANAGEMENT with mustChangePassword=true -> 403
      await prisma.staffAccount.update({ where: { id: mgmt.id }, data: { mustChangePassword: true } });
      expect(
        (await request(app).patch(`/api/v1/staff/accounts/${frontDesk.id}`).set("Authorization", `Bearer ${mgmtToken}`).send({ displayName: "Blocked" })).status
      ).toBe(403);
    });
  });

  describe("2. Metadata update (PATCH /api/v1/staff/accounts/:id)", () => {
    it("updates displayName, rejects invalid/protected fields, returns 404 on missing ID, audits, and rolls back on audit failure", async () => {
      const okRes = await request(app)
        .patch(`/api/v1/staff/accounts/${frontDesk.id}`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .set("X-Request-Id", "req-upd-fd")
        .send({ displayName: "Front Desk Reception" });

      expect(okRes.status).toBe(200);
      expect(okRes.body.data.displayName).toBe("Front Desk Reception");
      expect(okRes.body.data.passwordHash).toBeUndefined();
      expect(okRes.body.data.tokenVersion).toBeUndefined();

      const audits = await prisma.auditEvent.findMany({
        where: { entityType: "STAFF_ACCOUNT", entityId: frontDesk.id, action: "ACCOUNT_UPDATED" },
      });
      expect(audits).toHaveLength(1);
      expect(audits[0].metadata).toEqual({ updatedFields: ["displayName"] });

      // Rejects empty displayName and protected fields
      for (const badBody of [
        { displayName: "" },
        { displayName: "A" },
        { displayName: "Valid Name", role: "MANAGEMENT" },
        { displayName: "Valid Name", departmentKey: "FACILITY" },
        { displayName: "Valid Name", email: "new@peniel.example" },
        { displayName: "Valid Name", isActive: false },
        { displayName: "Valid Name", tokenVersion: 99 },
        { displayName: "Valid Name", mustChangePassword: false },
        { displayName: "Valid Name", passwordHash: "fake" },
      ]) {
        const res = await request(app)
          .patch(`/api/v1/staff/accounts/${frontDesk.id}`)
          .set("Authorization", `Bearer ${mgmtToken}`)
          .send(badBody);
        expect(res.status, `Expected 400 for ${JSON.stringify(badBody)}`).toBe(400);
      }

      // Nonexistent -> 404
      expect(
        (
          await request(app)
            .patch(`/api/v1/staff/accounts/${crypto.randomUUID()}`)
            .set("Authorization", `Bearer ${mgmtToken}`)
            .send({ displayName: "Missing" })
        ).status
      ).toBe(404);

      // Audit failure rolls back displayName
      await expect(
        updateStaffAccount(
          mgmt,
          frontDesk.id,
          { displayName: "Should Roll Back" },
          {
            auditRecorder: async () => {
              throw new Error("Simulated update audit failure");
            },
          }
        )
      ).rejects.toThrow("Simulated update audit failure");

      const unchanged = await prisma.staffAccount.findUnique({ where: { id: frontDesk.id } });
      expect(unchanged.displayName).toBe("Front Desk Reception");
    });
  });

  describe("3. Deactivation, self-deactivation, last-active-Management & concurrent race", () => {
    it("deactivates eligible account, revokes old JWT immediately, blocks self-deactivation & repeated deactivation, and rolls back on audit failure", async () => {
      // Self-deactivation -> 409
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/accounts/${mgmt.id}/deactivate`)
            .set("Authorization", `Bearer ${mgmtToken}`)
        ).status
      ).toBe(409);

      // Nonexistent -> 404
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/accounts/${crypto.randomUUID()}/deactivate`)
            .set("Authorization", `Bearer ${mgmtToken}`)
        ).status
      ).toBe(404);

      // Audit failure rolls back deactivation
      await expect(
        deactivateStaffAccount(mgmt, frontDesk.id, {
          auditRecorder: async () => {
            throw new Error("Simulated deactivate audit error");
          },
        })
      ).rejects.toThrow("Simulated deactivate audit error");
      const stillActive = await prisma.staffAccount.findUnique({ where: { id: frontDesk.id } });
      expect(stillActive.isActive).toBe(true);
      expect(stillActive.tokenVersion).toBe(1);

      // Valid deactivation revokes old JWT immediately
      const deactRes = await request(app)
        .post(`/api/v1/staff/accounts/${frontDesk.id}/deactivate`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .set("X-Request-Id", "req-deact-fd");
      expect(deactRes.status).toBe(200);
      expect(deactRes.body.data.isActive).toBe(false);
      expect(deactRes.body.data.deactivatedAt).toBeTruthy();

      const dbDeact = await prisma.staffAccount.findUnique({ where: { id: frontDesk.id } });
      expect(dbDeact.tokenVersion).toBe(2);

      // Old JWT fails immediately & login fails
      expect(
        (await request(app).get("/api/v1/auth/me").set("Authorization", `Bearer ${frontDeskToken}`))
          .status
      ).toBe(401);
      expect(
        (
          await request(app)
            .post("/api/v1/auth/login")
            .send({ email: "frontdesk@peniel.example", password: "TestPassword123!" })
        ).status
      ).toBe(401);

      // Repeated deactivation -> 409
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/accounts/${frontDesk.id}/deactivate`)
            .set("Authorization", `Bearer ${mgmtToken}`)
        ).status
      ).toBe(409);

      const audits = await prisma.auditEvent.findMany({
        where: { entityType: "STAFF_ACCOUNT", entityId: frontDesk.id, action: "ACCOUNT_DEACTIVATED" },
      });
      expect(audits).toHaveLength(1);
      expect(audits[0].metadata).toEqual({ tokenVersion: 2 });
    });

    it("prevents concurrent Management deactivations (Promise.all) from eliminating all active Management accounts", async () => {
      // Create a second active Management account M2
      const passwordHash = await bcrypt.hash("TestPassword123!", 10);
      const mgmt2 = await prisma.staffAccount.create({
        data: {
          email: "mgmt2@peniel.example",
          passwordHash,
          role: "MANAGEMENT",
          departmentKey: null,
          displayName: "Management 2",
          isActive: true,
        },
      });
      const mgmt2Token = await loginAs("mgmt2@peniel.example");

      // Race: M1 tries to deactivate M2 while M2 simultaneously tries to deactivate M1
      const [res1, res2] = await Promise.all([
        request(app)
          .post(`/api/v1/staff/accounts/${mgmt2.id}/deactivate`)
          .set("Authorization", `Bearer ${mgmtToken}`),
        request(app)
          .post(`/api/v1/staff/accounts/${mgmt.id}/deactivate`)
          .set("Authorization", `Bearer ${mgmt2Token}`),
      ]);

      expect([res1.status, res2.status].sort()).toEqual([200, 409]);

      const activeMgmtCount = await prisma.staffAccount.count({
        where: { role: "MANAGEMENT", isActive: true },
      });
      expect(activeMgmtCount).toBe(1);
    });
  });

  describe("4. Reactivation (POST /api/v1/staff/accounts/:id/activate)", () => {
    it("reactivates account, clears deactivation & lockout, preserves tokenVersion so old JWT stays invalid, blocks repeated activation, and rolls back on audit failure", async () => {
      // Deactivate frontDesk (tokenVersion -> 2) and simulate prior lockout fields
      await request(app)
        .post(`/api/v1/staff/accounts/${frontDesk.id}/deactivate`)
        .set("Authorization", `Bearer ${mgmtToken}`);
      await prisma.staffAccount.update({
        where: { id: frontDesk.id },
        data: { failedLoginCount: 5, lockedUntil: new Date(Date.now() + 10 * 60 * 1000) },
      });

      // Audit failure rolls back activation
      await expect(
        activateStaffAccount(mgmt, frontDesk.id, {
          auditRecorder: async () => {
            throw new Error("Simulated activate audit error");
          },
        })
      ).rejects.toThrow("Simulated activate audit error");
      expect((await prisma.staffAccount.findUnique({ where: { id: frontDesk.id } })).isActive).toBe(
        false
      );

      // Valid reactivation
      const actRes = await request(app)
        .post(`/api/v1/staff/accounts/${frontDesk.id}/activate`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .set("X-Request-Id", "req-act-fd");
      expect(actRes.status).toBe(200);
      expect(actRes.body.data.isActive).toBe(true);
      expect(actRes.body.data.deactivatedAt).toBeNull();
      expect(actRes.body.data.isLocked).toBe(false);

      const dbAct = await prisma.staffAccount.findUnique({ where: { id: frontDesk.id } });
      expect(dbAct.failedLoginCount).toBe(0);
      expect(dbAct.lockedUntil).toBeNull();
      expect(dbAct.tokenVersion).toBe(2); // NOT decreased

      // Old JWT (tokenVersion 1) is NOT restored
      expect(
        (await request(app).get("/api/v1/auth/me").set("Authorization", `Bearer ${frontDeskToken}`))
          .status
      ).toBe(401);

      // Fresh login works now
      expect(
        (
          await request(app)
            .post("/api/v1/auth/login")
            .send({ email: "frontdesk@peniel.example", password: "TestPassword123!" })
        ).status
      ).toBe(200);

      // Repeated activation -> 409; missing ID -> 404
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/accounts/${frontDesk.id}/activate`)
            .set("Authorization", `Bearer ${mgmtToken}`)
        ).status
      ).toBe(409);
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/accounts/${crypto.randomUUID()}/activate`)
            .set("Authorization", `Bearer ${mgmtToken}`)
        ).status
      ).toBe(404);

      const audits = await prisma.auditEvent.findMany({
        where: { entityType: "STAFF_ACCOUNT", entityId: frontDesk.id, action: "ACCOUNT_ACTIVATED" },
      });
      expect(audits).toHaveLength(1);
      expect(audits[0].metadata).toEqual({ clearedLockout: true });
    });
  });

  describe("5. Administrative password reset (POST /api/v1/staff/accounts/:id/reset-password)", () => {
    it("resets password, revokes old session, sets mustChangePassword=true, clears lockout, preserves deactivated state, redacts secrets, and rolls back on audit failure", async () => {
      // Lock facilityAcct before reset
      await prisma.staffAccount.update({
        where: { id: facilityAcct.id },
        data: { failedLoginCount: 5, lockedUntil: new Date(Date.now() + 15 * 60 * 1000) },
      });

      // Invalid weak password -> 400; missing ID -> 404
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/accounts/${facilityAcct.id}/reset-password`)
            .set("Authorization", `Bearer ${mgmtToken}`)
            .send({ temporaryPassword: "short" })
        ).status
      ).toBe(400);
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/accounts/${crypto.randomUUID()}/reset-password`)
            .set("Authorization", `Bearer ${mgmtToken}`)
            .send({ temporaryPassword: "ValidReset#2026!" })
        ).status
      ).toBe(404);

      // Audit failure rolls back reset
      const beforeReset = await prisma.staffAccount.findUnique({ where: { id: facilityAcct.id } });
      await expect(
        resetStaffAccountPassword(
          mgmt,
          facilityAcct.id,
          { temporaryPassword: "RolledBackReset#2026!" },
          {
            auditRecorder: async () => {
              throw new Error("Simulated reset audit error");
            },
          }
        )
      ).rejects.toThrow("Simulated reset audit error");
      const afterRollback = await prisma.staffAccount.findUnique({ where: { id: facilityAcct.id } });
      expect(afterRollback.passwordHash).toBe(beforeReset.passwordHash);
      expect(afterRollback.tokenVersion).toBe(beforeReset.tokenVersion);
      expect(afterRollback.mustChangePassword).toBe(false);

      // Valid password reset
      const resetRes = await request(app)
        .post(`/api/v1/staff/accounts/${facilityAcct.id}/reset-password`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .set("X-Request-Id", "req-reset-fac")
        .send({ temporaryPassword: "AdminTempReset#2026!" });

      expect(resetRes.status).toBe(200);
      expect(resetRes.body.data.mustChangePassword).toBe(true);
      expect(resetRes.body.data.isLocked).toBe(false);
      expect(JSON.stringify(resetRes.body)).not.toContain("AdminTempReset#2026!");
      expect(JSON.stringify(resetRes.body)).not.toContain("passwordHash");
      expect(JSON.stringify(resetRes.body)).not.toContain("tokenVersion");

      // Old session immediately invalid -> 401
      expect(
        (await request(app).get("/api/v1/staff/feedback").set("Authorization", `Bearer ${facilityToken}`))
          .status
      ).toBe(401);

      // Can authenticate with temporary password, blocked on /staff/* (403), allowed on /auth/change-password
      const tempLogin = await request(app).post("/api/v1/auth/login").send({
        email: "facility@peniel.example",
        password: "AdminTempReset#2026!",
      });
      expect(tempLogin.status).toBe(200);
      expect(tempLogin.body.data.user.mustChangePassword).toBe(true);

      expect(
        (
          await request(app)
            .get("/api/v1/staff/feedback")
            .set("Authorization", `Bearer ${tempLogin.body.data.token}`)
        ).status
      ).toBe(403);
      expect(
        (
          await request(app)
            .post("/api/v1/auth/change-password")
            .set("Authorization", `Bearer ${tempLogin.body.data.token}`)
            .send({
              currentPassword: "AdminTempReset#2026!",
              newPassword: "FinalFacilityPass#2026!",
            })
        ).status
      ).toBe(200);

      // Audit event recorded without password/hash/email
      const audits = await prisma.auditEvent.findMany({
        where: {
          entityType: "STAFF_ACCOUNT",
          entityId: facilityAcct.id,
          action: "ACCOUNT_PASSWORD_RESET",
        },
      });
      expect(audits).toHaveLength(1);
      expect(audits[0].metadata).toEqual({
        tokenVersion: 2,
        mustChangePassword: true,
        clearedLockout: true,
      });
      expect(JSON.stringify(audits)).not.toContain("AdminTempReset#2026!");

      // Resetting a deactivated account does NOT reactivate it
      await request(app)
        .post(`/api/v1/staff/accounts/${frontDesk.id}/deactivate`)
        .set("Authorization", `Bearer ${mgmtToken}`);
      const resetDeact = await request(app)
        .post(`/api/v1/staff/accounts/${frontDesk.id}/reset-password`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .send({ temporaryPassword: "DeactResetPass#2026!" });
      expect(resetDeact.status).toBe(200);
      expect(resetDeact.body.data.isActive).toBe(false);
      expect(resetDeact.body.data.mustChangePassword).toBe(true);
    });
  });
});
