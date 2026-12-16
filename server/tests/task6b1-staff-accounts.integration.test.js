import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import request from "supertest";
import { describe, it, expect, beforeEach, afterAll } from "vitest";
import app from "../src/app.js";
import prisma from "../src/db/prisma.js";
import { seedDepartments } from "../prisma/seed-departments.js";
import { seedStaffAccounts } from "../prisma/seed-staff.js";
import {
  createStaffAccount,
  getStaffAccountById,
  listStaffAccounts,
} from "../src/services/staff-account.service.js";
import { cleanTestDatabase } from "./helpers/test-db-cleanup.js";

async function loginAs(email, password = "TestPassword123!") {
  const res = await request(app).post("/api/v1/auth/login").send({ email, password });
  expect(res.status).toBe(200);
  return res.body.data.token;
}

describe("Task 6B-1 — Management Staff Account Listing, Detail & Creation", () => {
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

  describe("1. Authorization (route-level, service-level & mustChangePassword)", () => {
    it("enforces 401 unauthenticated, 403 for FRONT_DESK/DEPARTMENT/mustChangePassword, and fail-closed service guards", async () => {
      // Unauthenticated -> 401
      expect((await request(app).get("/api/v1/staff/accounts")).status).toBe(401);
      expect((await request(app).get(`/api/v1/staff/accounts/${mgmt.id}`)).status).toBe(401);
      expect((await request(app).post("/api/v1/staff/accounts").send({})).status).toBe(401);

      // FRONT_DESK and DEPARTMENT -> 403 on all 3 endpoints
      for (const token of [frontDeskToken, facilityToken]) {
        expect(
          (await request(app).get("/api/v1/staff/accounts").set("Authorization", `Bearer ${token}`))
            .status
        ).toBe(403);
        expect(
          (
            await request(app)
              .get(`/api/v1/staff/accounts/${mgmt.id}`)
              .set("Authorization", `Bearer ${token}`)
          ).status
        ).toBe(403);
        expect(
          (
            await request(app)
              .post("/api/v1/staff/accounts")
              .set("Authorization", `Bearer ${token}`)
              .send({
                email: "blocked@peniel.example",
                displayName: "Blocked",
                role: "FRONT_DESK",
                temporaryPassword: "ValidPassword#2026!",
              })
          ).status
        ).toBe(403);
      }

      // MANAGEMENT with mustChangePassword=true -> 403 until password changed
      await prisma.staffAccount.update({
        where: { id: mgmt.id },
        data: { mustChangePassword: true },
      });
      expect(
        (
          await request(app)
            .get("/api/v1/staff/accounts")
            .set("Authorization", `Bearer ${mgmtToken}`)
        ).status
      ).toBe(403);

      // Service-level fail-closed checks
      for (const badUser of [
        null,
        { id: "u1", role: "ADMIN" },
        { id: "u2", role: "MANAGEMENT", isActive: false },
        frontDesk,
        facilityAcct,
      ]) {
        await expect(listStaffAccounts(badUser)).rejects.toMatchObject({ statusCode: 403 });
        await expect(getStaffAccountById(badUser, mgmt.id)).rejects.toMatchObject({
          statusCode: 403,
        });
        await expect(
          createStaffAccount(badUser, {
            email: "svc-blocked@peniel.example",
            displayName: "Blocked",
            role: "FRONT_DESK",
            temporaryPassword: "ValidPassword#2026!",
          })
        ).rejects.toMatchObject({ statusCode: 403 });
      }
    });
  });

  describe("2. Listing, filters, pagination, detail & safe projections", () => {
    it("supports role/isActive/departmentKey filters, pagination, 404 detail, and omits passwordHash and tokenVersion", async () => {
      await prisma.staffAccount.update({
        where: { id: facilityAcct.id },
        data: { isActive: false },
      });

      const listRes = await request(app)
        .get("/api/v1/staff/accounts?page=1&pageSize=3")
        .set("Authorization", `Bearer ${mgmtToken}`);
      expect(listRes.status).toBe(200);
      expect(listRes.body.data.items).toHaveLength(3);
      expect(listRes.body.data.pagination.page).toBe(1);
      expect(listRes.body.data.pagination.pageSize).toBe(3);
      expect(listRes.body.data.pagination.total).toBeGreaterThanOrEqual(10);

      // Safe projection check across list
      const serializedList = JSON.stringify(listRes.body);
      expect(serializedList).not.toContain("passwordHash");
      expect(serializedList).not.toContain("tokenVersion");

      // Filter by role=FRONT_DESK
      const fdOnly = await request(app)
        .get("/api/v1/staff/accounts?role=FRONT_DESK")
        .set("Authorization", `Bearer ${mgmtToken}`);
      expect(fdOnly.status).toBe(200);
      expect(fdOnly.body.data.items.map((a) => a.id)).toEqual([frontDesk.id]);

      // Filter by isActive=false & departmentKey=FACILITY
      const inactiveFac = await request(app)
        .get("/api/v1/staff/accounts?isActive=false&departmentKey=facility")
        .set("Authorization", `Bearer ${mgmtToken}`);
      expect(inactiveFac.status).toBe(200);
      expect(inactiveFac.body.data.items.map((a) => a.id)).toEqual([facilityAcct.id]);

      // Invalid filters -> 400
      expect(
        (
          await request(app)
            .get("/api/v1/staff/accounts?role=SUPERADMIN")
            .set("Authorization", `Bearer ${mgmtToken}`)
        ).status
      ).toBe(400);
      expect(
        (
          await request(app)
            .get("/api/v1/staff/accounts?isActive=maybe")
            .set("Authorization", `Bearer ${mgmtToken}`)
        ).status
      ).toBe(400);

      // Detail endpoint returns safe projection; missing ID -> 404
      const detailRes = await request(app)
        .get(`/api/v1/staff/accounts/${frontDesk.id}`)
        .set("Authorization", `Bearer ${mgmtToken}`);
      expect(detailRes.status).toBe(200);
      expect(detailRes.body.data).toMatchObject({
        id: frontDesk.id,
        email: "frontdesk@peniel.example",
        role: "FRONT_DESK",
        departmentKey: null,
        isActive: true,
        isLocked: false,
      });
      expect(detailRes.body.data.passwordHash).toBeUndefined();
      expect(detailRes.body.data.tokenVersion).toBeUndefined();

      expect(
        (
          await request(app)
            .get(`/api/v1/staff/accounts/${crypto.randomUUID()}`)
            .set("Authorization", `Bearer ${mgmtToken}`)
        ).status
      ).toBe(404);
    });
  });

  describe("3. Account creation, validation, forced password change & audit rollback", () => {
    it("creates MANAGEMENT, FRONT_DESK, and DEPARTMENT accounts with hashed passwords, mustChangePassword=true, and safe ACCOUNT_CREATED audits", async () => {
      // Create DEPARTMENT account (IT — canonical, active, assignable)
      const deptRes = await request(app)
        .post("/api/v1/staff/accounts")
        .set("Authorization", `Bearer ${mgmtToken}`)
        .set("X-Request-Id", "req-create-it")
        .send({
          email: "  IT.Desk@Peniel.Example  ",
          displayName: "IT Department",
          role: "DEPARTMENT",
          departmentKey: "it",
          temporaryPassword: "TempItPass#2026!",
        });

      expect(deptRes.status).toBe(201);
      expect(deptRes.body.data).toMatchObject({
        email: "it.desk@peniel.example",
        displayName: "IT Department",
        role: "DEPARTMENT",
        departmentKey: "IT",
        isActive: true,
        mustChangePassword: true,
      });
      expect(JSON.stringify(deptRes.body)).not.toContain("TempItPass#2026!");
      expect(JSON.stringify(deptRes.body)).not.toContain("passwordHash");
      expect(JSON.stringify(deptRes.body)).not.toContain("tokenVersion");

      // Create MANAGEMENT and FRONT_DESK accounts
      const mgmtCreate = await request(app)
        .post("/api/v1/staff/accounts")
        .set("Authorization", `Bearer ${mgmtToken}`)
        .send({
          email: "ops-director@peniel.example",
          displayName: "Operations Director",
          role: "MANAGEMENT",
          temporaryPassword: "TempMgmtPass#2026!",
        });
      expect(mgmtCreate.status).toBe(201);
      expect(mgmtCreate.body.data.departmentKey).toBeNull();
      expect(mgmtCreate.body.data.mustChangePassword).toBe(true);

      const fdCreate = await request(app)
        .post("/api/v1/staff/accounts")
        .set("Authorization", `Bearer ${mgmtToken}`)
        .send({
          email: "frontdesk-night@peniel.example",
          displayName: "Night Front Desk",
          role: "FRONT_DESK",
          departmentKey: null,
          temporaryPassword: "TempFdPass#2026!",
        });
      expect(fdCreate.status).toBe(201);
      expect(fdCreate.body.data.departmentKey).toBeNull();
      expect(fdCreate.body.data.mustChangePassword).toBe(true);

      // Verify newly created account can authenticate with temporary password and is forced to change password
      const newLogin = await request(app).post("/api/v1/auth/login").send({
        email: "it.desk@peniel.example",
        password: "TempItPass#2026!",
      });
      expect(newLogin.status).toBe(200);
      expect(newLogin.body.data.user.mustChangePassword).toBe(true);
      expect(
        (
          await request(app)
            .get("/api/v1/staff/feedback")
            .set("Authorization", `Bearer ${newLogin.body.data.token}`)
        ).status
      ).toBe(403);

      // Verify ACCOUNT_CREATED audit event has safe metadata without email or password
      const audits = await prisma.auditEvent.findMany({
        where: {
          entityType: "STAFF_ACCOUNT",
          entityId: deptRes.body.data.id,
          action: "ACCOUNT_CREATED",
        },
      });
      expect(audits).toHaveLength(1);
      expect(audits[0].metadata).toEqual({
        role: "DEPARTMENT",
        departmentKey: "IT",
        mustChangePassword: true,
      });
      const serializedAudit = JSON.stringify(audits);
      expect(serializedAudit).not.toContain("TempItPass#2026!");
      expect(serializedAudit).not.toContain("it.desk@peniel.example");
    });

    it("rejects invalid payloads, bad role/department pairings, inactive/legacy/non-assignable departments, duplicate email (409), and rolls back on audit failure", async () => {
      // Deactivate LAUNDRY to test inactive department rejection
      await prisma.department.update({ where: { key: "LAUNDRY" }, data: { isActive: false } });

      const badPayloads = [
        // Missing fields
        {},
        // Invalid role
        {
          email: "badrole@peniel.example",
          displayName: "Bad Role",
          role: "ADMIN",
          temporaryPassword: "ValidPassword#2026!",
        },
        // Weak temporary password
        {
          email: "weak@peniel.example",
          displayName: "Weak Pw",
          role: "FRONT_DESK",
          temporaryPassword: "weak",
        },
        // DEPARTMENT without departmentKey
        {
          email: "nodept@peniel.example",
          displayName: "No Dept",
          role: "DEPARTMENT",
          temporaryPassword: "ValidPassword#2026!",
        },
        // MANAGEMENT with departmentKey
        {
          email: "mgmtdept@peniel.example",
          displayName: "Mgmt Dept",
          role: "MANAGEMENT",
          departmentKey: "IT",
          temporaryPassword: "ValidPassword#2026!",
        },
        // FRONT_DESK with departmentKey
        {
          email: "fddept@peniel.example",
          displayName: "FD Dept",
          role: "FRONT_DESK",
          departmentKey: "FRONT_DESK",
          temporaryPassword: "ValidPassword#2026!",
        },
        // Non-assignable department (FRONT_DESK) for DEPARTMENT role
        {
          email: "nonassign@peniel.example",
          displayName: "Non Assignable",
          role: "DEPARTMENT",
          departmentKey: "FRONT_DESK",
          temporaryPassword: "ValidPassword#2026!",
        },
        // Legacy department (MAINTENANCE) for new DEPARTMENT account
        {
          email: "legacy@peniel.example",
          displayName: "Legacy Dept",
          role: "DEPARTMENT",
          departmentKey: "MAINTENANCE",
          temporaryPassword: "ValidPassword#2026!",
        },
        // Inactive department (LAUNDRY)
        {
          email: "inactive@peniel.example",
          displayName: "Inactive Dept",
          role: "DEPARTMENT",
          departmentKey: "LAUNDRY",
          temporaryPassword: "ValidPassword#2026!",
        },
        // Nonexistent department
        {
          email: "missingdept@peniel.example",
          displayName: "Missing Dept",
          role: "DEPARTMENT",
          departmentKey: "NONEXISTENT",
          temporaryPassword: "ValidPassword#2026!",
        },
      ];

      for (const payload of badPayloads) {
        const res = await request(app)
          .post("/api/v1/staff/accounts")
          .set("Authorization", `Bearer ${mgmtToken}`)
          .send(payload);
        expect(res.status, `Expected 400 for ${JSON.stringify(payload)}`).toBe(400);
      }

      // Duplicate email (case-insensitive) -> 409
      const dupRes = await request(app)
        .post("/api/v1/staff/accounts")
        .set("Authorization", `Bearer ${mgmtToken}`)
        .send({
          email: "MANAGEMENT@PENIEL.EXAMPLE",
          displayName: "Duplicate Mgmt",
          role: "MANAGEMENT",
          temporaryPassword: "ValidPassword#2026!",
        });
      expect(dupRes.status).toBe(409);

      // Audit failure rolls back account creation
      await expect(
        createStaffAccount(
          mgmt,
          {
            email: "rollback-acct@peniel.example",
            displayName: "Rollback Account",
            role: "FRONT_DESK",
            temporaryPassword: "ValidPassword#2026!",
          },
          {
            auditRecorder: async () => {
              throw new Error("Simulated account creation audit error");
            },
          }
        )
      ).rejects.toThrow("Simulated account creation audit error");

      expect(
        await prisma.staffAccount.findUnique({ where: { email: "rollback-acct@peniel.example" } })
      ).toBeNull();
    });
  });
});
