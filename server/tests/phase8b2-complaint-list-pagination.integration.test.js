import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import request from "supertest";
import { describe, it, expect, beforeEach, afterAll } from "vitest";
import app from "../src/app.js";
import prisma from "../src/db/prisma.js";
import { seedDepartments } from "../prisma/seed-departments.js";
import { seedStaffAccounts } from "../prisma/seed-staff.js";
import { cleanTestDatabase } from "./helpers/test-db-cleanup.js";

async function loginAs(email, password = "TestPassword123!") {
  const res = await request(app).post("/api/v1/auth/login").send({ email, password });
  expect(res.status).toBe(200);
  return res.body.data.token;
}

describe("Phase 8B-2 — Complaint List Pagination & Strict Query Validation", () => {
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
    await prisma.staffAccount.create({
      data: {
        email: "frontdesk@peniel.example",
        passwordHash,
        role: "FRONT_DESK",
        departmentKey: null,
        displayName: "Front Desk",
        isActive: true,
      },
    });
    await prisma.staffAccount.create({
      data: {
        email: "facility@peniel.example",
        passwordHash,
        role: "DEPARTMENT",
        departmentKey: "FACILITY",
        displayName: "Facility Department",
        isActive: true,
      },
    });

    mgmtToken = await loginAs("management@peniel.example");
    frontDeskToken = await loginAs("frontdesk@peniel.example");
    facilityToken = await loginAs("facility@peniel.example");
  });

  afterAll(async () => {
    await cleanTestDatabase(prisma);
    await prisma.$disconnect();
  });

  async function seedComplaint({
    reference,
    status = "SUBMITTED",
    departmentKey = null,
    createdAt = new Date(),
  }) {
    return prisma.complaint.create({
      data: {
        reference,
        trackingTokenHash: crypto.randomBytes(32).toString("hex"),
        guestName: "Guest User",
        roomNumber: "E-101",
        block: "EBENEZER",
        phone: "+2348012345678",
        email: "guest.list@example.com",
        category: "MAINTENANCE_FACILITIES",
        suggestedDepartmentKey: "FACILITY",
        departmentKey,
        subject: `Complaint ${reference}`,
        description: "Test complaint description for pagination verification.",
        status,
        createdAt,
      },
    });
  }

  describe("1. Pagination, Deterministic Ordering & Empty Pages", () => {
    it("applies default pagination (page=1, pageSize=20), explicit page/pageSize, deterministic ID tie-breaker on identical timestamps, and empty result pages while preserving array data contract", async () => {
      const sameTime = new Date("2026-12-16T10:00:00.000Z");
      const olderTime = new Date("2026-12-15T10:00:00.000Z");

      const cOld = await seedComplaint({ reference: "PEN-20261215-OLD001", createdAt: olderTime });
      const cTie1 = await seedComplaint({ reference: "PEN-20261216-TIE001", createdAt: sameTime });
      const cTie2 = await seedComplaint({ reference: "PEN-20261216-TIE002", createdAt: sameTime });
      const cTie3 = await seedComplaint({ reference: "PEN-20261216-TIE003", createdAt: sameTime });

      // Default pagination: preserves res.body.data as Array for frontend compatibility
      const defaultRes = await request(app)
        .get("/api/v1/staff/complaints")
        .set("Authorization", `Bearer ${mgmtToken}`);
      expect(defaultRes.status).toBe(200);
      expect(Array.isArray(defaultRes.body.data)).toBe(true);
      expect(defaultRes.body.data).toHaveLength(4);
      expect(defaultRes.body.pagination).toEqual({
        page: 1,
        pageSize: 20,
        total: 4,
        totalPages: 1,
      });

      // Deterministic ordering on identical timestamps (desc createdAt, desc id)
      const expectedTieOrder = [cTie1.id, cTie2.id, cTie3.id].sort((a, b) => b.localeCompare(a));
      expect(defaultRes.body.data.map((c) => c.id)).toEqual([...expectedTieOrder, cOld.id]);

      // Explicit page & pageSize across pages with zero duplicates or skips
      const p1 = await request(app)
        .get("/api/v1/staff/complaints?page=1&pageSize=2")
        .set("Authorization", `Bearer ${mgmtToken}`);
      const p2 = await request(app)
        .get("/api/v1/staff/complaints?page=2&pageSize=2")
        .set("Authorization", `Bearer ${mgmtToken}`);
      const p3 = await request(app)
        .get("/api/v1/staff/complaints?page=3&pageSize=2")
        .set("Authorization", `Bearer ${mgmtToken}`);

      expect(p1.status).toBe(200);
      expect(p1.body.data.map((c) => c.id)).toEqual(expectedTieOrder.slice(0, 2));
      expect(p1.body.pagination).toEqual({ page: 1, pageSize: 2, total: 4, totalPages: 2 });

      expect(p2.status).toBe(200);
      expect(p2.body.data.map((c) => c.id)).toEqual([expectedTieOrder[2], cOld.id]);
      expect(p2.body.pagination).toEqual({ page: 2, pageSize: 2, total: 4, totalPages: 2 });

      // Empty page beyond totalPages
      expect(p3.status).toBe(200);
      expect(p3.body.data).toEqual([]);
      expect(p3.body.pagination).toEqual({ page: 3, pageSize: 2, total: 4, totalPages: 2 });
    });
  });

  describe("2. Strict Query Validation", () => {
    it("rejects invalid page, pageSize (0, negative, decimal, >100, non-numeric), invalid status, and unknown query parameters with 400", async () => {
      const invalidQueries = [
        "?page=0",
        "?page=-1",
        "?page=1.5",
        "?page=abc",
        "?pageSize=0",
        "?pageSize=-5",
        "?pageSize=2.5",
        "?pageSize=101",
        "?pageSize=abc",
        "?status=INVALID_STATUS",
        "?status=OPEN",
        "?unknownParam=1",
        "?sort=asc",
      ];

      for (const qs of invalidQueries) {
        const res = await request(app)
          .get(`/api/v1/staff/complaints${qs}`)
          .set("Authorization", `Bearer ${mgmtToken}`);
        expect(res.status).toBe(400);
        expect(res.body.message).toBe("Invalid complaint list filter parameters.");
        expect(res.body.errors).toBeTruthy();
      }
    });
  });

  describe("3. Filtered Total Counts & Role-Based Visibility Boundaries", () => {
    it("enforces Management, Front Desk, and Department scope before pagination/counting and preserves privacy projections", async () => {
      await seedComplaint({
        reference: "PEN-20261216-UNAS01",
        status: "SUBMITTED",
        departmentKey: null,
      });
      await seedComplaint({
        reference: "PEN-20261216-FAC001",
        status: "ASSIGNED",
        departmentKey: "FACILITY",
      });
      await seedComplaint({
        reference: "PEN-20261216-FAC002",
        status: "IN_PROGRESS",
        departmentKey: "FACILITY",
      });
      await seedComplaint({
        reference: "PEN-20261216-HSK001",
        status: "ASSIGNED",
        departmentKey: "HOUSEKEEPING",
      });

      // Management & Front Desk see all 4 with accurate filtered counts
      const mgmtFiltered = await request(app)
        .get("/api/v1/staff/complaints?status=ASSIGNED&page=1&pageSize=1")
        .set("Authorization", `Bearer ${mgmtToken}`);
      expect(mgmtFiltered.status).toBe(200);
      expect(mgmtFiltered.body.data).toHaveLength(1);
      expect(mgmtFiltered.body.pagination).toEqual({
        page: 1,
        pageSize: 1,
        total: 2,
        totalPages: 2,
      });

      const fdAll = await request(app)
        .get("/api/v1/staff/complaints?departmentKey=FACILITY")
        .set("Authorization", `Bearer ${frontDeskToken}`);
      expect(fdAll.status).toBe(200);
      expect(fdAll.body.data).toHaveLength(2);
      expect(fdAll.body.pagination.total).toBe(2);

      // Department sees ONLY its 2 assigned complaints across pages (never unassigned or HOUSEKEEPING)
      // and never receives guest contact PII
      const deptP1 = await request(app)
        .get("/api/v1/staff/complaints?page=1&pageSize=1")
        .set("Authorization", `Bearer ${facilityToken}`);
      const deptP2 = await request(app)
        .get("/api/v1/staff/complaints?page=2&pageSize=1")
        .set("Authorization", `Bearer ${facilityToken}`);
      const deptP3 = await request(app)
        .get("/api/v1/staff/complaints?page=3&pageSize=1")
        .set("Authorization", `Bearer ${facilityToken}`);

      expect(deptP1.status).toBe(200);
      expect(deptP1.body.pagination).toEqual({ page: 1, pageSize: 1, total: 2, totalPages: 2 });
      expect(deptP1.body.data[0].departmentKey).toBe("FACILITY");
      expect(deptP1.body.data[0].email).toBeUndefined();
      expect(deptP1.body.data[0].phone).toBeUndefined();

      expect(deptP2.status).toBe(200);
      expect(deptP2.body.data[0].departmentKey).toBe("FACILITY");

      expect(deptP3.status).toBe(200);
      expect(deptP3.body.data).toEqual([]);
      expect(deptP3.body.pagination.total).toBe(2);

      // Department trying to query HOUSEKEEPING stays scoped to FACILITY (total=2, all FACILITY)
      const deptOverride = await request(app)
        .get("/api/v1/staff/complaints?departmentKey=HOUSEKEEPING")
        .set("Authorization", `Bearer ${facilityToken}`);
      expect(deptOverride.status).toBe(200);
      expect(deptOverride.body.pagination.total).toBe(2);
      expect(deptOverride.body.data.every((c) => c.departmentKey === "FACILITY")).toBe(true);
    });
  });
});
