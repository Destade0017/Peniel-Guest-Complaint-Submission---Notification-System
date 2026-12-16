import request from "supertest";
import { describe, it, expect, vi, beforeEach, afterAll } from "vitest";
import app from "../src/app.js";
import prisma from "../src/db/prisma.js";
import { seedDepartments } from "../prisma/seed-departments.js";
import { seedStaffAccounts } from "../prisma/seed-staff.js";
import {
  claimNextNotification,
  processNextNotification,
} from "../src/workers/notification.worker.js";
import { deliverNotification } from "../src/services/notification.service.js";
import { retryStaffNotification } from "../src/services/staff-notification.service.js";
import { cleanTestDatabase } from "./helpers/test-db-cleanup.js";

async function loginAs(email, password = "TestPassword123!") {
  const res = await request(app).post("/api/v1/auth/login").send({ email, password });
  expect(res.status).toBe(200);
  return res.body.data.token;
}

describe("Task 7B-FIX — Guest Tracking URL Persistence Remediation (Option A+)", () => {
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

  async function submitComplaintWithIsolatedGuestNotif() {
    const res = await request(app).post("/api/v1/complaints").send({
      guestName: "Yemi Adeyemi",
      roomNumber: "E-401",
      block: "EBENEZER",
      phone: "+2348066677788",
      email: "yemi.guest@example.com",
      category: "MAINTENANCE_FACILITIES",
      subject: "TV remote missing",
      description: "The living room television remote control is missing.",
    });
    expect(res.status).toBe(201);
    const complaint = await prisma.complaint.findUnique({
      where: { reference: res.body.data.reference },
    });

    // Remove the Management submission notification so worker claims GUEST_CONFIRMATION directly
    await prisma.notification.deleteMany({
      where: { complaintId: complaint.id, type: "INTERNAL_COMPLAINT_SUBMITTED_MGMT" },
    });

    const guestNotif = await prisma.notification.findFirst({
      where: { complaintId: complaint.id, type: "GUEST_CONFIRMATION" },
    });
    return {
      complaint,
      guestNotif,
      trackingUrl: res.body.data.trackingUrl,
      trackingToken: res.body.data.trackingToken,
    };
  }

  describe("1. Delivery Lifecycle: Pending -> Transient Retry -> SENT Scrub", () => {
    it("retains trackingUrl while PENDING and on transient failure, delivers one-click link on SENT, and scrubs trackingUrl while preserving unrelated payload fields", async () => {
      const { guestNotif, trackingUrl, trackingToken } = await submitComplaintWithIsolatedGuestNotif();

      // Add an unrelated payload property to verify preservation
      await prisma.notification.update({
        where: { id: guestNotif.id },
        data: {
          payload: {
            trackingUrl,
            preservedMeta: "keep-this-value",
          },
        },
      });

      // 1. Pending retains trackingUrl
      const pendingRow = await prisma.notification.findUnique({ where: { id: guestNotif.id } });
      expect(pendingRow.status).toBe("PENDING");
      expect(pendingRow.payload.trackingUrl).toBe(trackingUrl);
      expect(pendingRow.payload.preservedMeta).toBe("keep-this-value");

      // 2. Transient failure retains trackingUrl for retry
      const transientSend = vi.fn().mockResolvedValue({
        ok: false,
        retryable: true,
        errorCode: "RESEND_503",
        errorMessage: "Temporary provider outage",
      });
      const afterTransient = await processNextNotification({
        sendEmail: transientSend,
        maxAttempts: 3,
      });
      expect(afterTransient.status).toBe("PENDING");
      const persistedAfterTransient = await prisma.notification.findUnique({
        where: { id: guestNotif.id },
      });
      expect(persistedAfterTransient.payload.trackingUrl).toBe(trackingUrl);
      expect(persistedAfterTransient.payload.preservedMeta).toBe("keep-this-value");

      // Fast-forward nextAttemptAt and deliver successfully
      await prisma.notification.update({
        where: { id: guestNotif.id },
        data: { nextAttemptAt: new Date(Date.now() - 1000) },
      });

      const okSend = vi.fn().mockResolvedValue({ ok: true, providerMessageId: "re_guest_ok_1" });
      const delivered = await processNextNotification({ sendEmail: okSend, maxAttempts: 3 });
      expect(delivered.status).toBe("SENT");

      // 3. Sent email included the original one-click tracking URL
      expect(okSend).toHaveBeenCalledTimes(1);
      expect(okSend.mock.calls[0][0].text).toContain(trackingUrl);
      expect(okSend.mock.calls[0][0].html).toContain(trackingToken);

      // 4. Persisted DB row has trackingUrl scrubbed while unrelated fields survive
      const persistedAfterSent = await prisma.notification.findUnique({
        where: { id: guestNotif.id },
      });
      expect(persistedAfterSent.payload.trackingUrl).toBeUndefined();
      expect(JSON.stringify(persistedAfterSent.payload)).not.toContain(trackingToken);
      expect(persistedAfterSent.payload.preservedMeta).toBe("keep-this-value");
    });
  });

  describe("2. Permanent Failure Scrub & Manual Retry Fallback", () => {
    it("scrubs trackingUrl on permanent FAILED, preserves unrelated payload fields, allows Management manual retry, and renders fallback reference+email instructions", async () => {
      const { complaint, guestNotif, trackingUrl, trackingToken } =
        await submitComplaintWithIsolatedGuestNotif();

      await prisma.notification.update({
        where: { id: guestNotif.id },
        data: {
          payload: {
            trackingUrl,
            customKey: "survives-permanent-fail",
          },
        },
      });

      // Permanent provider failure (401) -> FAILED and trackingUrl scrubbed
      const permFailSend = vi.fn().mockResolvedValue({
        ok: false,
        retryable: false,
        errorCode: "RESEND_401",
        errorMessage: "Invalid API key",
      });
      const failed = await processNextNotification({ sendEmail: permFailSend, maxAttempts: 5 });
      expect(failed.status).toBe("FAILED");

      const persistedFailed = await prisma.notification.findUnique({
        where: { id: guestNotif.id },
      });
      expect(persistedFailed.payload.trackingUrl).toBeUndefined();
      expect(JSON.stringify(persistedFailed.payload)).not.toContain(trackingToken);
      expect(persistedFailed.payload.customKey).toBe("survives-permanent-fail");

      // Management manual retry succeeds -> status PENDING, manualRetryCount = 1
      const retried = await retryStaffNotification(mgmt, guestNotif.id, {
        triggerWorker: vi.fn(),
      });
      expect(retried.status).toBe("PENDING");
      expect(retried.manualRetryCount).toBe(1);

      // Worker delivers manual retry using fallback template (complaint reference + email instructions, no raw token)
      const manualSend = vi.fn().mockResolvedValue({
        ok: true,
        providerMessageId: "re_manual_fallback_ok",
      });
      const delivered = await processNextNotification({ sendEmail: manualSend, maxAttempts: 5 });
      expect(delivered.status).toBe("SENT");
      expect(delivered.manualRetryCount).toBe(1);
      expect(manualSend).toHaveBeenCalledTimes(1);

      const sentEmail = manualSend.mock.calls[0][0];
      expect(sentEmail.idempotencyKey).toBe(`peniel-notification-${guestNotif.id}-manual-1`);
      expect(sentEmail.text).toContain(complaint.reference);
      expect(sentEmail.text).toContain("your email address");
      expect(sentEmail.text).not.toContain(trackingToken);
      expect(sentEmail.html).not.toContain(trackingToken);
    });
  });

  describe("3. Token Revocation & Regeneration Scrubbing + Stale-Worker Fencing", () => {
    it("scrubs trackingUrl from pending, failed, and historical sent GUEST_CONFIRMATION rows on revocation and regeneration while preserving unrelated payload fields", async () => {
      // Scenario A: Revocation scrubs pending, failed, and historical sent rows
      const { complaint: cRev, guestNotif: pendingRev, trackingUrl: urlRev, trackingToken: tokRev } =
        await submitComplaintWithIsolatedGuestNotif();

      await prisma.notification.update({
        where: { id: pendingRev.id },
        data: { payload: { trackingUrl: urlRev, tag: "pending-row" } },
      });
      const failedRev = await prisma.notification.create({
        data: {
          complaintId: cRev.id,
          type: "GUEST_CONFIRMATION",
          toEmail: "yemi.guest@example.com",
          ccEmails: [],
          payload: { trackingUrl: urlRev, tag: "failed-row" },
          status: "FAILED",
          attempts: 5,
          lastErrorCode: "RESEND_503",
        },
      });
      const historicalSentRev = await prisma.notification.create({
        data: {
          complaintId: cRev.id,
          type: "GUEST_CONFIRMATION",
          toEmail: "yemi.guest@example.com",
          ccEmails: [],
          payload: { trackingUrl: urlRev, tag: "sent-row" },
          status: "SENT",
          attempts: 1,
          sentAt: new Date(),
        },
      });

      const revokeRes = await request(app)
        .post(`/api/v1/staff/complaints/${cRev.id}/tracking-token/revoke`)
        .set("Authorization", `Bearer ${mgmtToken}`);
      expect(revokeRes.status).toBe(200);

      for (const [id, expectedTag] of [
        [pendingRev.id, "pending-row"],
        [failedRev.id, "failed-row"],
        [historicalSentRev.id, "sent-row"],
      ]) {
        const row = await prisma.notification.findUnique({ where: { id } });
        expect(row.payload.trackingUrl).toBeUndefined();
        expect(JSON.stringify(row.payload)).not.toContain(tokRev);
        expect(row.payload.tag).toBe(expectedTag);
      }

      // Scenario B: Regeneration scrubs all associated GUEST_CONFIRMATION rows
      const { complaint: cRegen, guestNotif: pendingRegen, trackingUrl: urlRegen, trackingToken: tokRegen } =
        await submitComplaintWithIsolatedGuestNotif();
      await prisma.notification.update({
        where: { id: pendingRegen.id },
        data: { payload: { trackingUrl: urlRegen, tag: "regen-pending" } },
      });

      const regenRes = await request(app)
        .post(`/api/v1/staff/complaints/${cRegen.id}/tracking-token/regenerate`)
        .set("Authorization", `Bearer ${mgmtToken}`);
      expect(regenRes.status).toBe(200);

      const afterRegen = await prisma.notification.findUnique({ where: { id: pendingRegen.id } });
      expect(afterRegen.payload.trackingUrl).toBeUndefined();
      expect(JSON.stringify(afterRegen.payload)).not.toContain(tokRegen);
      expect(afterRegen.payload.tag).toBe("regen-pending");
    });

    it("prevents a stale worker from restoring a scrubbed URL or overwriting a newer manual-retry generation", async () => {
      const { guestNotif, trackingUrl, trackingToken } = await submitComplaintWithIsolatedGuestNotif();

      await prisma.notification.update({
        where: { id: guestNotif.id },
        data: { payload: { trackingUrl, keep: "yes" } },
      });

      // Worker 1 claims (attempts = 1, manualRetryCount = 0) with raw trackingUrl in its in-memory snapshot
      const staleClaim = await claimNextNotification({ leaseMs: 60_000, maxAttempts: 5 });
      expect(staleClaim.attempts).toBe(1);
      expect(staleClaim.payload.trackingUrl).toBe(trackingUrl);

      // Lease expires -> Worker 2 reclaims (attempts = 2) and hits permanent 401 -> FAILED + scrubbed
      await prisma.$executeRaw`
        UPDATE "Notification"
        SET "updatedAt" = (NOW() AT TIME ZONE 'UTC') - (120 * INTERVAL '1 second')
        WHERE "id" = ${guestNotif.id}
      `;
      const activeClaim = await claimNextNotification({ leaseMs: 60_000, maxAttempts: 5 });
      expect(activeClaim.attempts).toBe(2);

      const activeFail = await deliverNotification(activeClaim, {
        sendEmail: vi.fn().mockResolvedValue({
          ok: false,
          retryable: false,
          errorCode: "RESEND_401",
          errorMessage: "Invalid API key",
        }),
        maxAttempts: 5,
      });
      expect(activeFail.status).toBe("FAILED");
      expect(activeFail.payload.trackingUrl).toBeUndefined();

      // Management triggers manual retry generation 1 (manualRetryCount = 1, status = PENDING)
      await retryStaffNotification(mgmt, guestNotif.id, { triggerWorker: vi.fn() });

      // Stale Worker 1 (holding old trackingUrl in memory) attempts both transient failure and SENT -> fenced!
      const staleRetryAttempt = await deliverNotification(staleClaim, {
        sendEmail: vi.fn().mockResolvedValue({
          ok: false,
          retryable: true,
          errorCode: "RESEND_503",
          errorMessage: "Stale transient",
        }),
        maxAttempts: 5,
      });
      expect(staleRetryAttempt.fenced).toBe(true);

      const staleSentAttempt = await deliverNotification(staleClaim, {
        sendEmail: vi.fn().mockResolvedValue({
          ok: true,
          providerMessageId: "re_stale_should_not_commit",
        }),
        maxAttempts: 5,
      });
      expect(staleSentAttempt.fenced).toBe(true);

      // Verify DB: manual generation 1 untouched, trackingUrl still absent, unrelated field preserved
      const persisted = await prisma.notification.findUnique({ where: { id: guestNotif.id } });
      expect(persisted.status).toBe("PENDING");
      expect(persisted.manualRetryCount).toBe(1);
      expect(persisted.providerMessageId).toBeNull();
      expect(persisted.payload.trackingUrl).toBeUndefined();
      expect(JSON.stringify(persisted.payload)).not.toContain(trackingToken);
      expect(persisted.payload.keep).toBe("yes");
    });
  });
});
