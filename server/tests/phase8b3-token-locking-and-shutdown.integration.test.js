import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import request from "supertest";
import { describe, it, expect, vi, beforeEach, afterEach, afterAll } from "vitest";
import app from "../src/app.js";
import prisma from "../src/db/prisma.js";
import { seedDepartments } from "../prisma/seed-departments.js";
import { seedStaffAccounts } from "../prisma/seed-staff.js";
import {
  regenerateComplaintTrackingToken,
  revokeComplaintTrackingToken,
} from "../src/services/staff-complaint.service.js";
import {
  resetNotificationWorkerState,
  stopNotificationWorker,
  triggerWorkerCycle,
} from "../src/workers/notification.worker.js";
import { createGracefulShutdown } from "../src/utils/graceful-shutdown.js";
import { cleanTestDatabase } from "./helpers/test-db-cleanup.js";

async function loginAs(email, password = "TestPassword123!") {
  const res = await request(app).post("/api/v1/auth/login").send({ email, password });
  expect(res.status).toBe(200);
  return res.body.data.token;
}

describe("Phase 8B-3 — Tracking Token Transaction Safety & Notification Worker Graceful Shutdown", () => {
  let mgmt;
  let mgmtToken;
  let facilityToken;

  beforeEach(async () => {
    resetNotificationWorkerState();
    await cleanTestDatabase(prisma);
    await seedDepartments({
      extraLegacyKeys: ["MAINTENANCE", "RESERVATIONS", "FINANCE", "FACILITIES"],
    });
    await seedStaffAccounts({ password: "TestPassword123!" });

    const passwordHash = await bcrypt.hash("TestPassword123!", 10);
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

    mgmt = await prisma.staffAccount.findUnique({ where: { email: "management@peniel.example" } });
    mgmtToken = await loginAs("management@peniel.example");
    facilityToken = await loginAs("facility@peniel.example");
  });

  afterEach(() => {
    resetNotificationWorkerState();
  });

  afterAll(async () => {
    resetNotificationWorkerState();
    await cleanTestDatabase(prisma);
    await prisma.$disconnect();
  });

  async function submitComplaintFixture() {
    const res = await request(app).post("/api/v1/complaints").send({
      guestName: "Kemi Ogunleye",
      roomNumber: "E-309",
      block: "EBENEZER",
      phone: "+2348088899900",
      email: "kemi.guest@example.com",
      category: "MAINTENANCE_FACILITIES",
      subject: "Wardrobe hinge broken",
      description: "One of the wardrobe door hinges in the bedroom is broken.",
    });
    expect(res.status).toBe(201);
    return prisma.complaint.findUnique({ where: { reference: res.body.data.reference } });
  }

  async function advanceToResolutionSubmitted(complaintId) {
    await request(app)
      .post(`/api/v1/staff/complaints/${complaintId}/assign`)
      .set("Authorization", `Bearer ${mgmtToken}`)
      .send({ departmentKey: "FACILITY" });
    await request(app)
      .post(`/api/v1/staff/complaints/${complaintId}/start-work`)
      .set("Authorization", `Bearer ${facilityToken}`);
    await request(app)
      .post(`/api/v1/staff/complaints/${complaintId}/resolutions`)
      .set("Authorization", `Bearer ${facilityToken}`)
      .send({ summary: "Replaced wardrobe hinge and aligned door." });
  }

  describe("Part A — Tracking Token Transaction Safety (L-1)", () => {
    it("serializes revocation and regeneration racing with complaint closure, keeping terminal expiry consistent", async () => {
      // 1. Regeneration racing with closure (RESOLUTION_SUBMITTED -> CLOSED)
      const c1 = await submitComplaintFixture();
      await advanceToResolutionSubmitted(c1.id);

      const [closeRes1, regenRes1] = await Promise.all([
        request(app)
          .post(`/api/v1/staff/complaints/${c1.id}/resolutions/approve`)
          .set("Authorization", `Bearer ${mgmtToken}`)
          .send({}),
        request(app)
          .post(`/api/v1/staff/complaints/${c1.id}/tracking-token/regenerate`)
          .set("Authorization", `Bearer ${mgmtToken}`),
      ]);

      expect(closeRes1.status).toBe(200);
      expect(regenRes1.status).toBe(200);

      // Regardless of which committed first, final CLOSED complaint MUST have a non-null 30-day terminal expiry
      const final1 = await prisma.complaint.findUnique({ where: { id: c1.id } });
      expect(final1.status).toBe("CLOSED");
      expect(final1.trackingTokenExpiresAt).toBeInstanceOf(Date);
      expect(final1.trackingTokenExpiresAt.getTime()).toBeGreaterThan(Date.now());

      // GUEST_CONFIRMATION trackingUrl was scrubbed
      const notifs1 = await prisma.notification.findMany({
        where: { complaintId: c1.id, type: "GUEST_CONFIRMATION" },
      });
      expect(notifs1.every((n) => !n.payload || n.payload.trackingUrl === undefined)).toBe(true);

      // 2. Revocation racing with closure
      const c2 = await submitComplaintFixture();
      await advanceToResolutionSubmitted(c2.id);

      const [closeRes2, revokeRes2] = await Promise.all([
        request(app)
          .post(`/api/v1/staff/complaints/${c2.id}/resolutions/approve`)
          .set("Authorization", `Bearer ${mgmtToken}`)
          .send({}),
        request(app)
          .post(`/api/v1/staff/complaints/${c2.id}/tracking-token/revoke`)
          .set("Authorization", `Bearer ${mgmtToken}`),
      ]);

      expect(closeRes2.status).toBe(200);
      expect(revokeRes2.status).toBe(200);
      const final2 = await prisma.complaint.findUnique({ where: { id: c2.id } });
      expect(final2.status).toBe("CLOSED");
      expect(final2.trackingTokenRevokedAt).toBeInstanceOf(Date);
      expect(final2.trackingTokenExpiresAt).toBeInstanceOf(Date);
    });

    it("serializes revocation and regeneration racing with rejection, concurrent revoke/regen, missing complaint (404), and rolls back on audit failure", async () => {
      // 1. Regeneration racing with rejection (SUBMITTED -> REJECTED)
      const c1 = await submitComplaintFixture();
      const [rejectRes1, regenRes1] = await Promise.all([
        request(app)
          .post(`/api/v1/staff/complaints/${c1.id}/reject`)
          .set("Authorization", `Bearer ${mgmtToken}`)
          .send({ reason: "Duplicate submission." }),
        request(app)
          .post(`/api/v1/staff/complaints/${c1.id}/tracking-token/regenerate`)
          .set("Authorization", `Bearer ${mgmtToken}`),
      ]);
      expect(rejectRes1.status).toBe(200);
      expect(regenRes1.status).toBe(200);
      const final1 = await prisma.complaint.findUnique({ where: { id: c1.id } });
      expect(final1.status).toBe("REJECTED");
      expect(final1.trackingTokenExpiresAt).toBeInstanceOf(Date);

      // 2. Revocation racing with rejection
      const c2 = await submitComplaintFixture();
      const [rejectRes2, revokeRes2] = await Promise.all([
        request(app)
          .post(`/api/v1/staff/complaints/${c2.id}/reject`)
          .set("Authorization", `Bearer ${mgmtToken}`)
          .send({ reason: "Duplicate submission." }),
        request(app)
          .post(`/api/v1/staff/complaints/${c2.id}/tracking-token/revoke`)
          .set("Authorization", `Bearer ${mgmtToken}`),
      ]);
      expect(rejectRes2.status).toBe(200);
      expect(revokeRes2.status).toBe(200);
      const final2 = await prisma.complaint.findUnique({ where: { id: c2.id } });
      expect(final2.status).toBe("REJECTED");
      expect(final2.trackingTokenRevokedAt).toBeInstanceOf(Date);

      // 3. Concurrent revoke + regenerate serialize cleanly without deadlock
      const c3 = await submitComplaintFixture();
      const [rev3, reg3] = await Promise.all([
        request(app)
          .post(`/api/v1/staff/complaints/${c3.id}/tracking-token/revoke`)
          .set("Authorization", `Bearer ${mgmtToken}`),
        request(app)
          .post(`/api/v1/staff/complaints/${c3.id}/tracking-token/regenerate`)
          .set("Authorization", `Bearer ${mgmtToken}`),
      ]);
      expect(rev3.status).toBe(200);
      expect(reg3.status).toBe(200);

      // 4. Missing complaint returns 404 inside locked transaction
      const missingId = crypto.randomUUID();
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/complaints/${missingId}/tracking-token/revoke`)
            .set("Authorization", `Bearer ${mgmtToken}`)
        ).status
      ).toBe(404);
      expect(
        (
          await request(app)
            .post(`/api/v1/staff/complaints/${missingId}/tracking-token/regenerate`)
            .set("Authorization", `Bearer ${mgmtToken}`)
        ).status
      ).toBe(404);

      // 5. Audit failure rolls back BOTH token mutation and trackingUrl scrubbing atomically
      const cRollback = await submitComplaintFixture();
      const origNotif = await prisma.notification.findFirst({
        where: { complaintId: cRollback.id, type: "GUEST_CONFIRMATION" },
      });
      const origHash = cRollback.trackingTokenHash;
      const origUrl = origNotif.payload?.trackingUrl;
      expect(origUrl).toBeTruthy();

      await expect(
        revokeComplaintTrackingToken(mgmt, cRollback.id, {
          auditRecorder: async () => {
            throw new Error("Simulated revoke audit failure");
          },
        })
      ).rejects.toThrow("Simulated revoke audit failure");

      const afterRevokeRb = await prisma.complaint.findUnique({ where: { id: cRollback.id } });
      const notifAfterRevokeRb = await prisma.notification.findUnique({ where: { id: origNotif.id } });
      expect(afterRevokeRb.trackingTokenRevokedAt).toBeNull();
      expect(notifAfterRevokeRb.payload.trackingUrl).toBe(origUrl);

      await expect(
        regenerateComplaintTrackingToken(mgmt, cRollback.id, {
          auditRecorder: async () => {
            throw new Error("Simulated regen audit failure");
          },
        })
      ).rejects.toThrow("Simulated regen audit failure");

      const afterRegenRb = await prisma.complaint.findUnique({ where: { id: cRollback.id } });
      const notifAfterRegenRb = await prisma.notification.findUnique({ where: { id: origNotif.id } });
      expect(afterRegenRb.trackingTokenHash).toBe(origHash);
      expect(notifAfterRegenRb.payload.trackingUrl).toBe(origUrl);
    });
  });

  describe("Part B — Notification Worker Graceful Shutdown (L-4)", () => {
    it("awaits an in-flight worker cycle before disconnecting Prisma, blocks new cycles after shutdown, and handles repeated shutdown idempotently", async () => {
      const events = [];
      let releaseCycle;
      const cycleGate = new Promise((resolve) => {
        releaseCycle = resolve;
      });

      // Start an in-flight worker cycle deterministically paused on cycleGate
      const runCycle = vi.fn(async () => {
        events.push("cycle_started");
        await cycleGate;
        events.push("cycle_finished");
      });

      const cyclePromise = triggerWorkerCycle({ runCycle });
      expect(runCycle).toHaveBeenCalledTimes(1);

      const httpServer = {
        close: vi.fn((cb) => {
          events.push("http_closed");
          cb();
        }),
      };
      const disconnectDb = vi.fn(async () => {
        events.push("db_disconnected");
      });
      const exit = vi.fn((code) => {
        events.push(`exit_${code}`);
      });

      const shutdown = createGracefulShutdown({
        httpServer,
        stopWorker: () => stopNotificationWorker({ timeoutMs: 5000 }),
        disconnectDb,
        exit,
      });

      // Initiate shutdown twice concurrently (must be idempotent)
      const s1 = shutdown("SIGTERM");
      const s2 = shutdown("SIGINT");

      // Yield microtasks so httpServer.close runs and shutdown is awaiting the in-flight cycle
      await Promise.resolve();
      await Promise.resolve();

      // New triggerWorkerCycle after shutdown begins must NOT start a new cycle
      triggerWorkerCycle({ runCycle });
      expect(runCycle).toHaveBeenCalledTimes(1);
      // Prisma must NOT have disconnected yet while cycle is still running
      expect(disconnectDb).not.toHaveBeenCalled();

      // Release the in-flight worker cycle and await shutdown completion
      releaseCycle();
      await Promise.all([cyclePromise, s1, s2]);

      expect(httpServer.close).toHaveBeenCalledTimes(1);
      expect(disconnectDb).toHaveBeenCalledTimes(1);
      expect(exit).toHaveBeenCalledTimes(1);
      expect(events).toEqual([
        "cycle_started",
        "http_closed",
        "cycle_finished",
        "db_disconnected",
        "exit_0",
      ]);
    });

    it("still disconnects Prisma when a running worker cycle fails and reports timedOut accurately without hanging", async () => {
      // 1. Failing worker cycle does NOT prevent Prisma disconnect
      let rejectCycle;
      const failingGate = new Promise((_resolve, reject) => {
        rejectCycle = reject;
      });
      triggerWorkerCycle({ runCycle: () => failingGate });

      const disconnectDb = vi.fn(async () => {});
      const exit = vi.fn();
      const shutdown = createGracefulShutdown({
        httpServer: { close: (cb) => cb() },
        stopWorker: () => stopNotificationWorker({ timeoutMs: 5000 }),
        disconnectDb,
        exit,
      });

      const shutdownPromise = shutdown("SIGTERM");
      rejectCycle(new Error("Simulated worker crash during shutdown"));
      await shutdownPromise;

      expect(disconnectDb).toHaveBeenCalledTimes(1);
      expect(exit).toHaveBeenCalledWith(0);

      // 2. Stuck cycle hits bounded timeout and reports { drained: false, timedOut: true } honestly
      resetNotificationWorkerState();
      let unblockStuck;
      const stuckPromise = new Promise((resolve) => {
        unblockStuck = resolve;
      });
      triggerWorkerCycle({ runCycle: () => stuckPromise });

      const timeoutOutcome = await stopNotificationWorker({ timeoutMs: 30 });
      expect(timeoutOutcome).toEqual({ drained: false, timedOut: true });

      // Clean up hanging promise so test exits cleanly
      unblockStuck();
      await stuckPromise;
    });
  });
});
