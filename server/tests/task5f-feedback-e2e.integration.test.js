import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import request from "supertest";
import { describe, it, expect, vi, beforeEach, afterAll } from "vitest";
import app from "../src/app.js";
import prisma from "../src/db/prisma.js";
import { seedDepartments } from "../prisma/seed-departments.js";
import { seedStaffAccounts } from "../prisma/seed-staff.js";
import { processNextNotification } from "../src/workers/notification.worker.js";
import { cleanTestDatabase } from "./helpers/test-db-cleanup.js";

async function loginAs(email, password = "TestPassword123!") {
  const res = await request(app).post("/api/v1/auth/login").send({ email, password });
  expect(res.status).toBe(200);
  expect(res.body?.data?.token).toBeTruthy();
  return res.body.data.token;
}

describe("Task 5F — End-to-End Feedback Workflow Verification", () => {
  let mgmtToken;
  let frontDeskToken;
  let deptToken;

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
    deptToken = await loginAs("facility@peniel.example");
  });

  afterAll(async () => {
    await cleanTestDatabase(prisma);
    await prisma.$disconnect();
  });

  it("verifies Scenarios 1–3: anonymous & identified guest submissions, persistence, and mocked outbox delivery (SENT, retryable PENDING, permanent FAILED)", async () => {
    expect(process.env.RESEND_API_KEY).toBe("");

    // Scenario 1: Anonymous guest submission
    const anonRes = await request(app).post("/api/v1/feedback").send({
      kind: "SUGGESTION",
      topic: "Security",
      message: "Please add extra sensor lighting along the rear walkway.",
    });

    expect(anonRes.status).toBe(201);
    expect(anonRes.body.data.reference).toMatch(/^FB-\d{8}-[A-Z0-9]{6}$/);
    expect(anonRes.body.data.status).toBe("NEW");
    expect(anonRes.body.data.createdAt).toBeTruthy();
    expect(Object.keys(anonRes.body.data).sort()).toEqual(["createdAt", "reference", "status"]);

    const anonDb = await prisma.feedback.findUnique({
      where: { reference: anonRes.body.data.reference },
      include: { activities: true, notifications: true },
    });
    expect(anonDb).toBeTruthy();
    expect(anonDb.guestName).toBeNull();
    expect(anonDb.email).toBeNull();
    expect(anonDb.phone).toBeNull();
    expect(anonDb.rating).toBeNull();
    expect(anonDb.activities).toHaveLength(1);
    expect(anonDb.activities[0]).toMatchObject({
      action: "FEEDBACK_SUBMITTED",
      fromStatus: null,
      toStatus: "NEW",
    });
    expect(anonDb.notifications).toHaveLength(1);
    expect(anonDb.notifications[0]).toMatchObject({
      type: "INTERNAL_FEEDBACK_RECEIVED",
      status: "PENDING",
      toEmail: "management@example.com",
    });

    // Scenario 2: Identified guest submission
    const idRes = await request(app).post("/api/v1/feedback").send({
      kind: "COMPLIMENT",
      topic: "Food",
      message: "The breakfast chef prepared an exceptional meal every morning.",
      rating: 5,
      guestName: "Chidinma Eze",
      email: "chidinma.private@example.com",
      phone: "+2348099988776",
      roomNumber: "E-301",
      block: "EBENEZER",
    });

    expect(idRes.status).toBe(201);
    expect(idRes.body.data.reference).not.toBe(anonRes.body.data.reference);
    expect(Object.keys(idRes.body.data).sort()).toEqual(["createdAt", "reference", "status"]);
    expect(JSON.stringify(idRes.body)).not.toContain("chidinma.private@example.com");
    expect(JSON.stringify(idRes.body)).not.toContain("+2348099988776");

    const idDb = await prisma.feedback.findUnique({
      where: { reference: idRes.body.data.reference },
      include: { notifications: true },
    });
    expect(idDb).toMatchObject({
      guestName: "Chidinma Eze",
      email: "chidinma.private@example.com",
      phone: "+2348099988776",
      roomNumber: "E-301",
      block: "EBENEZER",
      rating: 5,
    });
    expect(idDb.notifications).toHaveLength(1);
    expect(idDb.notifications[0].toEmail).toBe("management@example.com");

    // Scenario 3: Notification processing with mocked email sender (no external Resend calls)
    // 3a. Successful delivery -> SENT
    const successEmailMock = vi.fn().mockResolvedValue({
      ok: true,
      providerMessageId: "mock-msg-001",
    });
    const sentNotif = await processNextNotification({ sendEmail: successEmailMock });
    expect(successEmailMock).toHaveBeenCalledTimes(1);
    expect(successEmailMock.mock.calls[0][0].to).toBe("management@example.com");
    expect(successEmailMock.mock.calls[0][0].subject).toContain(anonDb.reference);
    expect(sentNotif.status).toBe("SENT");
    expect(sentNotif.providerMessageId).toBe("mock-msg-001");
    expect(sentNotif.sentAt).toBeTruthy();

    // 3b. Retryable failure -> stays PENDING with scheduled nextAttemptAt
    const retryableMock = vi.fn().mockResolvedValue({
      ok: false,
      retryable: true,
      errorCode: "RESEND_503",
      errorMessage: "Simulated temporary provider outage",
    });
    const retriedNotif = await processNextNotification({ sendEmail: retryableMock });
    expect(retryableMock).toHaveBeenCalledTimes(1);
    expect(retriedNotif.status).toBe("PENDING");
    expect(retriedNotif.attempts).toBe(1);
    expect(retriedNotif.nextAttemptAt).toBeTruthy();
    expect(retriedNotif.lastErrorCode).toBe("RESEND_503");

    // 3c. Permanent failure -> FAILED with null nextAttemptAt
    const permRes = await request(app).post("/api/v1/feedback").send({
      kind: "GENERAL",
      topic: "Other",
      message: "Testing permanent failure notification handling.",
    });
    expect(permRes.status).toBe(201);

    const permanentMock = vi.fn().mockResolvedValue({
      ok: false,
      retryable: false,
      errorCode: "RESEND_400",
      errorMessage: "Simulated permanent rejection",
    });
    const failedNotif = await processNextNotification({ sendEmail: permanentMock });
    expect(permanentMock).toHaveBeenCalledTimes(1);
    expect(failedNotif.status).toBe("FAILED");
    expect(failedNotif.nextAttemptAt).toBeNull();
    expect(failedNotif.lastErrorCode).toBe("RESEND_400");
  });

  it("verifies Scenarios 4–8: complete multi-role lifecycle (privacy, notes, progression, archive/reopen, audit & zero status notifications)", async () => {
    // Submit identified feedback
    const submitRes = await request(app).post("/api/v1/feedback").send({
      kind: "SUGGESTION",
      topic: "Facilities",
      message: "Gym air conditioning should be turned on 30 minutes earlier.",
      rating: 4,
      guestName: "Tunde Bakare",
      email: "tunde-hidden-from-dept@example.com",
      phone: "+2348012345678",
      roomNumber: "B-105",
      block: "BETHANY",
    });
    expect(submitRes.status).toBe(201);

    const fb = await prisma.feedback.findUnique({
      where: { reference: submitRes.body.data.reference },
    });
    const notificationsAfterSubmit = await prisma.notification.count();
    expect(notificationsAfterSubmit).toBe(1);

    // Scenario 4: Role-based read access & API-level privacy
    const mgmtDetail = await request(app)
      .get(`/api/v1/staff/feedback/${fb.id}`)
      .set("Authorization", `Bearer ${mgmtToken}`);
    expect(mgmtDetail.status).toBe(200);
    expect(mgmtDetail.body.data.email).toBe("tunde-hidden-from-dept@example.com");
    expect(mgmtDetail.body.data.phone).toBe("+2348012345678");

    const fdDetail = await request(app)
      .get(`/api/v1/staff/feedback/${fb.id}`)
      .set("Authorization", `Bearer ${frontDeskToken}`);
    expect(fdDetail.status).toBe(200);
    expect(fdDetail.body.data.email).toBe("tunde-hidden-from-dept@example.com");
    expect(fdDetail.body.data.phone).toBe("+2348012345678");

    const deptList = await request(app)
      .get("/api/v1/staff/feedback")
      .set("Authorization", `Bearer ${deptToken}`);
    expect(deptList.status).toBe(200);
    expect(deptList.body.data.items).toHaveLength(1);
    expect(Object.prototype.hasOwnProperty.call(deptList.body.data.items[0], "email")).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(deptList.body.data.items[0], "phone")).toBe(false);

    const deptDetail = await request(app)
      .get(`/api/v1/staff/feedback/${fb.id}`)
      .set("Authorization", `Bearer ${deptToken}`);
    expect(deptDetail.status).toBe(200);
    expect(deptDetail.body.data.guestName).toBe("Tunde Bakare");
    expect(deptDetail.body.data.roomNumber).toBe("B-105");
    expect(deptDetail.body.data.block).toBe("BETHANY");
    expect(JSON.stringify(deptDetail.body)).not.toContain("tunde-hidden-from-dept@example.com");
    expect(JSON.stringify(deptDetail.body)).not.toContain("+2348012345678");

    // Scenario 5: Internal notes by all 3 roles (status & version unchanged)
    for (const [token, noteText] of [
      [deptToken, "DEPT_PRIVATE_NOTE: Checked AC timer schedule."],
      [frontDeskToken, "FD_PRIVATE_NOTE: Guest followed up politely at reception."],
      [mgmtToken, "MGMT_PRIVATE_NOTE: Approved earlier gym AC start."],
    ]) {
      const noteRes = await request(app)
        .post(`/api/v1/staff/feedback/${fb.id}/notes`)
        .set("Authorization", `Bearer ${token}`)
        .send({ note: noteText });
      expect(noteRes.status).toBe(201);
    }

    const afterNotes = await prisma.feedback.findUnique({ where: { id: fb.id } });
    expect(afterNotes.status).toBe("NEW");
    expect(afterNotes.version).toBe(1);

    // Scenario 6 & 7: Front Desk blocked archiving NEW (403); Department blocked changing status (403)
    expect(
      (
        await request(app)
          .post(`/api/v1/staff/feedback/${fb.id}/archive`)
          .set("Authorization", `Bearer ${frontDeskToken}`)
          .send({})
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .patch(`/api/v1/staff/feedback/${fb.id}/status`)
          .set("Authorization", `Bearer ${deptToken}`)
          .send({ status: "REVIEWED" })
      ).status
    ).toBe(403);

    // Invalid skip NEW -> COMPLETED rejected (409)
    expect(
      (
        await request(app)
          .patch(`/api/v1/staff/feedback/${fb.id}/status`)
          .set("Authorization", `Bearer ${mgmtToken}`)
          .send({ status: "COMPLETED" })
      ).status
    ).toBe(409);

    // Valid sequential progression: NEW -> REVIEWED (FD) -> ACTION_REQUIRED (MGMT) -> COMPLETED (FD)
    const s1 = await request(app)
      .patch(`/api/v1/staff/feedback/${fb.id}/status`)
      .set("Authorization", `Bearer ${frontDeskToken}`)
      .send({ status: "REVIEWED", note: "Logged for facility review." });
    expect(s1.status).toBe(200);
    expect(s1.body.data.status).toBe("REVIEWED");
    expect(s1.body.data.version).toBe(2);

    const s2 = await request(app)
      .patch(`/api/v1/staff/feedback/${fb.id}/status`)
      .set("Authorization", `Bearer ${mgmtToken}`)
      .send({ status: "ACTION_REQUIRED" });
    expect(s2.status).toBe(200);
    expect(s2.body.data.status).toBe("ACTION_REQUIRED");
    expect(s2.body.data.version).toBe(3);

    // Front Desk blocked archiving ACTION_REQUIRED (403)
    expect(
      (
        await request(app)
          .post(`/api/v1/staff/feedback/${fb.id}/archive`)
          .set("Authorization", `Bearer ${frontDeskToken}`)
          .send({})
      ).status
    ).toBe(403);

    const s3 = await request(app)
      .patch(`/api/v1/staff/feedback/${fb.id}/status`)
      .set("Authorization", `Bearer ${frontDeskToken}`)
      .send({ status: "COMPLETED" });
    expect(s3.status).toBe(200);
    expect(s3.body.data.status).toBe("COMPLETED");
    expect(s3.body.data.version).toBe(4);

    // Backward transition COMPLETED -> REVIEWED rejected (409)
    expect(
      (
        await request(app)
          .patch(`/api/v1/staff/feedback/${fb.id}/status`)
          .set("Authorization", `Bearer ${mgmtToken}`)
          .send({ status: "REVIEWED" })
      ).status
    ).toBe(409);

    // Department cannot archive (403); Front Desk CAN archive COMPLETED (200)
    expect(
      (
        await request(app)
          .post(`/api/v1/staff/feedback/${fb.id}/archive`)
          .set("Authorization", `Bearer ${deptToken}`)
          .send({})
      ).status
    ).toBe(403);

    const archRes = await request(app)
      .post(`/api/v1/staff/feedback/${fb.id}/archive`)
      .set("Authorization", `Bearer ${frontDeskToken}`)
      .send({ note: "Archived after completion." });
    expect(archRes.status).toBe(200);
    expect(archRes.body.data.status).toBe("ARCHIVED");
    expect(archRes.body.data.version).toBe(5);

    // Internal notes remain permitted while ARCHIVED without changing status/version
    const archivedNoteRes = await request(app)
      .post(`/api/v1/staff/feedback/${fb.id}/notes`)
      .set("Authorization", `Bearer ${deptToken}`)
      .send({ note: "Post-archive maintenance confirmation." });
    expect(archivedNoteRes.status).toBe(201);

    // Only Management can reopen ARCHIVED -> NEW
    expect(
      (
        await request(app)
          .post(`/api/v1/staff/feedback/${fb.id}/reopen`)
          .set("Authorization", `Bearer ${frontDeskToken}`)
          .send({})
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .post(`/api/v1/staff/feedback/${fb.id}/reopen`)
          .set("Authorization", `Bearer ${deptToken}`)
          .send({})
      ).status
    ).toBe(403);

    const reopenRes = await request(app)
      .post(`/api/v1/staff/feedback/${fb.id}/reopen`)
      .set("Authorization", `Bearer ${mgmtToken}`)
      .send({ note: "Reopened for seasonal check." });
    expect(reopenRes.status).toBe(200);
    expect(reopenRes.body.data.status).toBe("NEW");
    expect(reopenRes.body.data.version).toBe(6);

    // Management can archive directly from NEW
    const mgmtArchNew = await request(app)
      .post(`/api/v1/staff/feedback/${fb.id}/archive`)
      .set("Authorization", `Bearer ${mgmtToken}`)
      .send({});
    expect(mgmtArchNew.status).toBe(200);
    expect(mgmtArchNew.body.data.status).toBe("ARCHIVED");
    expect(mgmtArchNew.body.data.version).toBe(7);

    // Scenario 8: Full activity, audit, and notification consistency
    const activities = await prisma.feedbackActivity.findMany({
      where: { feedbackId: fb.id },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
    expect(activities.map((a) => a.action)).toEqual([
      "FEEDBACK_SUBMITTED",
      "NOTE_ADDED",
      "NOTE_ADDED",
      "NOTE_ADDED",
      "STATUS_CHANGED",
      "STATUS_CHANGED",
      "STATUS_CHANGED",
      "ARCHIVED",
      "NOTE_ADDED",
      "REOPENED",
      "ARCHIVED",
    ]);

    const audits = await prisma.auditEvent.findMany({
      where: { entityType: "FEEDBACK", entityId: fb.id },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
    expect(audits.map((a) => a.action)).toEqual([
      "FEEDBACK_SUBMITTED",
      "FEEDBACK_NOTE_ADDED",
      "FEEDBACK_NOTE_ADDED",
      "FEEDBACK_NOTE_ADDED",
      "FEEDBACK_STATUS_CHANGED",
      "FEEDBACK_STATUS_CHANGED",
      "FEEDBACK_STATUS_CHANGED",
      "FEEDBACK_ARCHIVED",
      "FEEDBACK_NOTE_ADDED",
      "FEEDBACK_REOPENED",
      "FEEDBACK_ARCHIVED",
    ]);

    const serializedAudits = JSON.stringify(audits);
    expect(serializedAudits).not.toContain("DEPT_PRIVATE_NOTE");
    expect(serializedAudits).not.toContain("FD_PRIVATE_NOTE");
    expect(serializedAudits).not.toContain("MGMT_PRIVATE_NOTE");
    expect(serializedAudits).not.toContain("tunde-hidden-from-dept@example.com");
    expect(serializedAudits).not.toContain("+2348012345678");

    // Zero new notifications generated by notes, status transitions, archives, or reopens
    expect(await prisma.notification.count()).toBe(notificationsAfterSubmit);
  });

  it("verifies Scenarios 9 & 10: unauthorized/invalid requests leave records untouched and concurrent status updates resolve with [200, 409]", async () => {
    const submitRes = await request(app).post("/api/v1/feedback").send({
      kind: "GENERAL",
      topic: "Accommodation",
      message: "Room towels were soft and clean.",
    });
    expect(submitRes.status).toBe(201);
    const fb = await prisma.feedback.findUnique({
      where: { reference: submitRes.body.data.reference },
    });

    // Scenario 9: Unauthenticated, invalid payload, and missing/malformed IDs
    expect((await request(app).get("/api/v1/staff/feedback")).status).toBe(401);
    expect((await request(app).get(`/api/v1/staff/feedback/${fb.id}`)).status).toBe(401);
    expect((await request(app).post(`/api/v1/staff/feedback/${fb.id}/notes`).send({ note: "Hi there" })).status).toBe(401);
    expect((await request(app).patch(`/api/v1/staff/feedback/${fb.id}/status`).send({ status: "REVIEWED" })).status).toBe(401);
    expect((await request(app).post(`/api/v1/staff/feedback/${fb.id}/archive`).send({})).status).toBe(401);
    expect((await request(app).post(`/api/v1/staff/feedback/${fb.id}/reopen`).send({})).status).toBe(401);

    expect(
      (
        await request(app)
          .get(`/api/v1/staff/feedback/${crypto.randomUUID()}`)
          .set("Authorization", `Bearer ${mgmtToken}`)
      ).status
    ).toBe(404);
    expect(
      (
        await request(app)
          .patch(`/api/v1/staff/feedback/${fb.id}/status`)
          .set("Authorization", `Bearer ${mgmtToken}`)
          .send({ status: "ARCHIVED" })
      ).status
    ).toBe(400);

    // Record completely unchanged after all rejected requests
    const unchanged = await prisma.feedback.findUnique({ where: { id: fb.id } });
    expect(unchanged.status).toBe("NEW");
    expect(unchanged.version).toBe(1);
    expect(await prisma.feedbackActivity.count({ where: { feedbackId: fb.id } })).toBe(1);

    // Scenario 10: Concurrent status transitions (Promise.all)
    const [resA, resB] = await Promise.all([
      request(app)
        .patch(`/api/v1/staff/feedback/${fb.id}/status`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .send({ status: "REVIEWED", note: "Management advance" }),
      request(app)
        .patch(`/api/v1/staff/feedback/${fb.id}/status`)
        .set("Authorization", `Bearer ${frontDeskToken}`)
        .send({ status: "REVIEWED", note: "Front Desk advance" }),
    ]);

    expect([resA.status, resB.status].sort()).toEqual([200, 409]);

    const afterRace = await prisma.feedback.findUnique({ where: { id: fb.id } });
    expect(afterRace.status).toBe("REVIEWED");
    expect(afterRace.version).toBe(2);
    expect(
      await prisma.feedbackActivity.count({
        where: { feedbackId: fb.id, action: "STATUS_CHANGED" },
      })
    ).toBe(1);
    expect(
      await prisma.auditEvent.count({
        where: { entityType: "FEEDBACK", entityId: fb.id, action: "FEEDBACK_STATUS_CHANGED" },
      })
    ).toBe(1);
  });
});
