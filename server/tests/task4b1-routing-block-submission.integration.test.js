import request from "supertest";
import { describe, it, expect, beforeEach, afterAll } from "vitest";
import app from "../src/app.js";
import prisma from "../src/db/prisma.js";
import { env } from "../src/config/env.js";
import {
  CANONICAL_DEPARTMENTS,
  getCategoryLabel,
} from "../src/config/complaint-routing.js";
import { createComplaintWithNotification } from "../src/repositories/complaint.repository.js";
import { seedDepartments } from "../prisma/seed-departments.js";
import { cleanTestDatabase } from "./helpers/test-db-cleanup.js";

const BASE_PAYLOAD = {
  guestName: "Chinedu Eze",
  roomNumber: "C-204",
  block: "ELIM",
  phone: "+2348012345678",
  email: "chinedu@example.com",
  category: "MAINTENANCE_FACILITIES",
  subject: "Bathroom shower low pressure",
  description: "Water pressure in the bathroom shower has been very low since morning.",
};

describe("Task 4B-1 — Complaint Routing, Block Validation, Submission & Transactional Audit", () => {
  beforeEach(async () => {
    await cleanTestDatabase(prisma);
    await seedDepartments();
  });

  afterAll(async () => {
    await cleanTestDatabase(prisma);
    await prisma.$disconnect();
  });

  it("rejects missing and invalid block values and accepts ELIM, BETHANY, and EBENEZER", async () => {
    const { block: _omitted, ...withoutBlock } = BASE_PAYLOAD;
    const missingRes = await request(app).post("/api/v1/complaints").send(withoutBlock);
    expect(missingRes.status).toBe(400);
    expect(missingRes.body.errors.block).toBeTruthy();

    const invalidRes = await request(app)
      .post("/api/v1/complaints")
      .send({ ...BASE_PAYLOAD, block: "ZION" });
    expect(invalidRes.status).toBe(400);
    expect(invalidRes.body.errors.block).toBeTruthy();
    expect(await prisma.complaint.count()).toBe(0);

    for (const block of ["ELIM", "BETHANY", "EBENEZER"]) {
      const res = await request(app)
        .post("/api/v1/complaints")
        .send({ ...BASE_PAYLOAD, block });
      expect(res.status).toBe(201);
      const saved = await prisma.complaint.findUnique({
        where: { reference: res.body.data.reference },
      });
      expect(saved.block).toBe(block);
    }
  });

  it("routes all 12 approved categories to canonical suggestedDepartmentKey (OTHER_NOT_LISTED = null, Staff Conduct = PPCM), sets departmentKey = null, creates no ComplaintAssignment, notifies Management only, and writes safe COMPLAINT_SUBMITTED AuditEvent", async () => {
    const expected = [
      ["ROOM_CLEANLINESS_HOUSEKEEPING", "HOUSEKEEPING"],
      ["MAINTENANCE_FACILITIES", "FACILITY"],
      ["FOOD_DINING", "FOOD_AND_BEVERAGE"],
      ["LAUNDRY_SERVICES", "LAUNDRY"],
      ["STAFF_CONDUCT_PROFESSIONALISM", "PPCM"],
      ["SECURITY_SAFETY", "SECURITY"],
      ["INTERNET_TECHNOLOGY", "IT"],
      ["BILLING_PAYMENTS", "ACCOUNTS"],
      ["RESERVATIONS_ACCOMMODATION", "OPERATIONS"],
      ["GENERAL_SERVICE_OPERATIONS", "OPERATIONS"],
      ["SUSPECTED_IRREGULARITIES", "AUDIT"],
      ["OTHER_NOT_LISTED", null],
    ];

    const deptEmails = Object.values(CANONICAL_DEPARTMENTS).flatMap((d) => [d.email, d.headEmail]);

    for (const [category, expectedSuggested] of expected) {
      const res = await request(app)
        .post("/api/v1/complaints")
        .set("X-Request-Id", `req-sub-${category}`)
        .send({ ...BASE_PAYLOAD, category });

      expect(res.status).toBe(201);

      const saved = await prisma.complaint.findUnique({
        where: { reference: res.body.data.reference },
        include: { notifications: true, assignments: true },
      });

      expect(saved.status).toBe("SUBMITTED");
      expect(saved.departmentKey).toBeNull();
      expect(saved.suggestedDepartmentKey).toBe(expectedSuggested);
      expect(saved.trackingTokenExpiresAt).toBeNull();
      expect(saved.assignments).toHaveLength(0);

      // Management-only internal notification + guest confirmation; zero department notifications
      expect(saved.notifications).toHaveLength(2);
      const mgmtNotif = saved.notifications.find(
        (n) => n.type === "INTERNAL_COMPLAINT_SUBMITTED_MGMT"
      );
      expect(mgmtNotif).toBeDefined();
      expect(mgmtNotif.toEmail).toBe(env.MANAGEMENT_CC_EMAILS[0]);
      expect(mgmtNotif.ccEmails).toEqual(env.MANAGEMENT_CC_EMAILS.slice(1));
      for (const deptEmail of deptEmails) {
        expect(mgmtNotif.toEmail).not.toBe(deptEmail);
        expect(mgmtNotif.ccEmails).not.toContain(deptEmail);
      }

      // Transactional COMPLAINT_SUBMITTED AuditEvent with safe metadata
      const audit = await prisma.auditEvent.findFirst({
        where: { entityId: saved.id, action: "COMPLAINT_SUBMITTED" },
      });
      expect(audit).toBeTruthy();
      expect(audit.actorRole).toBe("SYSTEM");
      expect(audit.actorAccountId).toBeNull();
      expect(audit.requestId).toBe(`req-sub-${category}`);
      expect(audit.metadata).toEqual({
        reference: saved.reference,
        block: "ELIM",
        category,
        suggestedDepartmentKey: expectedSuggested,
      });

      const auditJson = JSON.stringify(audit);
      expect(auditJson).not.toContain(res.body.data.trackingToken);
      expect(auditJson).not.toContain(BASE_PAYLOAD.phone);
      expect(auditJson).not.toContain(BASE_PAYLOAD.email);
      expect(auditJson).not.toContain(BASE_PAYLOAD.description);
    }

    // Legacy v1 category labels remain readable without silent remapping
    expect(getCategoryLabel("MAINTENANCE_ELECTRICAL")).toBe("Maintenance / Electrical");
    expect(getCategoryLabel("PLUMBING_WATER")).toBe("Plumbing / Water Supply");
  });

  it("rolls back complaint and notification creation if AuditEvent insertion fails", async () => {
    await expect(
      createComplaintWithNotification({
        complaintData: {
          reference: "PEN-20261215-ROLL99",
          trackingTokenHash: "a".repeat(64),
          trackingTokenExpiresAt: null,
          guestName: BASE_PAYLOAD.guestName,
          roomNumber: BASE_PAYLOAD.roomNumber,
          block: "EBENEZER",
          phone: BASE_PAYLOAD.phone,
          email: BASE_PAYLOAD.email,
          category: "STAFF_CONDUCT_PROFESSIONALISM",
          suggestedDepartmentKey: "PPCM",
          departmentKey: null,
          subject: BASE_PAYLOAD.subject,
          description: BASE_PAYLOAD.description,
          status: "SUBMITTED",
        },
        managementNotification: {
          toEmail: "management@example.com",
          ccEmails: [],
        },
        guestConfirmationNotification: {
          toEmail: BASE_PAYLOAD.email,
          payload: { trackingUrl: "http://localhost:5173/track?token=abc" },
        },
        requestId: "req-rollback-audit",
        auditRecorder: async () => {
          throw new Error("Simulated audit failure");
        },
      })
    ).rejects.toThrow("Simulated audit failure");

    expect(await prisma.complaint.count()).toBe(0);
    expect(await prisma.notification.count()).toBe(0);
    expect(await prisma.complaintStatusHistory.count()).toBe(0);
    expect(await prisma.auditEvent.count()).toBe(0);
  });
});
