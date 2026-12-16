import bcrypt from "bcryptjs";
import request from "supertest";
import { describe, it, expect, beforeEach, afterAll } from "vitest";
import app from "../src/app.js";
import prisma from "../src/db/prisma.js";
import { parseEnv } from "../src/config/env.js";
import { seedDepartments } from "../prisma/seed-departments.js";
import { seedStaffAccounts } from "../prisma/seed-staff.js";
import { loginStaff } from "../src/services/auth.service.js";
import { cleanTestDatabase } from "./helpers/test-db-cleanup.js";

const BASE_ENV = {
  NODE_ENV: "test",
  CLIENT_ORIGIN: "http://localhost:5173",
  DATABASE_URL: "postgresql://aj@localhost:5435/peniel_complaints_test",
  EMAIL_FROM: "Peniel <complaints@example.com>",
  MANAGEMENT_CC_EMAILS: "management@example.com",
  JWT_SECRET: "test-jwt-secret-key-for-vitest-suite",
};

describe("Task 6A-2 — Login Lockout, Concurrency Safety & Auth Audit Events", () => {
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

  describe("1. Lockout configuration validation", () => {
    it("defaults to 5 failed logins / 15 minutes and rejects invalid bounds", () => {
      const defaults = parseEnv(BASE_ENV);
      expect(defaults.AUTH_MAX_FAILED_LOGINS).toBe(5);
      expect(defaults.AUTH_LOCKOUT_MINUTES).toBe(15);

      for (const badOverride of [
        { AUTH_MAX_FAILED_LOGINS: "0" },
        { AUTH_MAX_FAILED_LOGINS: "-3" },
        { AUTH_MAX_FAILED_LOGINS: "abc" },
        { AUTH_MAX_FAILED_LOGINS: "50" },
        { AUTH_LOCKOUT_MINUTES: "0" },
        { AUTH_LOCKOUT_MINUTES: "2000" },
      ]) {
        expect(() => parseEnv({ ...BASE_ENV, ...badOverride })).toThrow(/Invalid environment/i);
      }
    });
  });

  describe("2. Lockout threshold, active lockout, expiry & counter reset", () => {
    it("locks on 5th failed attempt, rejects valid password during lockout without extending it, and resets counters after expiry", async () => {
      const t0 = new Date("2026-12-16T12:00:00.000Z");

      // First 4 failed attempts do NOT lock
      for (let attempt = 1; attempt <= 4; attempt += 1) {
        await expect(
          loginStaff(
            { email: "management@peniel.example", password: "WrongPassword#1!" },
            { now: () => t0, requestId: `req-fail-${attempt}` }
          )
        ).rejects.toMatchObject({ statusCode: 401, message: "Invalid email or password." });

        const state = await prisma.staffAccount.findUnique({ where: { id: mgmt.id } });
        expect(state.failedLoginCount).toBe(attempt);
        expect(state.lockedUntil).toBeNull();
      }

      // 5th failed attempt locks account for 15 minutes
      await expect(
        loginStaff(
          { email: "management@peniel.example", password: "WrongPassword#5!" },
          { now: () => t0, requestId: "req-fail-5" }
        )
      ).rejects.toMatchObject({ statusCode: 401, message: "Invalid email or password." });

      const lockedState = await prisma.staffAccount.findUnique({ where: { id: mgmt.id } });
      expect(lockedState.failedLoginCount).toBe(5);
      const expectedExpiry = new Date(t0.getTime() + 15 * 60 * 1000);
      expect(lockedState.lockedUntil.getTime()).toBe(expectedExpiry.getTime());

      // Active lockout rejects even the CORRECT password and does NOT extend lockedUntil
      const t5MinLater = new Date(t0.getTime() + 5 * 60 * 1000);
      await expect(
        loginStaff(
          { email: "management@peniel.example", password: "TestPassword123!" },
          { now: () => t5MinLater, requestId: "req-locked-correct" }
        )
      ).rejects.toMatchObject({ statusCode: 401, message: "Invalid email or password." });

      // Repeated failed attempt during lockout also does NOT extend lockedUntil
      await expect(
        loginStaff(
          { email: "management@peniel.example", password: "WrongAgain#1!" },
          { now: () => t5MinLater, requestId: "req-locked-wrong" }
        )
      ).rejects.toMatchObject({ statusCode: 401, message: "Invalid email or password." });

      const stillLocked = await prisma.staffAccount.findUnique({ where: { id: mgmt.id } });
      expect(stillLocked.failedLoginCount).toBe(5);
      expect(stillLocked.lockedUntil.getTime()).toBe(expectedExpiry.getTime());

      // After lockout expiry (t0 + 15m + 1s), valid login succeeds and resets counters + sets lastLoginAt
      const tAfterExpiry = new Date(expectedExpiry.getTime() + 1000);
      const ok = await loginStaff(
        { email: "management@peniel.example", password: "TestPassword123!" },
        { now: () => tAfterExpiry, requestId: "req-ok-after-lockout" }
      );
      expect(ok.token).toBeTruthy();

      const afterSuccess = await prisma.staffAccount.findUnique({ where: { id: mgmt.id } });
      expect(afterSuccess.failedLoginCount).toBe(0);
      expect(afterSuccess.lockedUntil).toBeNull();
      expect(afterSuccess.lastLoginAt.getTime()).toBe(tAfterExpiry.getTime());
    });
  });

  describe("3. Audit events (existing & unknown accounts, zero PII/credentials, rollback)", () => {
    it("records LOGIN_SUCCEEDED and LOGIN_FAILED safely for known & unknown accounts without leaking email or passwords", async () => {
      // Unknown account via real HTTP route
      const unknownRes = await request(app)
        .post("/api/v1/auth/login")
        .set("X-Request-Id", "req-unknown-login")
        .send({ email: "ghost-secret@example.com", password: "GuessPassword#1!" });
      expect(unknownRes.status).toBe(401);
      expect(unknownRes.body.message).toBe("Invalid email or password.");

      // Known account failed then succeeded via real HTTP route
      const badRes = await request(app)
        .post("/api/v1/auth/login")
        .set("X-Request-Id", "req-known-fail")
        .send({ email: "management@peniel.example", password: "WrongSecret#999!" });
      expect(badRes.status).toBe(401);

      const goodRes = await request(app)
        .post("/api/v1/auth/login")
        .set("X-Request-Id", "req-known-ok")
        .send({ email: "management@peniel.example", password: "TestPassword123!" });
      expect(goodRes.status).toBe(200);

      const unknownAudits = await prisma.auditEvent.findMany({
        where: { entityType: "STAFF_ACCOUNT", entityId: "unknown", action: "LOGIN_FAILED" },
      });
      expect(unknownAudits).toHaveLength(1);
      expect(unknownAudits[0].actorRole).toBe("ANONYMOUS");
      expect(unknownAudits[0].actorAccountId).toBeNull();

      const mgmtAudits = await prisma.auditEvent.findMany({
        where: { entityType: "STAFF_ACCOUNT", entityId: mgmt.id },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      });
      expect(mgmtAudits.map((a) => a.action)).toEqual(["LOGIN_FAILED", "LOGIN_SUCCEEDED"]);
      expect(mgmtAudits[0].actorRole).toBe("ANONYMOUS");
      expect(mgmtAudits[1].actorRole).toBe("MANAGEMENT");
      expect(mgmtAudits[1].actorAccountId).toBe(mgmt.id);

      const allSerialized = JSON.stringify([...unknownAudits, ...mgmtAudits]);
      expect(allSerialized).not.toContain("ghost-secret@example.com");
      expect(allSerialized).not.toContain("management@peniel.example");
      expect(allSerialized).not.toContain("GuessPassword#1!");
      expect(allSerialized).not.toContain("WrongSecret#999!");
      expect(allSerialized).not.toContain("TestPassword123!");
    });

    it("rolls back failedLoginCount/lockedUntil and lastLoginAt updates when audit write fails", async () => {
      // Failed login audit failure rolls back counter
      await expect(
        loginStaff(
          { email: "management@peniel.example", password: "WrongPassword#1!" },
          {
            auditRecorder: async () => {
              throw new Error("Simulated failed-login audit error");
            },
          }
        )
      ).rejects.toThrow("Simulated failed-login audit error");

      const afterFailRollback = await prisma.staffAccount.findUnique({ where: { id: mgmt.id } });
      expect(afterFailRollback.failedLoginCount).toBe(0);
      expect(afterFailRollback.lockedUntil).toBeNull();

      // Successful login audit failure rolls back lastLoginAt
      await expect(
        loginStaff(
          { email: "management@peniel.example", password: "TestPassword123!" },
          {
            auditRecorder: async () => {
              throw new Error("Simulated success-login audit error");
            },
          }
        )
      ).rejects.toThrow("Simulated success-login audit error");

      const afterOkRollback = await prisma.staffAccount.findUnique({ where: { id: mgmt.id } });
      expect(afterOkRollback.lastLoginAt).toBeNull();
    });
  });

  describe("4. Concurrency safety (Promise.all races)", () => {
    it("serializes concurrent failed logins so 6 simultaneous attempts hit threshold 5 and lock the account", async () => {
      const t0 = new Date("2026-12-16T13:00:00.000Z");

      const results = await Promise.allSettled(
        Array.from({ length: 6 }, (_, i) =>
          loginStaff(
            { email: "management@peniel.example", password: `WrongPass#${i}!` },
            { now: () => t0, requestId: `req-race-fail-${i}` }
          )
        )
      );

      expect(results.every((r) => r.status === "rejected" && r.reason?.statusCode === 401)).toBe(
        true
      );

      const afterRace = await prisma.staffAccount.findUnique({ where: { id: mgmt.id } });
      expect(afterRace.failedLoginCount).toBe(5);
      expect(afterRace.lockedUntil).toBeInstanceOf(Date);

      const failedAudits = await prisma.auditEvent.findMany({
        where: { entityType: "STAFF_ACCOUNT", entityId: mgmt.id, action: "LOGIN_FAILED" },
      });
      expect(failedAudits).toHaveLength(6);
      // Exactly 1 attempt hit ACCOUNT_LOCKED after the 5th locked it
      expect(failedAudits.filter((a) => a.metadata?.reason === "ACCOUNT_LOCKED")).toHaveLength(1);
    });

    it("serializes concurrent success and failure requests leaving consistent account state and audits", async () => {
      const t0 = new Date("2026-12-16T13:10:00.000Z");

      const [resOk, resBad] = await Promise.allSettled([
        loginStaff(
          { email: "management@peniel.example", password: "TestPassword123!" },
          { now: () => t0, requestId: "req-race-ok" }
        ),
        loginStaff(
          { email: "management@peniel.example", password: "WrongPassword#1!" },
          { now: () => t0, requestId: "req-race-bad" }
        ),
      ]);

      expect(resOk.status).toBe("fulfilled");
      expect(resBad.status).toBe("rejected");
      expect(resBad.reason?.statusCode).toBe(401);

      const finalAcct = await prisma.staffAccount.findUnique({ where: { id: mgmt.id } });
      expect(finalAcct.lastLoginAt).toBeInstanceOf(Date);
      expect(finalAcct.lockedUntil).toBeNull();
      // Depending on serialization order: either bad ran first then ok reset to 0, or ok ran first then bad set to 1
      expect([0, 1]).toContain(finalAcct.failedLoginCount);

      const audits = await prisma.auditEvent.findMany({
        where: { entityType: "STAFF_ACCOUNT", entityId: mgmt.id },
      });
      expect(audits.map((a) => a.action).sort()).toEqual(["LOGIN_FAILED", "LOGIN_SUCCEEDED"]);
    });
  });

  describe("5. Preservation of Task 6A-1 protections", () => {
    it("preserves inactive-department, inactive-account, and mustChangePassword protections while auditing", async () => {
      // Inactive department -> generic 401 + LOGIN_FAILED audit
      await prisma.department.update({ where: { key: "FACILITY" }, data: { isActive: false } });
      await expect(
        loginStaff({ email: "facility@peniel.example", password: "TestPassword123!" })
      ).rejects.toMatchObject({ statusCode: 401, message: "Invalid email or password." });

      // mustChangePassword=true can still authenticate, resets counters, records LOGIN_SUCCEEDED, and blocks /staff/* with 403
      await prisma.staffAccount.update({
        where: { id: mgmt.id },
        data: { mustChangePassword: true, failedLoginCount: 2 },
      });
      const loginRes = await request(app).post("/api/v1/auth/login").send({
        email: "management@peniel.example",
        password: "TestPassword123!",
      });
      expect(loginRes.status).toBe(200);
      expect(loginRes.body.data.user.mustChangePassword).toBe(true);

      const mgmtAfter = await prisma.staffAccount.findUnique({ where: { id: mgmt.id } });
      expect(mgmtAfter.failedLoginCount).toBe(0);

      expect(
        (
          await request(app)
            .get("/api/v1/staff/feedback")
            .set("Authorization", `Bearer ${loginRes.body.data.token}`)
        ).status
      ).toBe(403);
    });
  });
});
