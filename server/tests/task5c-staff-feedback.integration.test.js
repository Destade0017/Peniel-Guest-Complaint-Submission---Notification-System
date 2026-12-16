import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import request from "supertest";
import { describe, it, expect, beforeEach, afterAll } from "vitest";
import app from "../src/app.js";
import prisma from "../src/db/prisma.js";
import { seedDepartments } from "../prisma/seed-departments.js";
import { seedStaffAccounts } from "../prisma/seed-staff.js";
import {
  addStaffFeedbackNote,
  getStaffFeedbackById,
  listStaffFeedback,
} from "../src/services/staff-feedback.service.js";
import { cleanTestDatabase } from "./helpers/test-db-cleanup.js";

async function loginAs(email, password = "TestPassword123!") {
  const res = await request(app).post("/api/v1/auth/login").send({ email, password });
  expect(res.status).toBe(200);
  return res.body.data.token;
}

describe("Task 5C — Staff Feedback Read Access & Internal Notes", () => {
  let mgmt;
  let frontDesk;
  let facilityAcct;
  let hkAcct;
  let mgmtToken;
  let frontDeskToken;
  let facilityToken;
  let hkToken;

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
    hkAcct = await prisma.staffAccount.findUnique({
      where: { email: "housekeeping@peniel.example" },
    });

    mgmtToken = await loginAs("management@peniel.example");
    frontDeskToken = await loginAs("frontdesk@peniel.example");
    facilityToken = await loginAs("facility@peniel.example");
    hkToken = await loginAs("housekeeping@peniel.example");
  });

  afterAll(async () => {
    await cleanTestDatabase(prisma);
    await prisma.$disconnect();
  });

  async function submitFeedbackFixture(overrides = {}) {
    const res = await request(app)
      .post("/api/v1/feedback")
      .send({
        kind: "GENERAL",
        topic: "Food",
        message: "Breakfast buffet had great fresh fruit.",
        rating: 4,
        guestName: "Adaeze Nwosu",
        email: "dept-hidden-email-sentinel@example.com",
        phone: "+2348099911122",
        roomNumber: "E-204",
        block: "EBENEZER",
        ...overrides,
      });
    expect(res.status).toBe(201);
    return prisma.feedback.findUnique({ where: { reference: res.body.data.reference } });
  }

  describe("1. Authentication and service-level authorization", () => {
    it("rejects unauthenticated, inactive account, inactive department, and unexpected roles", async () => {
      const fb = await submitFeedbackFixture();

      // Unauthenticated -> 401
      expect((await request(app).get("/api/v1/staff/feedback")).status).toBe(401);
      expect((await request(app).get(`/api/v1/staff/feedback/${fb.id}`)).status).toBe(401);
      expect(
        (await request(app).post(`/api/v1/staff/feedback/${fb.id}/notes`).send({ note: "Test note" }))
          .status
      ).toBe(401);

      // Deactivated staff account -> 401
      await prisma.staffAccount.update({ where: { id: frontDesk.id }, data: { isActive: false } });
      expect(
        (
          await request(app)
            .get("/api/v1/staff/feedback")
            .set("Authorization", `Bearer ${frontDeskToken}`)
        ).status
      ).toBe(401);

      // Deactivated department -> 401
      await prisma.department.update({ where: { key: "FACILITY" }, data: { isActive: false } });
      expect(
        (
          await request(app)
            .get("/api/v1/staff/feedback")
            .set("Authorization", `Bearer ${facilityToken}`)
        ).status
      ).toBe(401);

      // Service-level authorization fails closed for unexpected roles & inactive users
      for (const badUser of [
        null,
        { id: "u1", role: "GUEST" },
        { id: "u2", role: "ADMIN" },
        { id: "u3", role: "MANAGEMENT", isActive: false },
        { id: "u4", role: "DEPARTMENT", departmentKey: null },
        { id: "u5", role: "DEPARTMENT", departmentKey: "FACILITY", department: { isActive: false } },
      ]) {
        await expect(listStaffFeedback(badUser)).rejects.toMatchObject({ statusCode: 403 });
        await expect(getStaffFeedbackById(badUser, fb.id)).rejects.toMatchObject({
          statusCode: 403,
        });
        await expect(
          addStaffFeedbackNote(badUser, fb.id, { note: "Blocked note" })
        ).rejects.toMatchObject({ statusCode: 403 });
      }
    });
  });

  describe("2. Staff feedback list, detail, role-specific privacy, pagination & filters", () => {
    it("gives all three roles visibility of all feedback while excluding email/phone from DEPARTMENT at query level", async () => {
      const fbContact = await submitFeedbackFixture({
        kind: "COMPLIMENT",
        topic: "Food",
        message: "Delicious breakfast menu.",
      });
      const fbAnon = await submitFeedbackFixture({
        kind: "SUGGESTION",
        topic: "Security",
        message: "Add brighter lighting near the gate.",
        rating: null,
        guestName: null,
        email: null,
        phone: null,
        roomNumber: null,
        block: null,
      });

      // MANAGEMENT & FRONT_DESK receive identical full views including email & phone
      const mgmtList = await request(app)
        .get("/api/v1/staff/feedback")
        .set("Authorization", `Bearer ${mgmtToken}`);
      const fdList = await request(app)
        .get("/api/v1/staff/feedback")
        .set("Authorization", `Bearer ${frontDeskToken}`);

      expect(mgmtList.status).toBe(200);
      expect(fdList.status).toBe(200);
      expect(mgmtList.body.data.items).toHaveLength(2);
      expect(fdList.body.data).toEqual(mgmtList.body.data);

      const contactItemMgmt = mgmtList.body.data.items.find((i) => i.id === fbContact.id);
      expect(contactItemMgmt.email).toBe("dept-hidden-email-sentinel@example.com");
      expect(contactItemMgmt.phone).toBe("+2348099911122");

      const anonItemMgmt = mgmtList.body.data.items.find((i) => i.id === fbAnon.id);
      expect(anonItemMgmt).toMatchObject({
        guestName: null,
        email: null,
        phone: null,
        roomNumber: null,
        block: null,
        rating: null,
      });

      // Both FACILITY and HOUSEKEEPING see ALL feedback regardless of topic, with zero email/phone
      for (const deptToken of [facilityToken, hkToken]) {
        const deptList = await request(app)
          .get("/api/v1/staff/feedback")
          .set("Authorization", `Bearer ${deptToken}`);
        expect(deptList.status).toBe(200);
        expect(deptList.body.data.items).toHaveLength(2);

        const serializedList = JSON.stringify(deptList.body);
        expect(serializedList).not.toContain("dept-hidden-email-sentinel@example.com");
        expect(serializedList).not.toContain("+2348099911122");
        for (const item of deptList.body.data.items) {
          expect(Object.prototype.hasOwnProperty.call(item, "email")).toBe(false);
          expect(Object.prototype.hasOwnProperty.call(item, "phone")).toBe(false);
        }

        const deptDetail = await request(app)
          .get(`/api/v1/staff/feedback/${fbContact.id}`)
          .set("Authorization", `Bearer ${deptToken}`);
        expect(deptDetail.status).toBe(200);
        expect(deptDetail.body.data.guestName).toBe("Adaeze Nwosu");
        expect(deptDetail.body.data.roomNumber).toBe("E-204");
        expect(deptDetail.body.data.block).toBe("EBENEZER");
        expect(Object.prototype.hasOwnProperty.call(deptDetail.body.data, "email")).toBe(false);
        expect(Object.prototype.hasOwnProperty.call(deptDetail.body.data, "phone")).toBe(false);
        expect(deptDetail.body.data.activities).toHaveLength(1);
        expect(deptDetail.body.data.activities[0].actorAccountId).toBeUndefined();

        const serializedDetail = JSON.stringify(deptDetail.body);
        expect(serializedDetail).not.toContain("dept-hidden-email-sentinel@example.com");
        expect(serializedDetail).not.toContain("+2348099911122");
        expect(serializedDetail).not.toContain("actorAccountId");
      }

      // Nonexistent ID -> 404
      expect(
        (
          await request(app)
            .get(`/api/v1/staff/feedback/${crypto.randomUUID()}`)
            .set("Authorization", `Bearer ${mgmtToken}`)
        ).status
      ).toBe(404);
    });

    it("supports pagination, status/topic/kind/date/reference filters, combined filters, rejects invalid filters, and never searches guest PII", async () => {
      const fb1 = await submitFeedbackFixture({
        kind: "GENERAL",
        topic: "Food",
        message: "Item one feedback.",
      });
      const fb2 = await submitFeedbackFixture({
        kind: "SUGGESTION",
        topic: "Facilities",
        message: "Item two feedback.",
      });
      const fb3 = await submitFeedbackFixture({
        kind: "COMPLIMENT",
        topic: "Facilities",
        message: "Item three feedback.",
      });

      // Set distinct dates and statuses for filtering
      await prisma.feedback.update({
        where: { id: fb1.id },
        data: { status: "REVIEWED", createdAt: new Date("2026-12-01T10:00:00.000Z") },
      });
      await prisma.feedback.update({
        where: { id: fb2.id },
        data: { status: "ARCHIVED", createdAt: new Date("2026-12-10T10:00:00.000Z") },
      });
      await prisma.feedback.update({
        where: { id: fb3.id },
        data: { status: "NEW", createdAt: new Date("2026-12-15T10:00:00.000Z") },
      });

      // Pagination
      const page1 = await request(app)
        .get("/api/v1/staff/feedback?page=1&pageSize=2")
        .set("Authorization", `Bearer ${mgmtToken}`);
      expect(page1.status).toBe(200);
      expect(page1.body.data.items).toHaveLength(2);
      expect(page1.body.data.pagination).toEqual({
        page: 1,
        pageSize: 2,
        total: 3,
        totalPages: 2,
      });

      const page2 = await request(app)
        .get("/api/v1/staff/feedback?page=2&pageSize=2")
        .set("Authorization", `Bearer ${mgmtToken}`);
      expect(page2.body.data.items).toHaveLength(1);

      // Status, topic, kind, date-range, and combined filters
      const byStatus = await request(app)
        .get("/api/v1/staff/feedback?status=ARCHIVED")
        .set("Authorization", `Bearer ${mgmtToken}`);
      expect(byStatus.body.data.items.map((i) => i.id)).toEqual([fb2.id]);

      const byCombined = await request(app)
        .get("/api/v1/staff/feedback?topic=Facilities&kind=COMPLIMENT&from=2026-12-12&to=2026-12-16")
        .set("Authorization", `Bearer ${facilityToken}`);
      expect(byCombined.body.data.items.map((i) => i.id)).toEqual([fb3.id]);

      // Reference search matches Feedback.reference only, NEVER guest email/phone/name
      const byRef = await request(app)
        .get(`/api/v1/staff/feedback?reference=${encodeURIComponent(fb1.reference)}`)
        .set("Authorization", `Bearer ${facilityToken}`);
      expect(byRef.body.data.items.map((i) => i.id)).toEqual([fb1.id]);

      const byEmailProbe = await request(app)
        .get("/api/v1/staff/feedback?reference=dept-hidden-email-sentinel")
        .set("Authorization", `Bearer ${facilityToken}`);
      expect(byEmailProbe.status).toBe(200);
      expect(byEmailProbe.body.data.items).toHaveLength(0);

      // Invalid filters -> 400
      for (const badQs of [
        "status=INVALID",
        "topic=Parking",
        "kind=COMPLAINT",
        "page=0",
        "pageSize=101",
        "from=not-a-date",
        "from=2026-12-15&to=2026-12-01",
      ]) {
        const res = await request(app)
          .get(`/api/v1/staff/feedback?${badQs}`)
          .set("Authorization", `Bearer ${mgmtToken}`);
        expect(res.status, `Expected 400 for ?${badQs}`).toBe(400);
      }
    });
  });

  describe("3. Internal notes (all roles, ARCHIVED support, audit, rollback, concurrency, zero emails)", () => {
    it("allows all 3 roles to add notes including on ARCHIVED feedback without changing status, writes safe audits, rolls back on audit failure, and supports concurrent notes", async () => {
      const fb = await submitFeedbackFixture();
      await prisma.feedback.update({
        where: { id: fb.id },
        data: { status: "ARCHIVED" },
      });

      const notifsBefore = await prisma.notification.count();

      // Validation errors & nonexistent feedback
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/feedback/${fb.id}/notes`)
            .set("Authorization", `Bearer ${mgmtToken}`)
            .send({ note: "Hi" })
        ).status
      ).toBe(400);
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/feedback/${crypto.randomUUID()}/notes`)
            .set("Authorization", `Bearer ${mgmtToken}`)
            .send({ note: "Valid note on missing feedback." })
        ).status
      ).toBe(404);

      // Audit failure rolls back FeedbackActivity creation
      await expect(
        addStaffFeedbackNote(
          facilityAcct,
          fb.id,
          { note: "Rolled back note text." },
          {
            auditRecorder: async () => {
              throw new Error("Simulated feedback note audit failure");
            },
          }
        )
      ).rejects.toThrow("Simulated feedback note audit failure");
      expect(await prisma.feedbackActivity.count({ where: { feedbackId: fb.id } })).toBe(1); // Only initial FEEDBACK_SUBMITTED

      // Concurrent note submissions from Management, Front Desk, and Department on ARCHIVED feedback
      const [mgmtNoteRes, fdNoteRes, deptNoteRes] = await Promise.all([
        request(app)
          .post(`/api/v1/staff/feedback/${fb.id}/notes`)
          .set("Authorization", `Bearer ${mgmtToken}`)
          .set("X-Request-Id", "req-note-mgmt")
          .send({ note: "MGMT_NOTE_SECRET: Reviewed archive for quarterly summary." }),
        request(app)
          .post(`/api/v1/staff/feedback/${fb.id}/notes`)
          .set("Authorization", `Bearer ${frontDeskToken}`)
          .set("X-Request-Id", "req-note-fd")
          .send({ note: "FD_NOTE_SECRET: Guest mentioned this again at checkout." }),
        request(app)
          .post(`/api/v1/staff/feedback/${fb.id}/notes`)
          .set("Authorization", `Bearer ${facilityToken}`)
          .set("X-Request-Id", "req-note-dept")
          .send({ note: "DEPT_NOTE_SECRET: Shared with kitchen maintenance team." }),
      ]);

      expect(mgmtNoteRes.status).toBe(201);
      expect(fdNoteRes.status).toBe(201);
      expect(deptNoteRes.status).toBe(201);

      for (const res of [mgmtNoteRes, fdNoteRes, deptNoteRes]) {
        expect(res.body.data.action).toBe("NOTE_ADDED");
        expect(res.body.data.fromStatus).toBeNull();
        expect(res.body.data.toStatus).toBeNull();
        expect(res.body.data.actorAccountId).toBeUndefined();
      }

      // ARCHIVED status and version remain completely unchanged
      const afterFeedback = await prisma.feedback.findUnique({ where: { id: fb.id } });
      expect(afterFeedback.status).toBe("ARCHIVED");
      expect(afterFeedback.version).toBe(1);

      // Detail endpoint shows initial activity + all 3 concurrent notes chronologically (4 total)
      const detailRes = await request(app)
        .get(`/api/v1/staff/feedback/${fb.id}`)
        .set("Authorization", `Bearer ${hkToken}`);
      expect(detailRes.status).toBe(200);
      expect(detailRes.body.data.activities).toHaveLength(4);
      const noteTexts = detailRes.body.data.activities.map((a) => a.note);
      expect(noteTexts).toContain("MGMT_NOTE_SECRET: Reviewed archive for quarterly summary.");
      expect(noteTexts).toContain("FD_NOTE_SECRET: Guest mentioned this again at checkout.");
      expect(noteTexts).toContain("DEPT_NOTE_SECRET: Shared with kitchen maintenance team.");

      // 3 FEEDBACK_NOTE_ADDED audit events recorded WITHOUT note text or guest PII
      const noteAudits = await prisma.auditEvent.findMany({
        where: { entityType: "FEEDBACK", entityId: fb.id, action: "FEEDBACK_NOTE_ADDED" },
      });
      expect(noteAudits).toHaveLength(3);
      const serializedAudits = JSON.stringify(noteAudits);
      expect(serializedAudits).not.toContain("MGMT_NOTE_SECRET");
      expect(serializedAudits).not.toContain("FD_NOTE_SECRET");
      expect(serializedAudits).not.toContain("DEPT_NOTE_SECRET");
      expect(serializedAudits).not.toContain("dept-hidden-email-sentinel@example.com");
      expect(serializedAudits).not.toContain("+2348099911122");

      // Zero new Notification records created by note additions
      expect(await prisma.notification.count()).toBe(notifsBefore);
    });
  });
});
