import request from "supertest";
import { describe, it, expect, vi, beforeEach, afterAll } from "vitest";
import app from "../src/app.js";
import prisma from "../src/db/prisma.js";
import { seedDepartments } from "../prisma/seed-departments.js";
import { seedStaffAccounts } from "../prisma/seed-staff.js";
import { claimNextNotification } from "../src/workers/notification.worker.js";
import { deliverNotification } from "../src/services/notification.service.js";
import {
  regenerateComplaintTrackingToken,
  revokeComplaintTrackingToken,
} from "../src/services/staff-complaint.service.js";
import { cleanTestDatabase } from "./helpers/test-db-cleanup.js";

async function loginAs(email, password = "TestPassword123!") {
  const res = await request(app).post("/api/v1/auth/login").send({ email, password });
  expect(res.status).toBe(200);
  return res.body.data.token;
}

describe("Phase 8B-4 — Tracking URL Scrubbing Security Regression Coverage", () => {
  let mgmt;
  let mgmtToken;

  beforeEach(async () => {
    await cleanTestDatabase(prisma);
    await seedDepartments({
      extraLegacyKeys: ["MAINTENANCE", "RESERVATIONS", "FINANCE", "FACILITIES"],
    });
    await seedStaffAccounts({ password: "TestPassword123!" });

    mgmt = await prisma.staffAccount.findUnique({ where: { email: "management@peniel.example" } });
    mgmtToken = await loginAs("management@peniel.example");
  });

  afterAll(async () => {
    await cleanTestDatabase(prisma);
    await prisma.$disconnect();
  });

  async function submitComplaint(suffix) {
    const res = await request(app).post("/api/v1/complaints").send({
      guestName: `Guest ${suffix}`,
      roomNumber: `E-40${suffix}`,
      block: "EBENEZER",
      phone: `+234806667770${suffix}`,
      email: `guest.${suffix}@example.com`,
      category: "MAINTENANCE_FACILITIES",
      subject: `Fixture issue ${suffix}`,
      description: `Detailed complaint description for fixture ${suffix}.`,
    });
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
      trackingUrl: res.body.data.trackingUrl,
      trackingToken: res.body.data.trackingToken,
    };
  }

  describe("Part A — WORKER_LEASE_EXPIRED Tracking URL Scrubbing", () => {
    it("scrubs GUEST_CONFIRMATION trackingUrl on WORKER_LEASE_EXPIRED, preserves unrelated payload fields and other complaints/types, and fences stale worker writes", async () => {
      const cA = await submitComplaint("1");
      const cB = await submitComplaint("2");

      // Attach unrelated payload fields on Complaint A's GUEST_CONFIRMATION and MGMT notification
      await prisma.notification.update({
        where: { id: cA.guestNotif.id },
        data: {
          status: "PROCESSING",
          attempts: 5,
          payload: {
            trackingUrl: cA.trackingUrl,
            preservedField: "keep-on-lease-expiry",
            nested: { source: "guest-confirmation-A" },
          },
        },
      });
      await prisma.notification.update({
        where: { id: cA.mgmtNotif.id },
        data: {
          status: "SENT",
          sentAt: new Date(),
          payload: {
            reference: cA.complaint.reference,
            internalSentinel: "mgmt-payload-intact",
          },
        },
      });

      // Keep Complaint B's GUEST_CONFIRMATION PENDING with its own trackingUrl + unrelated field
      await prisma.notification.update({
        where: { id: cB.guestNotif.id },
        data: {
          payload: {
            trackingUrl: cB.trackingUrl,
            preservedField: "complaint-B-intact",
          },
        },
      });
      // Mark Complaint B's MGMT notification SENT so claimNextNotification targets A (expired) then B (pending)
      await prisma.notification.update({
        where: { id: cB.mgmtNotif.id },
        data: { status: "SENT", sentAt: new Date() },
      });

      // Capture a stale in-memory snapshot of Complaint A's PROCESSING notification before lease expiry
      const staleSnapshot = await prisma.notification.findUnique({
        where: { id: cA.guestNotif.id },
        include: { complaint: true, feedback: true },
      });

      // Age Complaint A's PROCESSING lease past 60s using PostgreSQL UTC clock
      await prisma.$executeRaw`
        UPDATE "Notification"
        SET "updatedAt" = (NOW() AT TIME ZONE 'UTC') - (120 * INTERVAL '1 second')
        WHERE "id" = ${cA.guestNotif.id}
      `;

      // claimNextNotification cleans up exhausted lease A -> WORKER_LEASE_EXPIRED, then claims healthy B
      const claimedNext = await claimNextNotification({ leaseMs: 60_000, maxAttempts: 5 });
      expect(claimedNext).not.toBeNull();
      expect(claimedNext.id).toBe(cB.guestNotif.id);

      // Verify persisted DB state for Complaint A's GUEST_CONFIRMATION
      const persistedA = await prisma.notification.findUnique({
        where: { id: cA.guestNotif.id },
      });
      expect(persistedA.status).toBe("FAILED");
      expect(persistedA.lastErrorCode).toBe("WORKER_LEASE_EXPIRED");
      expect(persistedA.nextAttemptAt).toBeNull();
      expect(persistedA.attempts).toBe(5);
      expect(persistedA.payload.trackingUrl).toBeUndefined();
      expect(JSON.stringify(persistedA.payload)).not.toContain(cA.trackingToken);
      expect(persistedA.payload.preservedField).toBe("keep-on-lease-expiry");
      expect(persistedA.payload.nested).toEqual({ source: "guest-confirmation-A" });

      // Verify Complaint A's non-GUEST_CONFIRMATION notification is completely untouched
      const persistedAMgmt = await prisma.notification.findUnique({
        where: { id: cA.mgmtNotif.id },
      });
      expect(persistedAMgmt.status).toBe("SENT");
      expect(persistedAMgmt.payload).toEqual({
        reference: cA.complaint.reference,
        internalSentinel: "mgmt-payload-intact",
      });

      // Verify Complaint B's GUEST_CONFIRMATION retains its intact trackingUrl and unrelated field
      const persistedB = await prisma.notification.findUnique({
        where: { id: cB.guestNotif.id },
      });
      expect(persistedB.status).toBe("PROCESSING");
      expect(persistedB.payload.trackingUrl).toBe(cB.trackingUrl);
      expect(persistedB.payload.preservedField).toBe("complaint-B-intact");

      // Verify existing stale-worker fencing: stale attempt-5 worker cannot overwrite FAILED or restore URL
      const staleAttempt = await deliverNotification(staleSnapshot, {
        sendEmail: vi.fn().mockResolvedValue({
          ok: true,
          providerMessageId: "re_stale_after_lease_expired",
        }),
        maxAttempts: 5,
      });
      expect(staleAttempt.fenced).toBe(true);

      const persistedAAfterFencing = await prisma.notification.findUnique({
        where: { id: cA.guestNotif.id },
      });
      expect(persistedAAfterFencing.status).toBe("FAILED");
      expect(persistedAAfterFencing.lastErrorCode).toBe("WORKER_LEASE_EXPIRED");
      expect(persistedAAfterFencing.providerMessageId).toBeNull();
      expect(persistedAAfterFencing.payload.trackingUrl).toBeUndefined();
    });
  });

  describe("Part B — Cross-Complaint Isolation on Revocation Scrubbing", () => {
    it("scrubs only GUEST_CONFIRMATION notifications for the revoked complaint without affecting other complaints or non-guest notification types", async () => {
      const c1 = await submitComplaint("3");
      const c2 = await submitComplaint("4");

      expect(c1.trackingUrl).not.toBe(c2.trackingUrl);
      expect(c1.trackingToken).not.toBe(c2.trackingToken);

      await prisma.notification.update({
        where: { id: c1.guestNotif.id },
        data: {
          payload: {
            trackingUrl: c1.trackingUrl,
            unrelatedKey: "c1-guest-preserved",
          },
        },
      });
      await prisma.notification.update({
        where: { id: c1.mgmtNotif.id },
        data: {
          payload: {
            reference: c1.complaint.reference,
            trackingUrl: "https://internal.example/should-not-be-touched-on-mgmt-type",
            unrelatedKey: "c1-mgmt-preserved",
          },
        },
      });
      await prisma.notification.update({
        where: { id: c2.guestNotif.id },
        data: {
          payload: {
            trackingUrl: c2.trackingUrl,
            unrelatedKey: "c2-guest-preserved",
          },
        },
      });

      const revokeRes = await request(app)
        .post(`/api/v1/staff/complaints/${c1.complaint.id}/tracking-token/revoke`)
        .set("Authorization", `Bearer ${mgmtToken}`);
      expect(revokeRes.status).toBe(200);

      // Persisted Complaint 1 GUEST_CONFIRMATION is scrubbed; unrelated field survives
      const persistedC1Guest = await prisma.notification.findUnique({
        where: { id: c1.guestNotif.id },
      });
      expect(persistedC1Guest.payload.trackingUrl).toBeUndefined();
      expect(JSON.stringify(persistedC1Guest.payload)).not.toContain(c1.trackingToken);
      expect(persistedC1Guest.payload.unrelatedKey).toBe("c1-guest-preserved");

      // Persisted Complaint 1 non-GUEST_CONFIRMATION notification is untouched
      const persistedC1Mgmt = await prisma.notification.findUnique({
        where: { id: c1.mgmtNotif.id },
      });
      expect(persistedC1Mgmt.payload).toEqual({
        reference: c1.complaint.reference,
        trackingUrl: "https://internal.example/should-not-be-touched-on-mgmt-type",
        unrelatedKey: "c1-mgmt-preserved",
      });

      // Persisted Complaint 2 complaint + GUEST_CONFIRMATION are completely untouched
      const persistedC2Complaint = await prisma.complaint.findUnique({
        where: { id: c2.complaint.id },
      });
      expect(persistedC2Complaint.trackingTokenRevokedAt).toBeNull();

      const persistedC2Guest = await prisma.notification.findUnique({
        where: { id: c2.guestNotif.id },
      });
      expect(persistedC2Guest.payload.trackingUrl).toBe(c2.trackingUrl);
      expect(persistedC2Guest.payload.unrelatedKey).toBe("c2-guest-preserved");
    });
  });

  describe("Part C — Transaction Rollback on Audit Failure", () => {
    it("rolls back revokeComplaintTrackingToken() atomically on audit failure with zero partial complaint, payload, or audit changes", async () => {
      const { complaint, guestNotif, trackingUrl } = await submitComplaint("5");

      await prisma.notification.update({
        where: { id: guestNotif.id },
        data: {
          payload: { trackingUrl, marker: "pending-before-revoke-rb" },
        },
      });
      const failedGuestNotif = await prisma.notification.create({
        data: {
          complaintId: complaint.id,
          type: "GUEST_CONFIRMATION",
          toEmail: complaint.email,
          ccEmails: [],
          payload: { trackingUrl, marker: "failed-before-revoke-rb" },
          status: "FAILED",
          attempts: 5,
          lastErrorCode: "RESEND_503",
        },
      });

      const auditBefore = await prisma.auditEvent.count({
        where: { entityId: complaint.id, action: "TRACKING_TOKEN_REVOKED" },
      });
      expect(auditBefore).toBe(0);

      await expect(
        revokeComplaintTrackingToken(mgmt, complaint.id, {
          auditRecorder: async () => {
            throw new Error("Simulated revoke audit failure");
          },
        })
      ).rejects.toThrow("Simulated revoke audit failure");

      // Persisted Complaint state completely unchanged
      const afterComplaint = await prisma.complaint.findUnique({ where: { id: complaint.id } });
      expect(afterComplaint.trackingTokenHash).toBe(complaint.trackingTokenHash);
      expect(afterComplaint.trackingTokenRevokedAt).toBeNull();
      expect(afterComplaint.trackingTokenExpiresAt).toEqual(complaint.trackingTokenExpiresAt);

      // Persisted Notification payloads completely unchanged
      const afterPending = await prisma.notification.findUnique({ where: { id: guestNotif.id } });
      expect(afterPending.payload).toEqual({
        trackingUrl,
        marker: "pending-before-revoke-rb",
      });
      const afterFailed = await prisma.notification.findUnique({
        where: { id: failedGuestNotif.id },
      });
      expect(afterFailed.payload).toEqual({
        trackingUrl,
        marker: "failed-before-revoke-rb",
      });

      // Zero partial audit events persisted
      const auditAfter = await prisma.auditEvent.count({
        where: { entityId: complaint.id, action: "TRACKING_TOKEN_REVOKED" },
      });
      expect(auditAfter).toBe(0);
    });

    it("rolls back regenerateComplaintTrackingToken() atomically on audit failure with zero partial complaint, payload, or audit changes", async () => {
      const { complaint, guestNotif, trackingUrl } = await submitComplaint("6");

      // Mark complaint previously revoked so we also verify rollback preserves trackingTokenRevokedAt
      const priorRevokedAt = new Date("2026-12-16T10:00:00.000Z");
      await prisma.complaint.update({
        where: { id: complaint.id },
        data: { trackingTokenRevokedAt: priorRevokedAt },
      });
      await prisma.notification.update({
        where: { id: guestNotif.id },
        data: {
          payload: { trackingUrl, marker: "pending-before-regen-rb" },
        },
      });

      const auditBefore = await prisma.auditEvent.count({
        where: { entityId: complaint.id, action: "TRACKING_TOKEN_REGENERATED" },
      });
      expect(auditBefore).toBe(0);

      await expect(
        regenerateComplaintTrackingToken(mgmt, complaint.id, {
          auditRecorder: async () => {
            throw new Error("Simulated regenerate audit failure");
          },
        })
      ).rejects.toThrow("Simulated regenerate audit failure");

      // Persisted Complaint state completely unchanged
      const afterComplaint = await prisma.complaint.findUnique({ where: { id: complaint.id } });
      expect(afterComplaint.trackingTokenHash).toBe(complaint.trackingTokenHash);
      expect(afterComplaint.trackingTokenRevokedAt).toEqual(priorRevokedAt);
      expect(afterComplaint.trackingTokenExpiresAt).toEqual(complaint.trackingTokenExpiresAt);

      // Persisted Notification payload completely unchanged
      const afterNotif = await prisma.notification.findUnique({ where: { id: guestNotif.id } });
      expect(afterNotif.payload).toEqual({
        trackingUrl,
        marker: "pending-before-regen-rb",
      });

      // Zero partial audit events persisted
      const auditAfter = await prisma.auditEvent.count({
        where: { entityId: complaint.id, action: "TRACKING_TOKEN_REGENERATED" },
      });
      expect(auditAfter).toBe(0);
    });
  });
});
