import bcrypt from "bcryptjs";
import request from "supertest";
import { describe, it, expect, vi, beforeEach, afterAll } from "vitest";
import app from "../src/app.js";
import prisma from "../src/db/prisma.js";
import { seedDepartments } from "../prisma/seed-departments.js";
import { seedStaffAccounts } from "../prisma/seed-staff.js";
import {
  ANONYMISED_EMAIL_PLACEHOLDER,
  deliverNotification,
} from "../src/services/notification.service.js";
import {
  processNextNotification,
  resetNotificationWorkerState,
  stopNotificationWorker,
} from "../src/workers/notification.worker.js";
import { anonymiseComplaintPii } from "../src/services/staff-complaint.service.js";
import { cleanTestDatabase } from "./helpers/test-db-cleanup.js";

async function loginAs(email, password = "TestPassword123!") {
  const res = await request(app).post("/api/v1/auth/login").send({ email, password });
  expect(res.status).toBe(200);
  return res.body.data.token;
}

describe("Phase 8B-5 — Controlled Guest PII Anonymisation (Q-13)", () => {
  let mgmt;
  let frontDesk;
  let facility;
  let mgmtToken;
  let frontDeskToken;
  let facilityToken;

  beforeEach(async () => {
    await stopNotificationWorker({ timeoutMs: 2000 });
    resetNotificationWorkerState();
    await cleanTestDatabase(prisma);
    await seedDepartments({
      extraLegacyKeys: ["MAINTENANCE", "RESERVATIONS", "FINANCE", "FACILITIES"],
    });
    await seedStaffAccounts({ password: "TestPassword123!" });

    const passwordHash = await bcrypt.hash("TestPassword123!", 10);
    facility = await prisma.staffAccount.create({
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
    frontDesk = await prisma.staffAccount.upsert({
      where: { email: "frontdesk@peniel.example" },
      update: { passwordHash, isActive: true, role: "FRONT_DESK", departmentKey: null },
      create: {
        email: "frontdesk@peniel.example",
        passwordHash,
        role: "FRONT_DESK",
        departmentKey: null,
        displayName: "Front Desk",
        isActive: true,
      },
    });

    mgmtToken = await loginAs("management@peniel.example");
    frontDeskToken = await loginAs("frontdesk@peniel.example");
    facilityToken = await loginAs("facility@peniel.example");
  });

  afterAll(async () => {
    await stopNotificationWorker({ timeoutMs: 2000 });
    resetNotificationWorkerState();
    await cleanTestDatabase(prisma);
    await prisma.$disconnect();
  });

  async function submitComplaint(suffix, overrides = {}) {
    const payload = {
      guestName: `Chinedu Okafor ${suffix}`,
      roomNumber: `E-50${suffix}`,
      block: "EBENEZER",
      phone: `+234809998880${suffix}`,
      email: `chinedu.${suffix}@example.com`,
      category: "MAINTENANCE_FACILITIES",
      subject: `Air conditioner leak ${suffix}`,
      description: `Water dripping from the living room AC unit ${suffix}.`,
      ...overrides,
    };
    const res = await request(app).post("/api/v1/complaints").send(payload);
    expect(res.status).toBe(201);

    const complaint = await prisma.complaint.findUnique({
      where: { reference: res.body.data.reference },
    });
    const guestNotif = await prisma.notification.findFirst({
      where: { complaintId: complaint.id, type: "GUEST_CONFIRMATION" },
    });
    const mgmtNotif = await prisma.notification.findFirst({
      where: { complaintId: complaint.id, type: "INTERNAL_COMPLAINT_SUBMITTED_MGMT" },
    });

    return {
      complaint,
      guestNotif,
      mgmtNotif,
      payload,
      trackingToken: res.body.data.trackingToken,
      trackingUrl: res.body.data.trackingUrl,
    };
  }

  async function closeComplaintWithFullHistory(complaintId) {
    // Assign -> Start Work -> Internal Note -> Resolution -> Approve (CLOSED) -> Guest Communication
    expect(
      (
        await request(app)
          .post(`/api/v1/staff/complaints/${complaintId}/assign`)
          .set("Authorization", `Bearer ${mgmtToken}`)
          .send({ departmentKey: "FACILITY", note: "Assigning to Facility team." })
      ).status
    ).toBe(200);

    expect(
      (
        await request(app)
          .post(`/api/v1/staff/complaints/${complaintId}/start-work`)
          .set("Authorization", `Bearer ${facilityToken}`)
      ).status
    ).toBe(200);

    expect(
      (
        await request(app)
          .post(`/api/v1/staff/complaints/${complaintId}/updates`)
          .set("Authorization", `Bearer ${mgmtToken}`)
          .send({
            message: "Our technician is inspecting the air conditioner drain line.",
            visibility: "GUEST_VISIBLE",
          })
      ).status
    ).toBe(201);

    await prisma.complaintUpdate.create({
      data: {
        complaintId,
        authorAccountId: facility.id,
        authorRole: "DEPARTMENT",
        authorLabel: facility.displayName,
        visibility: "INTERNAL",
        kind: "NOTE",
        message: "Historical technician note: inspected condensate drain line.",
      },
    });

    expect(
      (
        await request(app)
          .post(`/api/v1/staff/complaints/${complaintId}/resolutions`)
          .set("Authorization", `Bearer ${facilityToken}`)
          .send({ summary: "Cleared drain line and tested cooling for 30 minutes." })
      ).status
    ).toBe(201);

    expect(
      (
        await request(app)
          .post(`/api/v1/staff/complaints/${complaintId}/resolutions/approve`)
          .set("Authorization", `Bearer ${mgmtToken}`)
          .send({ reviewNote: "Verified resolved." })
      ).status
    ).toBe(200);

    const commRes = await request(app)
      .post(`/api/v1/staff/complaints/${complaintId}/guest-communications`)
      .set("Authorization", `Bearer ${frontDeskToken}`)
      .send({
        subject: "Your AC issue has been resolved",
        bodyText: "Our team has completed the repair. Please let us know if anything else is needed.",
        clientRequestId: `comm-${complaintId}`,
      });
    expect(commRes.status).toBe(201);
  }

  async function ageTerminalTimestamp(complaintId, status, monthsAgo) {
    const col = status === "CLOSED" ? "closedAt" : "rejectedAt";
    await prisma.$executeRawUnsafe(
      `UPDATE "Complaint" SET "${col}" = (NOW() AT TIME ZONE 'UTC') - ($1 * INTERVAL '1 month') - INTERVAL '1 day' WHERE "id" = $2`,
      monthsAgo,
      complaintId
    );
  }

  describe("1. Eligible CLOSED & REJECTED Anonymisation, Persistence, Operational History & Projections", () => {
    it("anonymises an eligible CLOSED complaint (>= 12 months), preserves narratives & history, revokes token, scrubs/cancels guest notifications, writes audit, and masks all projections", async () => {
      const target = await submitComplaint("1");
      const other = await submitComplaint("2");

      await closeComplaintWithFullHistory(target.complaint.id);
      await stopNotificationWorker({ timeoutMs: 2000 });
      await ageTerminalTimestamp(target.complaint.id, "CLOSED", 12);

      // Ensure target's guest notifications and internal notifications are deterministically PENDING
      // before anonymisation (background worker from setup calls is stopped above).
      await prisma.notification.update({
        where: { id: target.guestNotif.id },
        data: {
          status: "PENDING",
          lastErrorCode: null,
          lastErrorMessage: null,
          payload: {
            trackingUrl: target.trackingUrl,
            guestName: target.payload.guestName,
            email: target.payload.email,
            preservedOperationalTag: "keep-me",
          },
        },
      });
      await prisma.notification.updateMany({
        where: { complaintId: target.complaint.id, type: "GUEST_CUSTOM_MESSAGE" },
        data: { status: "PENDING", lastErrorCode: null, lastErrorMessage: null },
      });
      await prisma.notification.update({
        where: { id: target.mgmtNotif.id },
        data: { status: "PENDING", lastErrorCode: null, lastErrorMessage: null },
      });
      await prisma.notification.update({
        where: { id: other.guestNotif.id },
        data: {
          status: "PENDING",
          lastErrorCode: null,
          lastErrorMessage: null,
          payload: { trackingUrl: other.trackingUrl },
        },
      });

      const res = await request(app)
        .post(`/api/v1/staff/complaints/${target.complaint.id}/anonymise`)
        .set("Authorization", `Bearer ${mgmtToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.anonymisedAt).toBeTruthy();
      expect(res.body.data.guestName).toBeNull();
      expect(res.body.data.email).toBeNull();
      expect(res.body.data.phone).toBeNull();
      expect(res.body.data.roomNumber).toBeNull();
      expect(res.body.data.block).toBeNull();

      // 6. Persisted DB verification of all 5 identity fields + anonymisation metadata
      const persisted = await prisma.complaint.findUnique({
        where: { id: target.complaint.id },
        include: {
          updates: true,
          assignments: true,
          statusHistory: true,
          resolutions: true,
          communications: true,
        },
      });
      expect(persisted.guestName).toBeNull();
      expect(persisted.email).toBeNull();
      expect(persisted.phone).toBeNull();
      expect(persisted.roomNumber).toBeNull();
      expect(persisted.block).toBeNull();
      expect(persisted.anonymisedAt).toBeInstanceOf(Date);
      expect(persisted.anonymisedByAccountId).toBe(mgmt.id);
      expect(persisted.trackingTokenRevokedAt).toBeInstanceOf(Date);
      expect(persisted.awaitingGuestCommunication).toBe(false);

      // 7. Narratives and operational evidence preserved; GuestCommunication.toEmail redacted
      expect(persisted.subject).toBe(target.payload.subject);
      expect(persisted.description).toBe(target.payload.description);
      expect(persisted.resolutionSummary).toBe(
        "Cleared drain line and tested cooling for 30 minutes."
      );
      expect(persisted.updates.length).toBeGreaterThanOrEqual(1);
      expect(persisted.assignments.length).toBe(1);
      expect(persisted.statusHistory.length).toBeGreaterThanOrEqual(4);
      expect(persisted.resolutions.length).toBe(1);
      expect(persisted.communications.length).toBe(1);
      expect(persisted.communications[0].toEmail).toBe(ANONYMISED_EMAIL_PLACEHOLDER);
      expect(persisted.communications[0].subject).toBe("Your AC issue has been resolved");

      // 8. Tracking token revoked & guest tracking endpoints return 404; regeneration rejected
      expect(
        (await request(app).get(`/api/v1/tracking/token/${target.trackingToken}`)).status
      ).toBe(404);
      expect(
        (
          await request(app).post("/api/v1/tracking/lookup").send({
            reference: target.complaint.reference,
            email: target.payload.email,
          })
        ).status
      ).toBe(404);
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/complaints/${target.complaint.id}/tracking-token/regenerate`)
            .set("Authorization", `Bearer ${mgmtToken}`)
        ).status
      ).toBe(409);

      // 9. Pending guest notifications cancelled & scrubbed; unrelated payload fields preserved
      const guestNotifs = await prisma.notification.findMany({
        where: {
          complaintId: target.complaint.id,
          type: { in: ["GUEST_CONFIRMATION", "GUEST_CUSTOM_MESSAGE"] },
        },
      });
      expect(guestNotifs.length).toBe(2);
      for (const n of guestNotifs) {
        expect(n.status).toBe("FAILED");
        expect(n.lastErrorCode).toBe("COMPLAINT_ANONYMISED");
        expect(n.nextAttemptAt).toBeNull();
        expect(n.toEmail).toBe(ANONYMISED_EMAIL_PLACEHOLDER);
        expect(JSON.stringify(n.payload)).not.toContain(target.trackingToken);
        expect(JSON.stringify(n.payload)).not.toContain(target.payload.email);
        expect(JSON.stringify(n.payload)).not.toContain(target.payload.guestName);
      }
      const confirmNotif = guestNotifs.find((n) => n.type === "GUEST_CONFIRMATION");
      expect(confirmNotif.payload.preservedOperationalTag).toBe("keep-me");

      // 10. Manual retry cannot bypass anonymisation protection
      const retryRes = await request(app)
        .post(`/api/v1/staff/notifications/${confirmNotif.id}/retry`)
        .set("Authorization", `Bearer ${mgmtToken}`);
      expect(retryRes.status).toBe(409);

      // 11. Unrelated internal notifications and other complaints remain untouched
      const persistedMgmtNotif = await prisma.notification.findUnique({
        where: { id: target.mgmtNotif.id },
      });
      expect(persistedMgmtNotif.status).toBe("PENDING");
      expect(persistedMgmtNotif.toEmail).not.toBe(ANONYMISED_EMAIL_PLACEHOLDER);

      const persistedOther = await prisma.complaint.findUnique({
        where: { id: other.complaint.id },
      });
      expect(persistedOther.guestName).toBe(other.payload.guestName);
      expect(persistedOther.email).toBe(other.payload.email);
      const persistedOtherGuestNotif = await prisma.notification.findUnique({
        where: { id: other.guestNotif.id },
      });
      expect(persistedOtherGuestNotif.status).toBe("PENDING");
      expect(persistedOtherGuestNotif.payload.trackingUrl).toBe(other.trackingUrl);

      // 12. Immutable AuditEvent recorded with correct actor & action (and zero PII)
      const audits = await prisma.auditEvent.findMany({
        where: { entityId: target.complaint.id, action: "PII_ANONYMISED" },
      });
      expect(audits).toHaveLength(1);
      expect(audits[0].actorAccountId).toBe(mgmt.id);
      expect(audits[0].actorRole).toBe("MANAGEMENT");
      expect(audits[0].entityType).toBe("COMPLAINT");
      expect(JSON.stringify(audits[0].metadata)).not.toContain(target.payload.email);
      expect(JSON.stringify(audits[0].metadata)).not.toContain(target.payload.guestName);

      // 16. Management, Front Desk, Department & Notification projections expose zero original PII
      const leakStrings = [
        target.payload.guestName,
        target.payload.email,
        target.payload.phone,
        target.payload.roomNumber,
        target.trackingToken,
      ];

      const [mgmtList, mgmtDetail, fdList, fdDetail, deptList, deptDetail, notifList, notifDetail] =
        await Promise.all([
          request(app)
            .get(`/api/v1/staff/complaints?status=CLOSED`)
            .set("Authorization", `Bearer ${mgmtToken}`),
          request(app)
            .get(`/api/v1/staff/complaints/${target.complaint.id}`)
            .set("Authorization", `Bearer ${mgmtToken}`),
          request(app)
            .get(`/api/v1/staff/complaints?status=CLOSED`)
            .set("Authorization", `Bearer ${frontDeskToken}`),
          request(app)
            .get(`/api/v1/staff/complaints/${target.complaint.id}`)
            .set("Authorization", `Bearer ${frontDeskToken}`),
          request(app)
            .get(`/api/v1/staff/complaints?status=CLOSED`)
            .set("Authorization", `Bearer ${facilityToken}`),
          request(app)
            .get(`/api/v1/staff/complaints/${target.complaint.id}`)
            .set("Authorization", `Bearer ${facilityToken}`),
          request(app)
            .get(`/api/v1/staff/notifications?type=GUEST_CONFIRMATION`)
            .set("Authorization", `Bearer ${mgmtToken}`),
          request(app)
            .get(`/api/v1/staff/notifications/${confirmNotif.id}`)
            .set("Authorization", `Bearer ${mgmtToken}`),
        ]);

      expect(mgmtList.status).toBe(200);
      expect(mgmtDetail.status).toBe(200);
      expect(fdList.status).toBe(200);
      expect(fdDetail.status).toBe(200);
      expect(deptList.status).toBe(200);
      expect(deptDetail.status).toBe(200);
      expect(notifList.status).toBe(200);
      expect(notifDetail.status).toBe(200);
      expect(notifDetail.body.data.canManualRetry).toBe(false);
      expect(notifDetail.body.data.recipient).toBe(ANONYMISED_EMAIL_PLACEHOLDER);

      for (const response of [mgmtList, mgmtDetail, fdList, fdDetail, deptList, deptDetail, notifDetail]) {
        const serialized = JSON.stringify(response.body);
        for (const secret of leakStrings) {
          expect(serialized).not.toContain(secret);
        }
      }
      // Verify notifList entry for confirmNotif specifically contains no leaked PII
      const confirmListEntry = notifList.body.data.items.find((i) => i.id === confirmNotif.id);
      expect(confirmListEntry.recipient).toBe(ANONYMISED_EMAIL_PLACEHOLDER);
      expect(confirmListEntry.canManualRetry).toBe(false);
    });

    it("anonymises an eligible REJECTED complaint (>= 12 months) while preserving rejectionReason", async () => {
      const target = await submitComplaint("3");
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/complaints/${target.complaint.id}/reject`)
            .set("Authorization", `Bearer ${mgmtToken}`)
            .send({ reason: "Duplicate of earlier verified ticket." })
        ).status
      ).toBe(200);

      await ageTerminalTimestamp(target.complaint.id, "REJECTED", 12);

      const res = await request(app)
        .post(`/api/v1/staff/complaints/${target.complaint.id}/anonymise`)
        .set("Authorization", `Bearer ${mgmtToken}`);

      expect(res.status).toBe(200);
      const persisted = await prisma.complaint.findUnique({ where: { id: target.complaint.id } });
      expect(persisted.status).toBe("REJECTED");
      expect(persisted.guestName).toBeNull();
      expect(persisted.email).toBeNull();
      expect(persisted.phone).toBeNull();
      expect(persisted.roomNumber).toBeNull();
      expect(persisted.block).toBeNull();
      expect(persisted.anonymisedAt).toBeInstanceOf(Date);
      expect(persisted.rejectionReason).toBe("Duplicate of earlier verified ticket.");
    });
  });

  describe("2. Authorization, Eligibility Enforcement & Repeat Prevention", () => {
    it("denies unauthenticated, DEPARTMENT, and FRONT_DESK callers, rejects active or <12-month complaints (ignoring client timestamp overrides), and blocks repeat anonymisation", async () => {
      // Active SUBMITTED complaint -> 409
      const active = await submitComplaint("4");
      expect(
        (await request(app).post(`/api/v1/staff/complaints/${active.complaint.id}/anonymise`))
          .status
      ).toBe(401);
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/complaints/${active.complaint.id}/anonymise`)
            .set("Authorization", `Bearer ${frontDeskToken}`)
        ).status
      ).toBe(403);
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/complaints/${active.complaint.id}/anonymise`)
            .set("Authorization", `Bearer ${facilityToken}`)
        ).status
      ).toBe(403);
      await expect(anonymiseComplaintPii(frontDesk, active.complaint.id)).rejects.toMatchObject({
        statusCode: 403,
      });
      await expect(anonymiseComplaintPii(facility, active.complaint.id)).rejects.toMatchObject({
        statusCode: 403,
      });

      // Management on active complaint -> 409
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/complaints/${active.complaint.id}/anonymise`)
            .set("Authorization", `Bearer ${mgmtToken}`)
        ).status
      ).toBe(409);

      // CLOSED complaint younger than 12 months (11 months old) -> 409 even if client sends fake timestamp
      const young = await submitComplaint("5");
      await closeComplaintWithFullHistory(young.complaint.id);
      await ageTerminalTimestamp(young.complaint.id, "CLOSED", 11);

      const youngRes = await request(app)
        .post(`/api/v1/staff/complaints/${young.complaint.id}/anonymise`)
        .set("Authorization", `Bearer ${mgmtToken}`)
        .send({ closedAt: "2020-01-01T00:00:00.000Z", now: "2030-01-01T00:00:00.000Z" });
      expect(youngRes.status).toBe(409);

      const stillIntact = await prisma.complaint.findUnique({ where: { id: young.complaint.id } });
      expect(stillIntact.anonymisedAt).toBeNull();
      expect(stillIntact.email).toBe(young.payload.email);

      // Age past 12 months -> first anonymisation succeeds (200), repeat returns 409 with no duplicate audit
      await ageTerminalTimestamp(young.complaint.id, "CLOSED", 12);
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/complaints/${young.complaint.id}/anonymise`)
            .set("Authorization", `Bearer ${mgmtToken}`)
        ).status
      ).toBe(200);

      expect(
        (
          await request(app)
            .post(`/api/v1/staff/complaints/${young.complaint.id}/anonymise`)
            .set("Authorization", `Bearer ${mgmtToken}`)
        ).status
      ).toBe(409);

      const auditCount = await prisma.auditEvent.count({
        where: { entityId: young.complaint.id, action: "PII_ANONYMISED" },
      });
      expect(auditCount).toBe(1);
    });
  });

  describe("3. Worker Safety, Transaction Rollback & Concurrency", () => {
    it("prevents worker delivery of guest notifications after anonymisation (including in-flight PROCESSING snapshots)", async () => {
      const target = await submitComplaint("6");
      await closeComplaintWithFullHistory(target.complaint.id);
      await ageTerminalTimestamp(target.complaint.id, "CLOSED", 12);

      // Delete internal MGMT notifications so worker only sees guest notifications
      await prisma.notification.deleteMany({
        where: { complaintId: target.complaint.id, type: { notIn: ["GUEST_CONFIRMATION", "GUEST_CUSTOM_MESSAGE"] } },
      });

      // Simulate an in-flight worker holding a claimed PROCESSING snapshot before anonymisation
      await prisma.notification.update({
        where: { id: target.guestNotif.id },
        data: { status: "PROCESSING", attempts: 1 },
      });
      const inFlightSnapshot = await prisma.notification.findUnique({
        where: { id: target.guestNotif.id },
        include: { complaint: true, feedback: true },
      });

      // Management anonymises the complaint while that worker is in flight
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/complaints/${target.complaint.id}/anonymise`)
            .set("Authorization", `Bearer ${mgmtToken}`)
        ).status
      ).toBe(200);

      // 1. Fresh worker poll finds zero deliverable guest notifications
      const sendEmail = vi.fn(async () => ({ ok: true, providerMessageId: "should-never-send" }));
      const polled = await processNextNotification({ sendEmail });
      expect(polled).toBeNull();
      expect(sendEmail).not.toHaveBeenCalled();

      // 2. Late in-flight worker is fenced and cannot overwrite FAILED (COMPLAINT_ANONYMISED)
      const lateResult = await deliverNotification(inFlightSnapshot, {
        sendEmail: vi.fn(async () => ({ ok: true, providerMessageId: "stale-sent" })),
      });
      expect(lateResult.fenced).toBe(true);

      // 3. Direct deliverNotification with an anonymised complaint snapshot refuses to call sendEmail
      const refreshedSnapshot = await prisma.notification.findUnique({
        where: { id: target.guestNotif.id },
        include: { complaint: true, feedback: true },
      });
      const guardedSend = vi.fn(async () => ({ ok: true, providerMessageId: "never" }));
      await deliverNotification(refreshedSnapshot, { sendEmail: guardedSend });
      expect(guardedSend).not.toHaveBeenCalled();

      const persisted = await prisma.notification.findUnique({
        where: { id: target.guestNotif.id },
      });
      expect(persisted.status).toBe("FAILED");
      expect(persisted.lastErrorCode).toBe("COMPLAINT_ANONYMISED");
      expect(persisted.toEmail).toBe(ANONYMISED_EMAIL_PLACEHOLDER);
    });

    it("rolls back the entire anonymisation transaction atomically on audit failure and serializes concurrent anonymisation attempts", async () => {
      // 13. Audit failure rollback
      const rbTarget = await submitComplaint("7");
      await closeComplaintWithFullHistory(rbTarget.complaint.id);
      await stopNotificationWorker({ timeoutMs: 2000 });
      await ageTerminalTimestamp(rbTarget.complaint.id, "CLOSED", 12);

      await prisma.notification.update({
        where: { id: rbTarget.guestNotif.id },
        data: {
          status: "PENDING",
          lastErrorCode: null,
          lastErrorMessage: null,
          payload: { trackingUrl: rbTarget.trackingUrl },
        },
      });

      await expect(
        anonymiseComplaintPii(mgmt, rbTarget.complaint.id, {
          auditRecorder: async () => {
            throw new Error("Simulated anonymisation audit failure");
          },
        })
      ).rejects.toThrow("Simulated anonymisation audit failure");

      const afterRb = await prisma.complaint.findUnique({
        where: { id: rbTarget.complaint.id },
        include: { communications: true },
      });
      expect(afterRb.anonymisedAt).toBeNull();
      expect(afterRb.guestName).toBe(rbTarget.payload.guestName);
      expect(afterRb.email).toBe(rbTarget.payload.email);
      expect(afterRb.phone).toBe(rbTarget.payload.phone);
      expect(afterRb.roomNumber).toBe(rbTarget.payload.roomNumber);
      expect(afterRb.block).toBe(rbTarget.payload.block);
      expect(afterRb.trackingTokenRevokedAt).toBeNull();
      expect(afterRb.communications[0].toEmail).toBe(rbTarget.payload.email);

      const notifAfterRb = await prisma.notification.findUnique({
        where: { id: rbTarget.guestNotif.id },
      });
      expect(notifAfterRb.status).toBe("PENDING");
      expect(notifAfterRb.toEmail).toBe(rbTarget.payload.email);
      expect(notifAfterRb.payload.trackingUrl).toBe(rbTarget.trackingUrl);

      expect(
        await prisma.auditEvent.count({
          where: { entityId: rbTarget.complaint.id, action: "PII_ANONYMISED" },
        })
      ).toBe(0);

      // 14. Concurrent anonymisation attempts serialize cleanly -> [200, 409] + exactly 1 audit event
      const [r1, r2] = await Promise.all([
        request(app)
          .post(`/api/v1/staff/complaints/${rbTarget.complaint.id}/anonymise`)
          .set("Authorization", `Bearer ${mgmtToken}`),
        request(app)
          .post(`/api/v1/staff/complaints/${rbTarget.complaint.id}/anonymise`)
          .set("Authorization", `Bearer ${mgmtToken}`),
      ]);
      expect([r1.status, r2.status].sort()).toEqual([200, 409]);

      expect(
        await prisma.auditEvent.count({
          where: { entityId: rbTarget.complaint.id, action: "PII_ANONYMISED" },
        })
      ).toBe(1);
    });
  });
});
