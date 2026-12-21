import bcrypt from "bcryptjs";
import express from "express";
import request from "supertest";
import { describe, it, expect, beforeEach, afterAll } from "vitest";
import app from "../src/app.js";
import prisma from "../src/db/prisma.js";
import { seedDepartments } from "../prisma/seed-departments.js";
import { errorHandler, notFoundHandler } from "../src/middlewares/errorHandler.js";
import {
  createComplaintMessagePollRateLimiter,
  createComplaintMessageRateLimiter,
} from "../src/middlewares/rateLimitter.js";
import { requestIdMiddleware } from "../src/middlewares/requestId.js";
import { createStaffRouter } from "../src/routes/staff.routes.js";
import { reassignComplaintToDepartment } from "../src/services/staff-complaint.service.js";
import { createComplaintMessage } from "../src/services/complaint-message.service.js";
import { cleanTestDatabase } from "./helpers/test-db-cleanup.js";

async function loginAs(email, password = "TestPassword123!") {
  const res = await request(app).post("/api/v1/auth/login").send({ email, password });
  expect(res.status).toBe(200);
  return res.body.data.token;
}

describe("Phase S3B — Complaint Internal Conversation Backend", () => {
  let mgmt;
  let frontDesk;
  let facility;
  let housekeeping;
  let mgmtToken;
  let frontDeskToken;
  let facilityToken;
  let housekeepingToken;

  beforeEach(async () => {
    await cleanTestDatabase(prisma);
    await seedDepartments({
      extraLegacyKeys: ["MAINTENANCE", "RESERVATIONS", "FINANCE", "FACILITIES"],
    });

    const passwordHash = await bcrypt.hash("TestPassword123!", 10);
    mgmt = await prisma.staffAccount.create({
      data: {
        email: "mgmt@peniel.example",
        passwordHash,
        role: "MANAGEMENT",
        departmentKey: null,
        displayName: "Management Team",
        isActive: true,
        mustChangePassword: false,
      },
    });
    frontDesk = await prisma.staffAccount.create({
      data: {
        email: "frontdesk@peniel.example",
        passwordHash,
        role: "FRONT_DESK",
        departmentKey: null,
        displayName: "Front Desk Team",
        isActive: true,
        mustChangePassword: false,
      },
    });
    facility = await prisma.staffAccount.create({
      data: {
        email: "facility@peniel.example",
        passwordHash,
        role: "DEPARTMENT",
        departmentKey: "FACILITY",
        displayName: "Facility Team",
        isActive: true,
        mustChangePassword: false,
      },
    });
    housekeeping = await prisma.staffAccount.create({
      data: {
        email: "housekeeping@peniel.example",
        passwordHash,
        role: "DEPARTMENT",
        departmentKey: "HOUSEKEEPING",
        displayName: "Housekeeping Team",
        isActive: true,
        mustChangePassword: false,
      },
    });

    mgmtToken = await loginAs("mgmt@peniel.example");
    frontDeskToken = await loginAs("frontdesk@peniel.example");
    facilityToken = await loginAs("facility@peniel.example");
    housekeepingToken = await loginAs("housekeeping@peniel.example");
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  async function submitComplaint(subject = "Shared chat test complaint") {
    const res = await request(app).post("/api/v1/complaints").send({
      guestName: "Ada Guest",
      roomNumber: "E-105",
      block: "ELIM",
      phone: "+2348011122233",
      email: "ada.guest@example.com",
      category: "MAINTENANCE_FACILITIES",
      subject,
      description: "Testing shared complaint internal conversation workflow.",
    });
    expect(res.status).toBe(201);
    return prisma.complaint.findUnique({ where: { reference: res.body.data.reference } });
  }

  async function assignComplaint(complaintId, departmentKey) {
    const res = await request(app)
      .post(`/api/v1/staff/complaints/${complaintId}/assign`)
      .set("Authorization", `Bearer ${mgmtToken}`)
      .send({ departmentKey });
    expect(res.status).toBe(200);
    return res.body.data;
  }

  describe("1. Authorization, assignment-period isolation & reassignment", () => {
    it("enforces full-history access for Management/Front Desk, strict period isolation for Departments, and immediate cutoff on reassignment", async () => {
      const c = await submitComplaint();

      // Period 0 (unassigned SUBMITTED): Management posts null-period message
      const m0 = await request(app)
        .post(`/api/v1/staff/complaints/${c.id}/messages`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .send({ body: "Pre-assignment internal note for FD.", clientRequestId: "msg-key-p0" });
      expect(m0.status).toBe(201);
      expect(m0.body.data.assignmentId).toBeNull();
      expect(m0.body.data.isOwnAccount).toBe(true);
      expect(m0.body.data.authorAccountId).toBeUndefined();

      // Unassigned complaint: Department gets 404 on GET and POST
      expect(
        (
          await request(app)
            .get(`/api/v1/staff/complaints/${c.id}/messages`)
            .set("Authorization", `Bearer ${facilityToken}`)
        ).status
      ).toBe(404);
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/complaints/${c.id}/messages`)
            .set("Authorization", `Bearer ${facilityToken}`)
            .send({ body: "Should fail", clientRequestId: "msg-key-unassigned-dept" })
        ).status
      ).toBe(404);

      // Period 1: Assign to FACILITY
      await assignComplaint(c.id, "FACILITY");
      const assignment1 = await prisma.complaintAssignment.findFirst({
        where: { complaintId: c.id, endedAt: null },
      });

      const m1Mgmt = await request(app)
        .post(`/api/v1/staff/complaints/${c.id}/messages`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .send({ body: "Facility please inspect today.", clientRequestId: "msg-key-p1-mgmt" });
      expect(m1Mgmt.status).toBe(201);
      expect(m1Mgmt.body.data.assignmentId).toBe(assignment1.id);

      const m1Fd = await request(app)
        .post(`/api/v1/staff/complaints/${c.id}/messages`)
        .set("Authorization", `Bearer ${frontDeskToken}`)
        .send({ body: "Guest is in the room until 5pm.", clientRequestId: "msg-key-p1-fd" });
      expect(m1Fd.status).toBe(201);
      expect(m1Fd.body.data.assignmentId).toBe(assignment1.id);

      const m1Fac = await request(app)
        .post(`/api/v1/staff/complaints/${c.id}/messages`)
        .set("Authorization", `Bearer ${facilityToken}`)
        .send({ body: "On our way.", clientRequestId: "msg-key-p1-fac" });
      expect(m1Fac.status).toBe(201);
      expect(m1Fac.body.data.assignmentId).toBe(assignment1.id);
      expect(m1Fac.body.data.authorDepartmentKey).toBe("FACILITY");

      // FACILITY sees ONLY Period 1 messages (NOT Period 0 null-period message)
      const facRead = await request(app)
        .get(`/api/v1/staff/complaints/${c.id}/messages`)
        .set("Authorization", `Bearer ${facilityToken}`);
      expect(facRead.status).toBe(200);
      expect(facRead.headers["cache-control"]).toBe("no-store");
      expect(facRead.body.permissions).toEqual({ canPost: true, readOnlyReason: null });
      expect(facRead.body.data.map((m) => m.id)).toEqual([
        m1Mgmt.body.data.id,
        m1Fd.body.data.id,
        m1Fac.body.data.id,
      ]);
      expect(facRead.body.data.map((m) => m.isOwnAccount)).toEqual([false, false, true]);
      expect(JSON.stringify(facRead.body)).not.toContain("authorAccountId");
      expect(JSON.stringify(facRead.body)).not.toContain("ada.guest@example.com");

      // Reassign Period 1 (FACILITY) -> Period 2 (HOUSEKEEPING)
      const reassignRes = await request(app)
        .post(`/api/v1/staff/complaints/${c.id}/reassign`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .send({ departmentKey: "HOUSEKEEPING", reason: "Issue belongs to Housekeeping." });
      expect(reassignRes.status).toBe(200);

      const assignment2 = await prisma.complaintAssignment.findFirst({
        where: { complaintId: c.id, endedAt: null },
      });
      expect(assignment2.toDepartmentKey).toBe("HOUSEKEEPING");

      // Previous Department (FACILITY) immediately loses GET, POST, and even idempotent replay access (404)
      expect(
        (
          await request(app)
            .get(`/api/v1/staff/complaints/${c.id}/messages`)
            .set("Authorization", `Bearer ${facilityToken}`)
        ).status
      ).toBe(404);
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/complaints/${c.id}/messages`)
            .set("Authorization", `Bearer ${facilityToken}`)
            .send({ body: "Post-reassign message", clientRequestId: "msg-key-after-reassign" })
        ).status
      ).toBe(404);
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/complaints/${c.id}/messages`)
            .set("Authorization", `Bearer ${facilityToken}`)
            .send({ body: "On our way.", clientRequestId: "msg-key-p1-fac" })
        ).status
      ).toBe(404);

      // Newly assigned Department (HOUSEKEEPING) cannot see Period 0 or Period 1 messages
      const hkEmpty = await request(app)
        .get(`/api/v1/staff/complaints/${c.id}/messages`)
        .set("Authorization", `Bearer ${housekeepingToken}`);
      expect(hkEmpty.status).toBe(200);
      expect(hkEmpty.body.data).toEqual([]);

      const m2Hk = await request(app)
        .post(`/api/v1/staff/complaints/${c.id}/messages`)
        .set("Authorization", `Bearer ${housekeepingToken}`)
        .send({ body: "Taking over now.", clientRequestId: "msg-key-p2-hk" });
      expect(m2Hk.status).toBe(201);
      expect(m2Hk.body.data.assignmentId).toBe(assignment2.id);

      // MANAGEMENT & FRONT_DESK see ALL 5 messages across Period 0, Period 1, and Period 2
      for (const token of [mgmtToken, frontDeskToken]) {
        const fullRead = await request(app)
          .get(`/api/v1/staff/complaints/${c.id}/messages`)
          .set("Authorization", `Bearer ${token}`);
        expect(fullRead.status).toBe(200);
        expect(fullRead.body.data.map((m) => m.id)).toEqual([
          m0.body.data.id,
          m1Mgmt.body.data.id,
          m1Fd.body.data.id,
          m1Fac.body.data.id,
          m2Hk.body.data.id,
        ]);
      }
    });

    it("applies Option A on CLOSED complaints (final dept read-only, no posting, others 404) and denies REJECTED for departments", async () => {
      const c = await submitComplaint("Closing conversation");
      await assignComplaint(c.id, "FACILITY");
      await request(app)
        .post(`/api/v1/staff/complaints/${c.id}/reassign`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .send({ departmentKey: "HOUSEKEEPING", reason: "Move to HK for completion." });

      const mHk = await request(app)
        .post(`/api/v1/staff/complaints/${c.id}/messages`)
        .set("Authorization", `Bearer ${housekeepingToken}`)
        .send({ body: "Deep clean completed.", clientRequestId: "msg-close-hk" });
      expect(mHk.status).toBe(201);

      // Start work -> submit resolution -> approve & close
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/complaints/${c.id}/start-work`)
            .set("Authorization", `Bearer ${housekeepingToken}`)
        ).status
      ).toBe(200);
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/complaints/${c.id}/resolutions`)
            .set("Authorization", `Bearer ${housekeepingToken}`)
            .send({ summary: "Deep cleaned the entire room." })
        ).status
      ).toBe(201);
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/complaints/${c.id}/resolutions/approve`)
            .set("Authorization", `Bearer ${mgmtToken}`)
            .send({ reviewNote: "Approved." })
        ).status
      ).toBe(200);

      // Management posts post-closure message (assignmentId: null)
      const postCloseMgmt = await request(app)
        .post(`/api/v1/staff/complaints/${c.id}/messages`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .send({ body: "Post-closure follow-up note.", clientRequestId: "msg-post-close-mgmt" });
      expect(postCloseMgmt.status).toBe(201);
      expect(postCloseMgmt.body.data.assignmentId).toBeNull();

      // Final closed Department (HOUSEKEEPING) retains read-only access to ITS OWN final period only
      const hkClosedRead = await request(app)
        .get(`/api/v1/staff/complaints/${c.id}/messages`)
        .set("Authorization", `Bearer ${housekeepingToken}`);
      expect(hkClosedRead.status).toBe(200);
      expect(hkClosedRead.body.permissions).toEqual({
        canPost: false,
        readOnlyReason: "COMPLAINT_CLOSED",
      });
      expect(hkClosedRead.body.data.map((m) => m.id)).toEqual([mHk.body.data.id]);

      // Final closed Department CANNOT post
      const hkClosedPost = await request(app)
        .post(`/api/v1/staff/complaints/${c.id}/messages`)
        .set("Authorization", `Bearer ${housekeepingToken}`)
        .send({ body: "After close attempt", clientRequestId: "msg-hk-after-close" });
      expect(hkClosedPost.status).toBe(400);

      // Other Department (FACILITY) cannot access closed complaint messages
      expect(
        (
          await request(app)
            .get(`/api/v1/staff/complaints/${c.id}/messages`)
            .set("Authorization", `Bearer ${facilityToken}`)
        ).status
      ).toBe(404);

      // REJECTED complaint: Management/FD can read & post; Departments get 404
      const r = await submitComplaint("To be rejected");
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/complaints/${r.id}/reject`)
            .set("Authorization", `Bearer ${mgmtToken}`)
            .send({ reason: "Duplicate submission." })
        ).status
      ).toBe(200);
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/complaints/${r.id}/messages`)
            .set("Authorization", `Bearer ${frontDeskToken}`)
            .send({ body: "Acknowledged rejection.", clientRequestId: "msg-rej-fd" })
        ).status
      ).toBe(201);
      expect(
        (
          await request(app)
            .get(`/api/v1/staff/complaints/${r.id}/messages`)
            .set("Authorization", `Bearer ${facilityToken}`)
        ).status
      ).toBe(404);
    });

    it("fails closed for legacy complaints with zero ComplaintAssignment rows", async () => {
      const legacy = await prisma.complaint.create({
        data: {
          reference: "PEN-LEGACY-MSG-1",
          trackingTokenHash: "legacy-hash-msg-1",
          trackingTokenExpiresAt: new Date(Date.now() + 86_400_000),
          guestName: "Legacy Guest",
          roomNumber: "101",
          phone: "+2348000000099",
          email: "legacy@example.com",
          category: "MAINTENANCE",
          departmentKey: "FACILITY",
          subject: "Legacy open complaint",
          description: "Historical complaint with zero assignment records.",
          status: "IN_PROGRESS",
        },
      });

      // Management posts null-period message on legacy complaint
      const mLegacy = await request(app)
        .post(`/api/v1/staff/complaints/${legacy.id}/messages`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .send({ body: "Legacy management chat.", clientRequestId: "msg-legacy-mgmt" });
      expect(mLegacy.status).toBe(201);
      expect(mLegacy.body.data.assignmentId).toBeNull();

      // Department fails closed: sees empty array & cannot post (409)
      const deptRead = await request(app)
        .get(`/api/v1/staff/complaints/${legacy.id}/messages`)
        .set("Authorization", `Bearer ${facilityToken}`);
      expect(deptRead.status).toBe(200);
      expect(deptRead.body.data).toEqual([]);
      expect(deptRead.body.permissions).toEqual({
        canPost: false,
        readOnlyReason: "LEGACY_NO_ASSIGNMENT_PERIOD",
      });

      const deptPost = await request(app)
        .post(`/api/v1/staff/complaints/${legacy.id}/messages`)
        .set("Authorization", `Bearer ${facilityToken}`)
        .send({ body: "Should fail closed", clientRequestId: "msg-legacy-dept" });
      expect(deptPost.status).toBe(409);
    });
  });

  describe("2. Validation, idempotency, concurrency & side-effect isolation", () => {
    it("validates short/max body length, rejects unknown/spoofed fields, enforces idempotency and conflicts, and causes zero side effects", async () => {
      const c1 = await submitComplaint("Complaint 1");
      const c2 = await submitComplaint("Complaint 2");
      await assignComplaint(c1.id, "FACILITY");
      await assignComplaint(c2.id, "FACILITY");

      const beforeComplaint = await prisma.complaint.findUnique({ where: { id: c1.id } });
      const beforeNotifCount = await prisma.notification.count({ where: { complaintId: c1.id } });
      const beforeUpdateCount = await prisma.complaintUpdate.count({ where: { complaintId: c1.id } });
      const beforeGuestCommCount = await prisma.guestCommunication.count({ where: { complaintId: c1.id } });

      // Empty body & >2000 rejected; spoofed author/assignment fields rejected (.strict())
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/complaints/${c1.id}/messages`)
            .set("Authorization", `Bearer ${facilityToken}`)
            .send({ body: "   ", clientRequestId: "msg-empty-1" })
        ).status
      ).toBe(400);
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/complaints/${c1.id}/messages`)
            .set("Authorization", `Bearer ${facilityToken}`)
            .send({ body: "x".repeat(2001), clientRequestId: "msg-long-1" })
        ).status
      ).toBe(400);
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/complaints/${c1.id}/messages`)
            .set("Authorization", `Bearer ${facilityToken}`)
            .send({
              body: "Spoof attempt",
              clientRequestId: "msg-spoof-1",
              authorRole: "MANAGEMENT",
              assignmentId: "fake",
            })
        ).status
      ).toBe(400);

      // Min (1 char) & max (2000 chars) accepted
      const minRes = await request(app)
        .post(`/api/v1/staff/complaints/${c1.id}/messages`)
        .set("Authorization", `Bearer ${facilityToken}`)
        .send({ body: "K", clientRequestId: "msg-min-1" });
      expect(minRes.status).toBe(201);
      expect(minRes.body.data.body).toBe("K");

      const maxRes = await request(app)
        .post(`/api/v1/staff/complaints/${c1.id}/messages`)
        .set("Authorization", `Bearer ${facilityToken}`)
        .send({ body: "a".repeat(2000), clientRequestId: "msg-max-1" });
      expect(maxRes.status).toBe(201);

      // Exact replay -> 200 duplicate: true, zero extra rows/audits
      const replay = await request(app)
        .post(`/api/v1/staff/complaints/${c1.id}/messages`)
        .set("Authorization", `Bearer ${facilityToken}`)
        .send({ body: "  K  ", clientRequestId: "msg-min-1" });
      expect(replay.status).toBe(200);
      expect(replay.body.duplicate).toBe(true);
      expect(replay.body.data.id).toBe(minRes.body.data.id);

      // Same key, different body -> 409
      const diffBody = await request(app)
        .post(`/api/v1/staff/complaints/${c1.id}/messages`)
        .set("Authorization", `Bearer ${facilityToken}`)
        .send({ body: "Different message", clientRequestId: "msg-min-1" });
      expect(diffBody.status).toBe(409);

      // Same key, different complaint -> 409
      const crossComp = await request(app)
        .post(`/api/v1/staff/complaints/${c2.id}/messages`)
        .set("Authorization", `Bearer ${facilityToken}`)
        .send({ body: "K", clientRequestId: "msg-min-1" });
      expect(crossComp.status).toBe(409);

      // Concurrent duplicate submissions yield 1 DB row
      const [dupA, dupB] = await Promise.all([
        request(app)
          .post(`/api/v1/staff/complaints/${c1.id}/messages`)
          .set("Authorization", `Bearer ${mgmtToken}`)
          .send({ body: "Concurrent test", clientRequestId: "msg-concurrent-1" }),
        request(app)
          .post(`/api/v1/staff/complaints/${c1.id}/messages`)
          .set("Authorization", `Bearer ${mgmtToken}`)
          .send({ body: "Concurrent test", clientRequestId: "msg-concurrent-1" }),
      ]);
      expect([dupA.status, dupB.status].sort()).toEqual([200, 201]);
      expect(dupA.body.data.id).toBe(dupB.body.data.id);

      // Zero side effects on Complaint, Notification, ComplaintUpdate, GuestCommunication
      const afterComplaint = await prisma.complaint.findUnique({ where: { id: c1.id } });
      expect(afterComplaint.awaitingGuestCommunication).toBe(beforeComplaint.awaitingGuestCommunication);
      expect(afterComplaint.lastGuestCommunicationAt).toEqual(beforeComplaint.lastGuestCommunicationAt);
      expect(afterComplaint.status).toBe(beforeComplaint.status);
      expect(afterComplaint.version).toBe(beforeComplaint.version);
      expect(await prisma.notification.count({ where: { complaintId: c1.id } })).toBe(beforeNotifCount);
      expect(await prisma.complaintUpdate.count({ where: { complaintId: c1.id } })).toBe(beforeUpdateCount);
      expect(await prisma.guestCommunication.count({ where: { complaintId: c1.id } })).toBe(beforeGuestCommCount);

      // Audit events recorded (3 unique messages, zero duplicates) without message body
      const audits = await prisma.auditEvent.findMany({
        where: { entityType: "COMPLAINT", entityId: c1.id, action: "COMPLAINT_MESSAGE_ADDED" },
      });
      expect(audits).toHaveLength(3);
      const serialized = JSON.stringify(audits);
      expect(serialized).not.toContain("Concurrent test");
      expect(serialized).not.toContain("ada.guest@example.com");
      expect(audits[0].metadata).toHaveProperty("bodyLength");
    });

    it("serializes concurrent reassignment and message creation without binding wrong assignment period", async () => {
      const c = await submitComplaint("Race test");
      await assignComplaint(c.id, "FACILITY");
      const oldAssignment = await prisma.complaintAssignment.findFirst({
        where: { complaintId: c.id, endedAt: null },
      });

      const outcomes = await Promise.allSettled([
        reassignComplaintToDepartment(mgmt, c.id, {
          departmentKey: "HOUSEKEEPING",
          reason: "Concurrent transfer",
        }),
        createComplaintMessage(facility, c.id, {
          body: "Racing facility message",
          clientRequestId: "msg-race-1",
        }),
      ]);

      expect(outcomes[0].status).toBe("fulfilled");
      const msgOutcome = outcomes[1];
      if (msgOutcome.status === "fulfilled") {
        expect(msgOutcome.value.message.assignmentId).toBe(oldAssignment.id);
      } else {
        expect(msgOutcome.reason.statusCode).toBe(404);
      }
    });
  });

  describe("3. Database integrity (composite FK & immutability trigger)", () => {
    it("enforces composite assignment FK, check constraints, and append-only immutability trigger", async () => {
      const c1 = await submitComplaint("DB integrity 1");
      const c2 = await submitComplaint("DB integrity 2");
      await assignComplaint(c1.id, "FACILITY");
      await assignComplaint(c2.id, "HOUSEKEEPING");

      const a1 = await prisma.complaintAssignment.findFirst({
        where: { complaintId: c1.id, endedAt: null },
      });
      const a2 = await prisma.complaintAssignment.findFirst({
        where: { complaintId: c2.id, endedAt: null },
      });

      // Cross-complaint assignmentId rejected by composite FK
      await expect(
        prisma.complaintMessage.create({
          data: {
            complaintId: c1.id,
            assignmentId: a2.id,
            authorAccountId: facility.id,
            authorRole: "DEPARTMENT",
            authorDepartmentKey: "FACILITY",
            authorLabel: "Facility Team",
            body: "Cross-complaint FK test",
            clientRequestId: "fk-fail-1",
          },
        })
      ).rejects.toThrow();

      // Valid message created
      const saved = await prisma.complaintMessage.create({
        data: {
          complaintId: c1.id,
          assignmentId: a1.id,
          authorAccountId: facility.id,
          authorRole: "DEPARTMENT",
          authorDepartmentKey: "FACILITY",
          authorLabel: "Facility Team",
          body: "Immutable message",
          clientRequestId: "imm-ok-1",
        },
      });

      // Trigger blocks UPDATE, DELETE, and TRUNCATE
      await expect(
        prisma.complaintMessage.update({ where: { id: saved.id }, data: { body: "Edited" } })
      ).rejects.toThrow(/append-only/i);
      await expect(
        prisma.complaintMessage.delete({ where: { id: saved.id } })
      ).rejects.toThrow(/append-only/i);
      await expect(
        prisma.$executeRawUnsafe(`TRUNCATE TABLE "ComplaintMessage"`)
      ).rejects.toThrow(/append-only/i);

      // Historical ComplaintUpdate and GuestCommunication remain untouched
      expect(await prisma.complaintUpdate.count()).toBe(0);
      expect(await prisma.guestCommunication.count()).toBe(0);
    });
  });

  describe("4. Cursor pagination, identical timestamps & rate limiting", () => {
    it("paginates stably across identical timestamps with after/before cursors and rejects invalid queries", async () => {
      const c = await submitComplaint("Pagination test");
      await assignComplaint(c.id, "FACILITY");
      const active = await prisma.complaintAssignment.findFirst({
        where: { complaintId: c.id, endedAt: null },
      });

      const sharedTime = new Date("2026-12-21T12:00:00.000Z");
      for (const id of ["0001", "0002", "0003", "0004", "0005"]) {
        await prisma.complaintMessage.create({
          data: {
            id: `msg-tie-${id}`,
            complaintId: c.id,
            assignmentId: active.id,
            authorAccountId: mgmt.id,
            authorRole: "MANAGEMENT",
            authorDepartmentKey: null,
            authorLabel: "Management Team",
            body: `Message ${id}`,
            clientRequestId: `tie-req-${id}`,
            createdAt: sharedTime,
          },
        });
      }

      // Initial load: limit=2 returns latest 2 (0004, 0005) ascending with hasMore=true
      const p1 = await request(app)
        .get(`/api/v1/staff/complaints/${c.id}/messages?limit=2`)
        .set("Authorization", `Bearer ${mgmtToken}`);
      expect(p1.status).toBe(200);
      expect(p1.headers["cache-control"]).toBe("no-store");
      expect(p1.body.data.map((m) => m.id)).toEqual(["msg-tie-0004", "msg-tie-0005"]);
      expect(p1.body.pageInfo.hasMore).toBe(true);
      expect(p1.body.pageInfo.prevCursor).toBeTruthy();

      // Load older via before cursor -> 0002, 0003
      const p2 = await request(app)
        .get(`/api/v1/staff/complaints/${c.id}/messages?limit=2&before=${encodeURIComponent(p1.body.pageInfo.prevCursor)}`)
        .set("Authorization", `Bearer ${mgmtToken}`);
      expect(p2.status).toBe(200);
      expect(p2.body.data.map((m) => m.id)).toEqual(["msg-tie-0002", "msg-tie-0003"]);
      expect(p2.body.pageInfo.hasMore).toBe(true);

      // Load oldest -> 0001 with hasMore=false
      const p3 = await request(app)
        .get(`/api/v1/staff/complaints/${c.id}/messages?limit=2&before=${encodeURIComponent(p2.body.pageInfo.prevCursor)}`)
        .set("Authorization", `Bearer ${mgmtToken}`);
      expect(p3.status).toBe(200);
      expect(p3.body.data.map((m) => m.id)).toEqual(["msg-tie-0001"]);
      expect(p3.body.pageInfo.hasMore).toBe(false);
      expect(p3.body.pageInfo.prevCursor).toBeNull();

      // Forward poll via after cursor from p3 -> 0002, 0003
      const f1 = await request(app)
        .get(`/api/v1/staff/complaints/${c.id}/messages?limit=2&after=${encodeURIComponent(p3.body.pageInfo.nextCursor)}`)
        .set("Authorization", `Bearer ${mgmtToken}`);
      expect(f1.status).toBe(200);
      expect(f1.body.data.map((m) => m.id)).toEqual(["msg-tie-0002", "msg-tie-0003"]);
      expect(f1.body.pageInfo.hasMore).toBe(true);

      // Invalid cursor & both cursors rejected (400)
      expect(
        (
          await request(app)
            .get(`/api/v1/staff/complaints/${c.id}/messages?after=not-a-valid-cursor`)
            .set("Authorization", `Bearer ${mgmtToken}`)
        ).status
      ).toBe(400);
      expect(
        (
          await request(app)
            .get(
              `/api/v1/staff/complaints/${c.id}/messages?after=${encodeURIComponent(p3.body.pageInfo.nextCursor)}&before=${encodeURIComponent(p1.body.pageInfo.prevCursor)}`
            )
            .set("Authorization", `Bearer ${mgmtToken}`)
        ).status
      ).toBe(400);
    });

    it("enforces separate POST and GET polling rate limits per authenticated staff account", async () => {
      const c = await submitComplaint("Rate limit test");
      await assignComplaint(c.id, "FACILITY");

      const limitedApp = express();
      limitedApp.use(express.json({ limit: "16kb" }));
      limitedApp.use(requestIdMiddleware);
      limitedApp.use(
        "/api/v1/staff",
        createStaffRouter({
          messageCreateLimiter: createComplaintMessageRateLimiter({
            limit: 1,
            windowMs: 60_000,
            skip: () => false,
          }),
          messagePollLimiter: createComplaintMessagePollRateLimiter({
            limit: 2,
            windowMs: 60_000,
            skip: () => false,
          }),
        })
      );
      limitedApp.use(notFoundHandler);
      limitedApp.use(errorHandler);

      // Unauthenticated request hits 401 before limiter
      expect(
        (await request(limitedApp).get(`/api/v1/staff/complaints/${c.id}/messages`)).status
      ).toBe(401);

      // GET poll limiter allows 2, blocks 3rd with 429
      expect(
        (
          await request(limitedApp)
            .get(`/api/v1/staff/complaints/${c.id}/messages`)
            .set("Authorization", `Bearer ${mgmtToken}`)
        ).status
      ).toBe(200);
      expect(
        (
          await request(limitedApp)
            .get(`/api/v1/staff/complaints/${c.id}/messages`)
            .set("Authorization", `Bearer ${mgmtToken}`)
        ).status
      ).toBe(200);
      const thirdPoll = await request(limitedApp)
        .get(`/api/v1/staff/complaints/${c.id}/messages`)
        .set("Authorization", `Bearer ${mgmtToken}`);
      expect(thirdPoll.status).toBe(429);

      // POST limiter independent per account (MGMT blocked on 2nd, FD still allowed)
      expect(
        (
          await request(limitedApp)
            .post(`/api/v1/staff/complaints/${c.id}/messages`)
            .set("Authorization", `Bearer ${mgmtToken}`)
            .send({ body: "First mgmt msg", clientRequestId: "rl-post-1" })
        ).status
      ).toBe(201);
      const secondMgmt = await request(limitedApp)
        .post(`/api/v1/staff/complaints/${c.id}/messages`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .send({ body: "Blocked mgmt msg", clientRequestId: "rl-post-2" });
      expect(secondMgmt.status).toBe(429);
      expect(
        (
          await request(limitedApp)
            .post(`/api/v1/staff/complaints/${c.id}/messages`)
            .set("Authorization", `Bearer ${frontDeskToken}`)
            .send({ body: "FD quota unaffected", clientRequestId: "rl-post-fd-1" })
        ).status
      ).toBe(201);
    });
  });
});
