import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import request from "supertest";
import { describe, it, expect, beforeEach, afterAll } from "vitest";
import app from "../src/app.js";
import prisma from "../src/db/prisma.js";
import { seedDepartments } from "../prisma/seed-departments.js";
import { seedStaffAccounts } from "../prisma/seed-staff.js";
import {
  getStaffNotificationById,
  getStaffNotificationStats,
  listStaffNotifications,
} from "../src/services/staff-notification.service.js";
import { cleanTestDatabase } from "./helpers/test-db-cleanup.js";

async function loginAs(email, password = "TestPassword123!") {
  const res = await request(app).post("/api/v1/auth/login").send({ email, password });
  expect(res.status).toBe(200);
  return res.body.data.token;
}

describe("Task 6D-1 — Management Notification Read APIs", () => {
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

  async function createComplaintAndFeedbackFixtures() {
    const compRes = await request(app).post("/api/v1/complaints").send({
      guestName: "Tunde Bakare",
      roomNumber: "E-105",
      block: "EBENEZER",
      phone: "+2348011122233",
      email: "tunde.guest@example.com",
      category: "MAINTENANCE_FACILITIES",
      subject: "Air conditioner leaking",
      description: "Water is dripping from the living room AC unit onto the floor.",
    });
    expect(compRes.status).toBe(201);
    const complaint = await prisma.complaint.findUnique({
      where: { reference: compRes.body.data.reference },
    });

    const fbRes = await request(app).post("/api/v1/feedback").send({
      kind: "COMPLIMENT",
      topic: "Staff",
      message: "The reception staff were warm and welcoming during check-in.",
      rating: 5,
    });
    expect(fbRes.status).toBe(201);
    const feedback = await prisma.feedback.findUnique({
      where: { reference: fbRes.body.data.reference },
    });

    return { complaint, feedback };
  }

  describe("1. Authorization (HTTP & Service-Level)", () => {
    it("denies unauthenticated (401), FRONT_DESK (403), DEPARTMENT (403), and unauthorized service calls", async () => {
      const dummyId = crypto.randomUUID();
      const endpoints = [
        "/api/v1/staff/notifications/stats",
        "/api/v1/staff/notifications",
        `/api/v1/staff/notifications/${dummyId}`,
      ];

      for (const ep of endpoints) {
        expect((await request(app).get(ep)).status).toBe(401);
        expect(
          (await request(app).get(ep).set("Authorization", `Bearer ${frontDeskToken}`)).status
        ).toBe(403);
        expect(
          (await request(app).get(ep).set("Authorization", `Bearer ${facilityToken}`)).status
        ).toBe(403);
      }

      // Direct service-level fail-closed checks
      await expect(getStaffNotificationStats(frontDesk)).rejects.toMatchObject({ statusCode: 403 });
      await expect(listStaffNotifications(facilityAcct, {})).rejects.toMatchObject({
        statusCode: 403,
      });
      await expect(
        getStaffNotificationById({ ...mgmt, isActive: false }, dummyId)
      ).rejects.toMatchObject({ statusCode: 403 });
    });
  });

  describe("2. Statistics, Filtering, Pagination & Safe Detail Projection", () => {
    it("returns accurate aggregated stats across all NotificationStatus values and retry/failure categories", async () => {
      const { complaint, feedback } = await createComplaintAndFeedbackFixtures();
      // Remove auto-created submission notifications so we control exact counts
      await prisma.notification.deleteMany({});

      const now = new Date();
      await prisma.notification.createMany({
        data: [
          {
            complaintId: complaint.id,
            type: "INTERNAL_COMPLAINT_SUBMITTED_MGMT",
            toEmail: "gm@peniel.example",
            ccEmails: ["ops@peniel.example"],
            status: "PENDING",
            attempts: 0,
            nextAttemptAt: null,
          },
          {
            complaintId: complaint.id,
            type: "GUEST_CONFIRMATION",
            toEmail: "tunde.guest@example.com",
            ccEmails: [],
            status: "PENDING",
            attempts: 2,
            nextAttemptAt: new Date(now.getTime() + 60_000),
            lastErrorCode: "RESEND_503",
            lastErrorMessage: "Temporary outage",
          },
          {
            complaintId: complaint.id,
            type: "INTERNAL_COMPLAINT_ASSIGNED",
            toEmail: "facility@peniel.example",
            ccEmails: [],
            status: "PROCESSING",
            attempts: 1,
          },
          {
            feedbackId: feedback.id,
            type: "INTERNAL_FEEDBACK_RECEIVED",
            toEmail: "gm@peniel.example",
            ccEmails: [],
            status: "SENT",
            attempts: 1,
            sentAt: now,
            providerMessageId: "re_ok_1",
          },
          {
            complaintId: complaint.id,
            type: "GUEST_CUSTOM_MESSAGE",
            toEmail: "tunde.guest@example.com",
            ccEmails: [],
            status: "FAILED",
            attempts: 5,
            lastErrorCode: "RESEND_503",
            lastErrorMessage: "Exhausted retries",
          },
          {
            complaintId: complaint.id,
            type: "INTERNAL_COMPLAINT_ESCALATED",
            toEmail: "gm@peniel.example",
            ccEmails: [],
            status: "FAILED",
            attempts: 1,
            lastErrorCode: "INVALID_NOTIFICATION_CONTEXT",
            lastErrorMessage: "Missing eventKind",
          },
        ],
      });

      const statsRes = await request(app)
        .get("/api/v1/staff/notifications/stats")
        .set("Authorization", `Bearer ${mgmtToken}`);

      expect(statsRes.status).toBe(200);
      expect(statsRes.body.data).toEqual({
        total: 6,
        pending: 2,
        pendingImmediate: 1,
        pendingScheduledRetry: 1,
        processing: 1,
        sent: 1,
        failed: 2,
        failedRetryable: 1,
        failedInvalidContext: 1,
        byStatus: {
          PENDING: 2,
          PROCESSING: 1,
          SENT: 1,
          FAILED: 2,
        },
      });
    });

    it("lists with filters and deterministic pagination, returns safe detail, and never exposes raw payload or secrets", async () => {
      const { complaint, feedback } = await createComplaintAndFeedbackFixtures();
      await prisma.notification.deleteMany({});

      const t1 = new Date("2026-12-15T10:00:00.000Z");
      const t2 = new Date("2026-12-15T12:00:00.000Z");

      const n1 = await prisma.notification.create({
        data: {
          complaintId: complaint.id,
          type: "GUEST_CONFIRMATION",
          toEmail: "tunde.guest@example.com",
          ccEmails: [],
          payload: {
            trackingUrl: "https://peniel.example/track/SUPER_SECRET_RAW_TRACKING_TOKEN",
          },
          status: "FAILED",
          attempts: 5,
          lastErrorCode: "RESEND_503",
          lastErrorMessage: "Provider 503\n\tservice unavailable",
          createdAt: t1,
        },
      });

      const n2 = await prisma.notification.create({
        data: {
          complaintId: complaint.id,
          type: "GUEST_CUSTOM_MESSAGE",
          toEmail: "tunde.guest@example.com",
          ccEmails: [],
          payload: {
            subject: "Private guest subject",
            bodyText: "SUPER_SECRET_GUEST_COMMUNICATION_BODY",
          },
          status: "SENT",
          attempts: 1,
          sentAt: t2,
          providerMessageId: "re_msg_999",
          createdAt: t2,
        },
      });

      // Same createdAt timestamp as n2 to verify deterministic ID tie-breaker
      const n3 = await prisma.notification.create({
        data: {
          feedbackId: feedback.id,
          type: "INTERNAL_FEEDBACK_RECEIVED",
          toEmail: "gm@peniel.example",
          ccEmails: ["ops@peniel.example"],
          dedupeKey: "internal-secret-dedupe-key-123",
          payload: {
            secretField: "SUPER_SECRET_INTERNAL_PAYLOAD",
          },
          status: "FAILED",
          attempts: 1,
          lastErrorCode: "INVALID_NOTIFICATION_CONTEXT",
          lastErrorMessage: "Malformed payload context",
          createdAt: t2,
        },
      });

      // Paginated list (pageSize=2, page=1 and page=2) -> deterministic order without duplicates
      const page1 = await request(app)
        .get("/api/v1/staff/notifications?page=1&pageSize=2")
        .set("Authorization", `Bearer ${mgmtToken}`);
      expect(page1.status).toBe(200);
      expect(page1.body.data.pagination).toEqual({
        page: 1,
        pageSize: 2,
        total: 3,
        totalPages: 2,
      });
      expect(page1.body.data.items).toHaveLength(2);

      const page2 = await request(app)
        .get("/api/v1/staff/notifications?page=2&pageSize=2")
        .set("Authorization", `Bearer ${mgmtToken}`);
      expect(page2.status).toBe(200);
      expect(page2.body.data.items).toHaveLength(1);
      expect(page2.body.data.items[0].id).toBe(n1.id);

      // Verify tie-breaker on identical createdAt (t2): descending id order
      const expectedT2Order = [n2.id, n3.id].sort((a, b) => b.localeCompare(a));
      expect(page1.body.data.items.map((i) => i.id)).toEqual(expectedT2Order);

      // Filter by status=FAILED
      const failedOnly = await request(app)
        .get("/api/v1/staff/notifications?status=FAILED")
        .set("Authorization", `Bearer ${mgmtToken}`);
      expect(failedOnly.status).toBe(200);
      expect(failedOnly.body.data.items).toHaveLength(2);
      expect(failedOnly.body.data.items.every((i) => i.status === "FAILED")).toBe(true);

      // Filter by type & recipient & date range
      const filtered = await request(app)
        .get(
          "/api/v1/staff/notifications?status=FAILED&type=GUEST_CONFIRMATION&recipient=TUNDE.GUEST@EXAMPLE.COM&createdFrom=2026-12-15T09:00:00Z&createdTo=2026-12-15T11:00:00Z"
        )
        .set("Authorization", `Bearer ${mgmtToken}`);
      expect(filtered.status).toBe(200);
      expect(filtered.body.data.items).toHaveLength(1);
      expect(filtered.body.data.items[0]).toMatchObject({
        id: n1.id,
        type: "GUEST_CONFIRMATION",
        status: "FAILED",
        recipient: "tunde.guest@example.com",
        attempts: 5,
        errorCode: "RESEND_503",
        canManualRetry: true,
        complaintId: complaint.id,
        complaintReference: complaint.reference,
      });

      // Raw payload, trackingUrl, guest communication body, and dedupeKey NEVER appear in list or detail
      const listSerialized = JSON.stringify([page1.body, page2.body]);
      expect(listSerialized).not.toContain("SUPER_SECRET_RAW_TRACKING_TOKEN");
      expect(listSerialized).not.toContain("SUPER_SECRET_GUEST_COMMUNICATION_BODY");
      expect(listSerialized).not.toContain("SUPER_SECRET_INTERNAL_PAYLOAD");
      expect(listSerialized).not.toContain("internal-secret-dedupe-key-123");
      expect(page1.body.data.items[0].payload).toBeUndefined();

      // Detail endpoint for n1 (retryable FAILED)
      const detail1 = await request(app)
        .get(`/api/v1/staff/notifications/${n1.id}`)
        .set("Authorization", `Bearer ${mgmtToken}`);
      expect(detail1.status).toBe(200);
      expect(detail1.body.data).toMatchObject({
        id: n1.id,
        type: "GUEST_CONFIRMATION",
        status: "FAILED",
        recipient: "tunde.guest@example.com",
        attempts: 5,
        errorCode: "RESEND_503",
        errorSummary: "Email provider experienced a temporary server error.",
        canManualRetry: true,
        lastAttemptAt: null,
        complaintReference: complaint.reference,
      });
      expect(detail1.body.data.payload).toBeUndefined();
      expect(detail1.body.data.updatedAt).toBeTruthy();
      expect(JSON.stringify(detail1.body)).not.toContain("SUPER_SECRET_RAW_TRACKING_TOKEN");

      // Detail endpoint for n3 (INVALID_NOTIFICATION_CONTEXT -> canManualRetry: false)
      const detail3 = await request(app)
        .get(`/api/v1/staff/notifications/${n3.id}`)
        .set("Authorization", `Bearer ${mgmtToken}`);
      expect(detail3.status).toBe(200);
      expect(detail3.body.data).toMatchObject({
        id: n3.id,
        type: "INTERNAL_FEEDBACK_RECEIVED",
        status: "FAILED",
        canManualRetry: false,
        feedbackReference: feedback.reference,
        ccRecipients: ["ops@peniel.example"],
      });
      expect(JSON.stringify(detail3.body)).not.toContain("SUPER_SECRET_INTERNAL_PAYLOAD");
      expect(JSON.stringify(detail3.body)).not.toContain("internal-secret-dedupe-key-123");
    });
  });

  describe("3. Validation Errors & 404 Handling", () => {
    it("rejects invalid filters, invalid pagination, reversed date ranges, malformed IDs (400), and missing notifications (404)", async () => {
      const badQueries = [
        "/api/v1/staff/notifications?status=UNKNOWN",
        "/api/v1/staff/notifications?type=FAKE_TYPE",
        "/api/v1/staff/notifications?page=0",
        "/api/v1/staff/notifications?pageSize=500",
        "/api/v1/staff/notifications?page=abc",
        "/api/v1/staff/notifications?recipient=not-an-email",
        "/api/v1/staff/notifications?createdFrom=not-a-date",
        "/api/v1/staff/notifications?createdFrom=2026-12-16T00:00:00Z&createdTo=2026-12-15T00:00:00Z",
        "/api/v1/staff/notifications?unexpectedParam=1",
      ];

      for (const url of badQueries) {
        const res = await request(app).get(url).set("Authorization", `Bearer ${mgmtToken}`);
        expect(res.status).toBe(400);
      }

      // Malformed ID -> 400
      const badIdRes = await request(app)
        .get("/api/v1/staff/notifications/not-a-valid-uuid")
        .set("Authorization", `Bearer ${mgmtToken}`);
      expect(badIdRes.status).toBe(400);

      // Valid nonexistent UUID -> 404
      const missingRes = await request(app)
        .get(`/api/v1/staff/notifications/${crypto.randomUUID()}`)
        .set("Authorization", `Bearer ${mgmtToken}`);
      expect(missingRes.status).toBe(404);
    });
  });

  describe("4. Hardened Error Sanitisation, lastAttemptAt Accuracy & canManualRetry Eligibility", () => {
    it("redacts sensitive provider error strings, returns null for lastAttemptAt, and computes canManualRetry accurately across all statuses", async () => {
      const { complaint } = await createComplaintAndFeedbackFixtures();
      await prisma.notification.deleteMany({});

      const sensitiveCases = [
        {
          code: "RESEND_401",
          raw: "Invalid key re_live_1234567890abcdef in Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.payload.sig",
          forbidden: ["re_live_1234567890abcdef", "eyJhbGciOiJIUzI1NiJ9", "Authorization"],
        },
        {
          code: "UNKNOWN_PROVIDER_ERR",
          raw: "Failed for tunde.guest@example.com phone +2348011122233 at sendEmail (/app/src/email/resend.client.js:61:12)",
          forbidden: ["tunde.guest@example.com", "+2348011122233", "resend.client.js"],
        },
        {
          code: "UNKNOWN_TOKEN_ERR",
          raw: "Bad link https://peniel.example/track/SECRET_TRACK_TOK hash 0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
          forbidden: ["SECRET_TRACK_TOK", "0123456789abcdef0123456789abcdef"],
        },
        {
          code: "UNKNOWN_JSON_ERR",
          raw: '{"error":"bad_request","password":"SuperSecretPassword!","apiKey":"re_secret_99999999"}',
          forbidden: ["SuperSecretPassword!", "re_secret_99999999"],
        },
      ];

      for (const tc of sensitiveCases) {
        const notif = await prisma.notification.create({
          data: {
            complaintId: complaint.id,
            type: "INTERNAL_COMPLAINT_SUBMITTED_MGMT",
            toEmail: "gm@peniel.example",
            ccEmails: [],
            status: "FAILED",
            attempts: 2,
            lastErrorCode: tc.code,
            lastErrorMessage: tc.raw,
          },
        });

        const res = await request(app)
          .get(`/api/v1/staff/notifications/${notif.id}`)
          .set("Authorization", `Bearer ${mgmtToken}`);
        expect(res.status).toBe(200);
        expect(res.body.data.lastAttemptAt).toBeNull();
        expect(res.body.data.errorSummary).toBeTruthy();
        for (const secret of tc.forbidden) {
          expect(res.body.data.errorSummary).not.toContain(secret);
        }
      }

      // Eligibility matrix across PENDING, PROCESSING, SENT, FAILED(INVALID_NOTIFICATION_CONTEXT),
      // FAILED(INVALID_RECIPIENT_SNAPSHOT), and FAILED(RESEND_503)
      const matrix = [
        { status: "PENDING", errorCode: null, expectedRetryable: false },
        { status: "PROCESSING", errorCode: null, expectedRetryable: false },
        { status: "SENT", errorCode: null, expectedRetryable: false },
        { status: "FAILED", errorCode: "INVALID_NOTIFICATION_CONTEXT", expectedRetryable: false },
        { status: "FAILED", errorCode: "INVALID_RECIPIENT_SNAPSHOT", expectedRetryable: false },
        { status: "FAILED", errorCode: "RESEND_503", expectedRetryable: true },
      ];

      for (const row of matrix) {
        const created = await prisma.notification.create({
          data: {
            complaintId: complaint.id,
            type: "INTERNAL_COMPLAINT_SUBMITTED_MGMT",
            toEmail: "gm@peniel.example",
            ccEmails: [],
            status: row.status,
            attempts: row.status === "PENDING" ? 0 : 1,
            lastErrorCode: row.errorCode,
            sentAt: row.status === "SENT" ? new Date() : null,
          },
        });

        const detailRes = await request(app)
          .get(`/api/v1/staff/notifications/${created.id}`)
          .set("Authorization", `Bearer ${mgmtToken}`);
        expect(detailRes.status).toBe(200);
        expect(detailRes.body.data.canManualRetry).toBe(row.expectedRetryable);
        expect(detailRes.body.data.lastAttemptAt).toBeNull();
      }
    });
  });
});
