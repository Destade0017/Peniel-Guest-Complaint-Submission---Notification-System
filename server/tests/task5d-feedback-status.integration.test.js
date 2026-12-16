import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import request from "supertest";
import { describe, it, expect, beforeEach, afterAll } from "vitest";
import app from "../src/app.js";
import prisma from "../src/db/prisma.js";
import { seedDepartments } from "../prisma/seed-departments.js";
import { seedStaffAccounts } from "../prisma/seed-staff.js";
import {
  archiveStaffFeedback,
  reopenStaffFeedback,
  updateStaffFeedbackStatus,
} from "../src/services/staff-feedback.service.js";
import { cleanTestDatabase } from "./helpers/test-db-cleanup.js";

async function loginAs(email, password = "TestPassword123!") {
  const res = await request(app).post("/api/v1/auth/login").send({ email, password });
  expect(res.status).toBe(200);
  return res.body.data.token;
}

describe("Task 5D — Feedback Status Management, Archiving & Reopening", () => {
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

  async function submitFeedbackFixture(overrides = {}) {
    const res = await request(app)
      .post("/api/v1/feedback")
      .send({
        kind: "SUGGESTION",
        topic: "Services",
        message: "Extend gym opening hours on weekends.",
        rating: 4,
        guestName: "Chinedu Okafor",
        email: "feedback-pii-sentinel@example.com",
        phone: "+2348011122233",
        roomNumber: "B-102",
        block: "BETHANY",
        ...overrides,
      });
    expect(res.status).toBe(201);
    return prisma.feedback.findUnique({ where: { reference: res.body.data.reference } });
  }

  describe("1. Authentication, role authorization & service-level fail-closed guards", () => {
    it("enforces 401 unauthenticated/inactive and 403 for DEPARTMENT and unauthorized service calls", async () => {
      const fb = await submitFeedbackFixture();

      // Unauthenticated -> 401 on all 3 endpoints
      expect(
        (await request(app).patch(`/api/v1/staff/feedback/${fb.id}/status`).send({ status: "REVIEWED" })).status
      ).toBe(401);
      expect((await request(app).post(`/api/v1/staff/feedback/${fb.id}/archive`).send({})).status).toBe(401);
      expect((await request(app).post(`/api/v1/staff/feedback/${fb.id}/reopen`).send({})).status).toBe(401);

      // DEPARTMENT -> 403 on all 3 endpoints
      expect(
        (
          await request(app)
            .patch(`/api/v1/staff/feedback/${fb.id}/status`)
            .set("Authorization", `Bearer ${facilityToken}`)
            .send({ status: "REVIEWED" })
        ).status
      ).toBe(403);
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/feedback/${fb.id}/archive`)
            .set("Authorization", `Bearer ${facilityToken}`)
            .send({})
        ).status
      ).toBe(403);
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/feedback/${fb.id}/reopen`)
            .set("Authorization", `Bearer ${facilityToken}`)
            .send({})
        ).status
      ).toBe(403);

      // FRONT_DESK cannot reopen -> 403
      await prisma.feedback.update({ where: { id: fb.id }, data: { status: "ARCHIVED" } });
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/feedback/${fb.id}/reopen`)
            .set("Authorization", `Bearer ${frontDeskToken}`)
            .send({})
        ).status
      ).toBe(403);

      // Deactivated account -> 401
      await prisma.staffAccount.update({ where: { id: frontDesk.id }, data: { isActive: false } });
      expect(
        (
          await request(app)
            .patch(`/api/v1/staff/feedback/${fb.id}/status`)
            .set("Authorization", `Bearer ${frontDeskToken}`)
            .send({ status: "REVIEWED" })
        ).status
      ).toBe(401);

      // Service-level authorization fails closed for unexpected/inactive/DEPARTMENT users
      for (const badUser of [
        null,
        { id: "u1", role: "GUEST" },
        { id: "u2", role: "ADMIN" },
        { id: "u3", role: "MANAGEMENT", isActive: false },
        facilityAcct,
      ]) {
        await expect(
          updateStaffFeedbackStatus(badUser, fb.id, { status: "REVIEWED" })
        ).rejects.toMatchObject({ statusCode: 403 });
        await expect(archiveStaffFeedback(badUser, fb.id, {})).rejects.toMatchObject({
          statusCode: 403,
        });
        await expect(reopenStaffFeedback(badUser, fb.id, {})).rejects.toMatchObject({
          statusCode: 403,
        });
      }
      await expect(reopenStaffFeedback(frontDesk, fb.id, {})).rejects.toMatchObject({
        statusCode: 403,
      });
    });
  });

  describe("2. Normal lifecycle progression (MANAGEMENT & FRONT_DESK)", () => {
    it("allows both MANAGEMENT and FRONT_DESK to advance NEW -> REVIEWED -> ACTION_REQUIRED -> COMPLETED one step at a time", async () => {
      const notifsBefore = await prisma.notification.count();

      // Management progression
      const fbMgmt = await submitFeedbackFixture();
      const m1 = await request(app)
        .patch(`/api/v1/staff/feedback/${fbMgmt.id}/status`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .set("X-Request-Id", "req-m1")
        .send({ status: "REVIEWED", note: "  Reviewed during morning briefing.  " });
      expect(m1.status).toBe(200);
      expect(m1.body.data.status).toBe("REVIEWED");
      expect(m1.body.data.version).toBe(2);

      const m2 = await request(app)
        .patch(`/api/v1/staff/feedback/${fbMgmt.id}/status`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .send({ status: "ACTION_REQUIRED", note: "   " }); // blank note -> stored as null
      expect(m2.status).toBe(200);
      expect(m2.body.data.status).toBe("ACTION_REQUIRED");
      expect(m2.body.data.version).toBe(3);

      const m3 = await request(app)
        .patch(`/api/v1/staff/feedback/${fbMgmt.id}/status`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .send({ status: "COMPLETED" });
      expect(m3.status).toBe(200);
      expect(m3.body.data.status).toBe("COMPLETED");
      expect(m3.body.data.version).toBe(4);

      // Verify activity chronology & trimmed/null notes without actorAccountId
      const mgmtActivities = m3.body.data.activities;
      expect(mgmtActivities).toHaveLength(4);
      expect(mgmtActivities.map((a) => [a.action, a.fromStatus, a.toStatus])).toEqual([
        ["FEEDBACK_SUBMITTED", null, "NEW"],
        ["STATUS_CHANGED", "NEW", "REVIEWED"],
        ["STATUS_CHANGED", "REVIEWED", "ACTION_REQUIRED"],
        ["STATUS_CHANGED", "ACTION_REQUIRED", "COMPLETED"],
      ]);
      expect(mgmtActivities[1].note).toBe("Reviewed during morning briefing.");
      expect(mgmtActivities[2].note).toBeNull();
      expect(mgmtActivities[3].note).toBeNull();
      expect(JSON.stringify(m3.body)).not.toContain("actorAccountId");

      // Front Desk progression
      const fbFd = await submitFeedbackFixture();
      for (const [nextStatus, expectedVersion] of [
        ["REVIEWED", 2],
        ["ACTION_REQUIRED", 3],
        ["COMPLETED", 4],
      ]) {
        const res = await request(app)
          .patch(`/api/v1/staff/feedback/${fbFd.id}/status`)
          .set("Authorization", `Bearer ${frontDeskToken}`)
          .send({ status: nextStatus });
        expect(res.status).toBe(200);
        expect(res.body.data.status).toBe(nextStatus);
        expect(res.body.data.version).toBe(expectedVersion);
      }

      // Zero new notifications created by status updates (only 2 from initial fixture submissions)
      expect(await prisma.notification.count()).toBe(notifsBefore + 2);
    });
  });

  describe("3. Archiving rules (MANAGEMENT vs FRONT_DESK)", () => {
    it("allows MANAGEMENT to archive from any non-archived status (NEW, REVIEWED, ACTION_REQUIRED, COMPLETED)", async () => {
      for (const startStatus of ["NEW", "REVIEWED", "ACTION_REQUIRED", "COMPLETED"]) {
        const fb = await submitFeedbackFixture();
        if (startStatus !== "NEW") {
          await prisma.feedback.update({ where: { id: fb.id }, data: { status: startStatus } });
        }

        const res = await request(app)
          .post(`/api/v1/staff/feedback/${fb.id}/archive`)
          .set("Authorization", `Bearer ${mgmtToken}`)
          .send({ note: `Archived from ${startStatus} by management.` });

        expect(res.status, `MANAGEMENT archive from ${startStatus}`).toBe(200);
        expect(res.body.data.status).toBe("ARCHIVED");
        expect(res.body.data.version).toBe(2);
        const lastActivity = res.body.data.activities[res.body.data.activities.length - 1];
        expect(lastActivity).toMatchObject({
          action: "ARCHIVED",
          fromStatus: startStatus,
          toStatus: "ARCHIVED",
          actorRole: "MANAGEMENT",
          note: `Archived from ${startStatus} by management.`,
        });
      }
    });

    it("allows FRONT_DESK to archive only from REVIEWED or COMPLETED and rejects NEW and ACTION_REQUIRED with 403", async () => {
      // Allowed: REVIEWED and COMPLETED
      for (const startStatus of ["REVIEWED", "COMPLETED"]) {
        const fb = await submitFeedbackFixture();
        await prisma.feedback.update({ where: { id: fb.id }, data: { status: startStatus } });

        const res = await request(app)
          .post(`/api/v1/staff/feedback/${fb.id}/archive`)
          .set("Authorization", `Bearer ${frontDeskToken}`)
          .send({});

        expect(res.status, `FRONT_DESK archive from ${startStatus}`).toBe(200);
        expect(res.body.data.status).toBe("ARCHIVED");
        expect(res.body.data.version).toBe(2);
      }

      // Forbidden: NEW and ACTION_REQUIRED
      for (const blockedStatus of ["NEW", "ACTION_REQUIRED"]) {
        const fb = await submitFeedbackFixture();
        if (blockedStatus !== "NEW") {
          await prisma.feedback.update({ where: { id: fb.id }, data: { status: blockedStatus } });
        }

        const res = await request(app)
          .post(`/api/v1/staff/feedback/${fb.id}/archive`)
          .set("Authorization", `Bearer ${frontDeskToken}`)
          .send({ note: "Attempted archive." });

        expect(res.status, `FRONT_DESK blocked from archiving ${blockedStatus}`).toBe(403);
        const unchanged = await prisma.feedback.findUnique({ where: { id: fb.id } });
        expect(unchanged.status).toBe(blockedStatus);
        expect(unchanged.version).toBe(1);
      }
    });
  });

  describe("4. Reopening rules & preservation of Task 5C internal notes on ARCHIVED feedback", () => {
    it("allows MANAGEMENT to reopen ARCHIVED -> NEW, blocks non-archived reopen with 409, and preserves chronological notes", async () => {
      const fb = await submitFeedbackFixture();

      // Cannot reopen NEW feedback -> 409
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/feedback/${fb.id}/reopen`)
            .set("Authorization", `Bearer ${mgmtToken}`)
            .send({})
        ).status
      ).toBe(409);

      // Archive via Management
      const archived = await request(app)
        .post(`/api/v1/staff/feedback/${fb.id}/archive`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .send({ note: "Archived for now." });
      expect(archived.status).toBe(200);

      // Task 5C internal notes still work on ARCHIVED feedback
      const noteOnArchived = await request(app)
        .post(`/api/v1/staff/feedback/${fb.id}/notes`)
        .set("Authorization", `Bearer ${facilityToken}`)
        .send({ note: "Department follow-up note on archived feedback." });
      expect(noteOnArchived.status).toBe(201);

      // Reopen ARCHIVED -> NEW
      const reopened = await request(app)
        .post(`/api/v1/staff/feedback/${fb.id}/reopen`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .send({ note: "Reopened for further review." });
      expect(reopened.status).toBe(200);
      expect(reopened.body.data.status).toBe("NEW");
      expect(reopened.body.data.version).toBe(3);

      // Chronology preserved: SUBMITTED -> ARCHIVED -> NOTE_ADDED -> REOPENED
      expect(reopened.body.data.activities.map((a) => a.action)).toEqual([
        "FEEDBACK_SUBMITTED",
        "ARCHIVED",
        "NOTE_ADDED",
        "REOPENED",
      ]);
      expect(reopened.body.data.activities[3]).toMatchObject({
        action: "REOPENED",
        fromStatus: "ARCHIVED",
        toStatus: "NEW",
        note: "Reopened for further review.",
      });
    });
  });

  describe("5. Invalid transitions, validation errors & 404 handling", () => {
    it("rejects skipped, backward, same-status, wrong-endpoint targets, re-archiving, invalid payloads, and missing IDs", async () => {
      const fb = await submitFeedbackFixture();

      // Skipping from NEW -> ACTION_REQUIRED or COMPLETED -> 409
      for (const skipTarget of ["ACTION_REQUIRED", "COMPLETED"]) {
        const res = await request(app)
          .patch(`/api/v1/staff/feedback/${fb.id}/status`)
          .set("Authorization", `Bearer ${mgmtToken}`)
          .send({ status: skipTarget });
        expect(res.status, `Skip NEW -> ${skipTarget}`).toBe(409);
      }

      // Archive or reopen target via PATCH /status -> 400
      for (const dedicatedTarget of ["ARCHIVED", "NEW"]) {
        const res = await request(app)
          .patch(`/api/v1/staff/feedback/${fb.id}/status`)
          .set("Authorization", `Bearer ${mgmtToken}`)
          .send({ status: dedicatedTarget });
        expect(res.status, `Dedicated target ${dedicatedTarget} on PATCH /status`).toBe(400);
      }

      // Invalid payloads -> 400
      expect(
        (
          await request(app)
            .patch(`/api/v1/staff/feedback/${fb.id}/status`)
            .set("Authorization", `Bearer ${mgmtToken}`)
            .send({ status: "BOGUS" })
        ).status
      ).toBe(400);
      expect(
        (
          await request(app)
            .patch(`/api/v1/staff/feedback/${fb.id}/status`)
            .set("Authorization", `Bearer ${mgmtToken}`)
            .send({ status: "REVIEWED", note: "ab" })
        ).status
      ).toBe(400);
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/feedback/${fb.id}/archive`)
            .set("Authorization", `Bearer ${mgmtToken}`)
            .send({ note: 12345 })
        ).status
      ).toBe(400);

      // Backward & same-status from COMPLETED -> 409
      await prisma.feedback.update({ where: { id: fb.id }, data: { status: "COMPLETED" } });
      for (const badTarget of ["REVIEWED", "ACTION_REQUIRED", "COMPLETED"]) {
        const res = await request(app)
          .patch(`/api/v1/staff/feedback/${fb.id}/status`)
          .set("Authorization", `Bearer ${mgmtToken}`)
          .send({ status: badTarget });
        expect(res.status, `COMPLETED -> ${badTarget}`).toBe(409);
      }

      // From ARCHIVED: cannot advance via PATCH /status (409) and cannot archive again (409)
      await prisma.feedback.update({ where: { id: fb.id }, data: { status: "ARCHIVED" } });
      expect(
        (
          await request(app)
            .patch(`/api/v1/staff/feedback/${fb.id}/status`)
            .set("Authorization", `Bearer ${mgmtToken}`)
            .send({ status: "REVIEWED" })
        ).status
      ).toBe(409);
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/feedback/${fb.id}/archive`)
            .set("Authorization", `Bearer ${mgmtToken}`)
            .send({})
        ).status
      ).toBe(409);

      // Nonexistent feedback ID -> 404 on all 3 endpoints
      const missingId = crypto.randomUUID();
      expect(
        (
          await request(app)
            .patch(`/api/v1/staff/feedback/${missingId}/status`)
            .set("Authorization", `Bearer ${mgmtToken}`)
            .send({ status: "REVIEWED" })
        ).status
      ).toBe(404);
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/feedback/${missingId}/archive`)
            .set("Authorization", `Bearer ${mgmtToken}`)
            .send({})
        ).status
      ).toBe(404);
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/feedback/${missingId}/reopen`)
            .set("Authorization", `Bearer ${mgmtToken}`)
            .send({})
        ).status
      ).toBe(404);
    });
  });

  describe("6. Audit integrity, PII/note redaction & transactional rollback", () => {
    it("records safe audit events without note or guest PII and rolls back completely if audit fails", async () => {
      const fb = await submitFeedbackFixture();
      const notifsBefore = await prisma.notification.count();

      // Rollback on audit failure
      await expect(
        updateStaffFeedbackStatus(
          mgmt,
          fb.id,
          { status: "REVIEWED", note: "Should roll back." },
          {
            auditRecorder: async () => {
              throw new Error("Simulated status audit failure");
            },
          }
        )
      ).rejects.toThrow("Simulated status audit failure");

      const afterRollback = await prisma.feedback.findUnique({ where: { id: fb.id } });
      expect(afterRollback.status).toBe("NEW");
      expect(afterRollback.version).toBe(1);
      expect(await prisma.feedbackActivity.count({ where: { feedbackId: fb.id } })).toBe(1);

      // Successful advance -> archive -> reopen
      await request(app)
        .patch(`/api/v1/staff/feedback/${fb.id}/status`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .set("X-Request-Id", "req-audit-status")
        .send({ status: "REVIEWED", note: "SECRET_STATUS_NOTE_1" });
      await request(app)
        .post(`/api/v1/staff/feedback/${fb.id}/archive`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .set("X-Request-Id", "req-audit-archive")
        .send({ note: "SECRET_ARCHIVE_NOTE_2" });
      await request(app)
        .post(`/api/v1/staff/feedback/${fb.id}/reopen`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .set("X-Request-Id", "req-audit-reopen")
        .send({ note: "SECRET_REOPEN_NOTE_3" });

      const audits = await prisma.auditEvent.findMany({
        where: {
          entityType: "FEEDBACK",
          entityId: fb.id,
          action: {
            in: ["FEEDBACK_STATUS_CHANGED", "FEEDBACK_ARCHIVED", "FEEDBACK_REOPENED"],
          },
        },
        orderBy: { createdAt: "asc" },
      });

      expect(audits).toHaveLength(3);
      expect(audits.map((a) => a.action)).toEqual([
        "FEEDBACK_STATUS_CHANGED",
        "FEEDBACK_ARCHIVED",
        "FEEDBACK_REOPENED",
      ]);
      expect(audits[0].metadata).toMatchObject({
        reference: fb.reference,
        fromStatus: "NEW",
        toStatus: "REVIEWED",
        version: 2,
      });
      expect(audits[1].metadata).toMatchObject({
        reference: fb.reference,
        fromStatus: "REVIEWED",
        toStatus: "ARCHIVED",
        version: 3,
      });
      expect(audits[2].metadata).toMatchObject({
        reference: fb.reference,
        fromStatus: "ARCHIVED",
        toStatus: "NEW",
        version: 4,
      });

      const serialized = JSON.stringify(audits);
      expect(serialized).not.toContain("SECRET_STATUS_NOTE_1");
      expect(serialized).not.toContain("SECRET_ARCHIVE_NOTE_2");
      expect(serialized).not.toContain("SECRET_REOPEN_NOTE_3");
      expect(serialized).not.toContain("feedback-pii-sentinel@example.com");
      expect(serialized).not.toContain("+2348011122233");
      expect(serialized).not.toContain("Chinedu Okafor");

      // Zero new notifications created
      expect(await prisma.notification.count()).toBe(notifsBefore);
    });
  });

  describe("7. Overlapping concurrency safety (Promise.all races)", () => {
    it("serializes simultaneous status advances, simultaneous archives, and simultaneous reopens with [200, 409]", async () => {
      // Race 1: Two simultaneous NEW -> REVIEWED transitions
      const fb1 = await submitFeedbackFixture();
      const [advA, advB] = await Promise.all([
        request(app)
          .patch(`/api/v1/staff/feedback/${fb1.id}/status`)
          .set("Authorization", `Bearer ${mgmtToken}`)
          .send({ status: "REVIEWED", note: "Advance A" }),
        request(app)
          .patch(`/api/v1/staff/feedback/${fb1.id}/status`)
          .set("Authorization", `Bearer ${frontDeskToken}`)
          .send({ status: "REVIEWED", note: "Advance B" }),
      ]);
      expect([advA.status, advB.status].sort()).toEqual([200, 409]);

      const fb1After = await prisma.feedback.findUnique({ where: { id: fb1.id } });
      expect(fb1After.status).toBe("REVIEWED");
      expect(fb1After.version).toBe(2);
      expect(
        await prisma.feedbackActivity.count({
          where: { feedbackId: fb1.id, action: "STATUS_CHANGED" },
        })
      ).toBe(1);
      expect(
        await prisma.auditEvent.count({
          where: { entityType: "FEEDBACK", entityId: fb1.id, action: "FEEDBACK_STATUS_CHANGED" },
        })
      ).toBe(1);

      // Race 2: Two simultaneous archives from REVIEWED
      const [archA, archB] = await Promise.all([
        request(app)
          .post(`/api/v1/staff/feedback/${fb1.id}/archive`)
          .set("Authorization", `Bearer ${mgmtToken}`)
          .send({ note: "Archive A" }),
        request(app)
          .post(`/api/v1/staff/feedback/${fb1.id}/archive`)
          .set("Authorization", `Bearer ${frontDeskToken}`)
          .send({ note: "Archive B" }),
      ]);
      expect([archA.status, archB.status].sort()).toEqual([200, 409]);

      const fb1Archived = await prisma.feedback.findUnique({ where: { id: fb1.id } });
      expect(fb1Archived.status).toBe("ARCHIVED");
      expect(fb1Archived.version).toBe(3);
      expect(
        await prisma.feedbackActivity.count({
          where: { feedbackId: fb1.id, action: "ARCHIVED" },
        })
      ).toBe(1);
      expect(
        await prisma.auditEvent.count({
          where: { entityType: "FEEDBACK", entityId: fb1.id, action: "FEEDBACK_ARCHIVED" },
        })
      ).toBe(1);

      // Race 3: Two simultaneous reopens from ARCHIVED
      const [reopenA, reopenB] = await Promise.all([
        request(app)
          .post(`/api/v1/staff/feedback/${fb1.id}/reopen`)
          .set("Authorization", `Bearer ${mgmtToken}`)
          .send({ note: "Reopen A" }),
        request(app)
          .post(`/api/v1/staff/feedback/${fb1.id}/reopen`)
          .set("Authorization", `Bearer ${mgmtToken}`)
          .send({ note: "Reopen B" }),
      ]);
      expect([reopenA.status, reopenB.status].sort()).toEqual([200, 409]);

      const fb1Reopened = await prisma.feedback.findUnique({ where: { id: fb1.id } });
      expect(fb1Reopened.status).toBe("NEW");
      expect(fb1Reopened.version).toBe(4);
      expect(
        await prisma.feedbackActivity.count({
          where: { feedbackId: fb1.id, action: "REOPENED" },
        })
      ).toBe(1);
      expect(
        await prisma.auditEvent.count({
          where: { entityType: "FEEDBACK", entityId: fb1.id, action: "FEEDBACK_REOPENED" },
        })
      ).toBe(1);
    });
  });
});
