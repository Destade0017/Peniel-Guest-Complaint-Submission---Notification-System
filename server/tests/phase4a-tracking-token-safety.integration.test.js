import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import request from "supertest";
import { describe, it, expect, beforeEach, afterAll, vi } from "vitest";
import app from "../src/app.js";
import prisma from "../src/db/prisma.js";
import { seedDepartments } from "../prisma/seed-departments.js";
import { seedStaffAccounts } from "../prisma/seed-staff.js";
import { cleanTestDatabase } from "./helpers/test-db-cleanup.js";
import {
  TERMINAL_TRACKING_TOKEN_TTL_DAYS,
  computeTerminalTokenExpiry,
  generateTrackingToken,
} from "../src/utils/tracking-token.js";
import { redactTrackingPath } from "../src/middlewares/requestId.js";
import { logger } from "../src/utils/logger.js";
import {
  regenerateComplaintTrackingToken,
  revokeComplaintTrackingToken,
} from "../src/services/staff-complaint.service.js";

const DAY_MS = 24 * 60 * 60 * 1000;

async function loginAs(email, password) {
  const res = await request(app).post("/api/v1/auth/login").send({ email, password });
  expect(res.status).toBe(200);
  return res.body.data.token;
}

async function seedActors() {
  await seedDepartments({
    extraLegacyKeys: ["MAINTENANCE", "RESERVATIONS", "FINANCE", "FACILITIES"],
  });
  await seedStaffAccounts({ password: "TestPassword123!" });
  const frontDesk = await prisma.staffAccount.create({
    data: {
      email: "frontdesk@peniel.example",
      passwordHash: await bcrypt.hash("TestPassword123!", 10),
      role: "FRONT_DESK",
      departmentKey: null,
      displayName: "Front Desk",
      isActive: true,
    },
  });
  await prisma.staffAccount.create({
    data: {
      email: "facility@peniel.example",
      passwordHash: await bcrypt.hash("TestPassword123!", 10),
      role: "DEPARTMENT",
      departmentKey: "FACILITY",
      displayName: "Facility Department",
      isActive: true,
    },
  });

  const mgmtToken = await loginAs("management@peniel.example", "TestPassword123!");
  const frontDeskToken = await loginAs("frontdesk@peniel.example", "TestPassword123!");
  const deptToken = await loginAs("facility@peniel.example", "TestPassword123!");

  return { mgmtToken, frontDeskToken, deptToken, frontDesk };
}

async function submitComplaint(assignedDepartmentKey = null) {
  const res = await request(app).post("/api/v1/complaints").send({
    guestName: "Adaeze Nwosu",
    roomNumber: "B-12",
    block: "ELIM",
    phone: "+2348012345678",
    email: "adaeze@example.com",
    category: "MAINTENANCE_FACILITIES",
    subject: "Air conditioner noise",
    description: "The AC unit makes a loud rattling sound at night.",
  });
  expect(res.status).toBe(201);
  if (assignedDepartmentKey) {
    await prisma.complaint.update({
      where: { reference: res.body.data.reference },
      data: { departmentKey: assignedDepartmentKey },
    });
  }
  const complaint = await prisma.complaint.findUnique({
    where: { reference: res.body.data.reference },
  });
  return {
    complaint,
    reference: res.body.data.reference,
    trackingToken: res.body.data.trackingToken,
  };
}

describe("Phase 4A — Tracking Token Safety, Revocation, Regeneration & Log Redaction", () => {
  beforeEach(async () => {
    await cleanTestDatabase(prisma);
  });

  afterAll(async () => {
    await cleanTestDatabase(prisma);
    await prisma.$disconnect();
  });

  it("persists NULL trackingTokenExpiresAt for new active complaints and allows active complaints with NULL or past legacy 90-day timestamps", async () => {
    await seedActors();
    const { complaint, trackingToken } = await submitComplaint();

    // New active complaint has NULL expiry
    expect(complaint.trackingTokenExpiresAt).toBeNull();

    // Active complaint with NULL expiry is accessible (verifies JS `null <= new Date()` bug is fixed)
    const activeNullRes = await request(app).get(`/api/v1/tracking/token/${trackingToken}`);
    expect(activeNullRes.status).toBe(200);
    expect(activeNullRes.body.data.reference).toBe(complaint.reference);

    // Active complaint with an expired legacy 90-day timestamp remains accessible
    await prisma.complaint.update({
      where: { id: complaint.id },
      data: { trackingTokenExpiresAt: new Date(Date.now() - 5 * DAY_MS) },
    });

    const activeLegacyExpiredRes = await request(app).get(
      `/api/v1/tracking/token/${trackingToken}`
    );
    expect(activeLegacyExpiredRes.status).toBe(200);
    expect(activeLegacyExpiredRes.body.data.reference).toBe(complaint.reference);
  });

  it("sets 30-day expiry on CLOSED, enforces expiry for CLOSED and REJECTED fixtures, and prevents repeated CLOSED transitions from extending expiry", async () => {
    const { mgmtToken, deptToken } = await seedActors();
    const { complaint, trackingToken } = await submitComplaint();

    // Move SUBMITTED -> ASSIGNED -> IN_PROGRESS -> RESOLUTION_SUBMITTED -> CLOSED via v2 endpoints
    expect(
      (
        await request(app)
          .post(`/api/v1/staff/complaints/${complaint.id}/assign`)
          .set("Authorization", `Bearer ${mgmtToken}`)
          .send({ departmentKey: "FACILITY" })
      ).status
    ).toBe(200);

    expect(
      (
        await request(app)
          .post(`/api/v1/staff/complaints/${complaint.id}/start-work`)
          .set("Authorization", `Bearer ${deptToken}`)
      ).status
    ).toBe(200);

    expect(
      (
        await request(app)
          .post(`/api/v1/staff/complaints/${complaint.id}/resolutions`)
          .set("Authorization", `Bearer ${deptToken}`)
          .send({ summary: "Replaced AC fan bearing." })
      ).status
    ).toBe(201);

    const closeRes = await request(app)
      .post(`/api/v1/staff/complaints/${complaint.id}/resolutions/approve`)
      .set("Authorization", `Bearer ${mgmtToken}`)
      .send({});
    expect(closeRes.status).toBe(200);

    const closedComplaint = await prisma.complaint.findUnique({ where: { id: complaint.id } });
    expect(closedComplaint.closedAt).toBeTruthy();
    expect(closedComplaint.trackingTokenExpiresAt).toBeTruthy();

    const expectedExpiry = computeTerminalTokenExpiry(closedComplaint.closedAt);
    expect(closedComplaint.trackingTokenExpiresAt.getTime()).toBe(expectedExpiry.getTime());

    // Repeated CLOSED transition is rejected and does NOT extend expiry
    const repeatClose = await request(app)
      .post(`/api/v1/staff/complaints/${complaint.id}/resolutions/approve`)
      .set("Authorization", `Bearer ${mgmtToken}`)
      .send({});
    expect(repeatClose.status).toBe(409);

    const afterRepeat = await prisma.complaint.findUnique({ where: { id: complaint.id } });
    expect(afterRepeat.trackingTokenExpiresAt.getTime()).toBe(expectedExpiry.getTime());

    // Accessible before 30-day expiry
    const beforeExpiry = await request(app).get(`/api/v1/tracking/token/${trackingToken}`);
    expect(beforeExpiry.status).toBe(200);

    // Rejected after 30-day expiry
    await prisma.complaint.update({
      where: { id: complaint.id },
      data: { trackingTokenExpiresAt: new Date(Date.now() - 1000) },
    });
    const afterExpiry = await request(app).get(`/api/v1/tracking/token/${trackingToken}`);
    expect(afterExpiry.status).toBe(404);

    // REJECTED fixture: accessible before 30-day expiry, rejected after
    const { token: rejToken, tokenHash: rejHash, expiresAt: rejExpires } = generateTrackingToken({
      terminal: true,
    });
    const rejectedComplaint = await prisma.complaint.create({
      data: {
        reference: `PEN-20261215-${crypto.randomBytes(3).toString("hex").toUpperCase()}`,
        trackingTokenHash: rejHash,
        trackingTokenExpiresAt: rejExpires,
        guestName: "Guest Two",
        roomNumber: "C-04",
        block: "BETHANY",
        phone: "+2348011112222",
        email: "guest2@example.com",
        category: "MAINTENANCE_ELECTRICAL",
        departmentKey: null,
        subject: "Duplicate report",
        description: "Duplicate complaint description.",
        status: "REJECTED",
        rejectionReason: "Internal duplicate reason — never exposed to guest",
        rejectedAt: new Date(),
      },
    });

    const rejValid = await request(app).get(`/api/v1/tracking/token/${rejToken}`);
    expect(rejValid.status).toBe(200);
    expect(rejValid.body.data.status).toBe("REJECTED");
    expect(rejValid.body.data.rejectionReason).toBeUndefined();

    await prisma.complaint.update({
      where: { id: rejectedComplaint.id },
      data: { trackingTokenExpiresAt: new Date(Date.now() - 1000) },
    });
    const rejExpired = await request(app).get(`/api/v1/tracking/token/${rejToken}`);
    expect(rejExpired.status).toBe(404);
  });

  it("enforces MANAGEMENT-only permissions on revoke/regenerate, blocks FRONT_DESK and DEPARTMENT with 403 (no DB/audit side effects), keeps direct service calls protected, and records safe AuditEvents", async () => {
    const { mgmtToken, frontDeskToken, deptToken, frontDesk } = await seedActors();
    const { complaint, trackingToken } = await submitComplaint();

    // Add one INTERNAL and one GUEST_VISIBLE update to verify guest privacy remains intact
    await prisma.complaintUpdate.createMany({
      data: [
        {
          complaintId: complaint.id,
          authorRole: "MANAGEMENT",
          authorLabel: "Peniel Management",
          visibility: "INTERNAL",
          message: "Internal staff note",
        },
        {
          complaintId: complaint.id,
          authorRole: "MANAGEMENT",
          authorLabel: "Peniel Management",
          visibility: "GUEST_VISIBLE",
          message: "Public guest update",
        },
      ],
    });

    // DEPARTMENT receives 403 on revoke and regenerate
    const deptRevoke = await request(app)
      .post(`/api/v1/staff/complaints/${complaint.id}/tracking-token/revoke`)
      .set("Authorization", `Bearer ${deptToken}`);
    expect(deptRevoke.status).toBe(403);

    const deptRegen = await request(app)
      .post(`/api/v1/staff/complaints/${complaint.id}/tracking-token/regenerate`)
      .set("Authorization", `Bearer ${deptToken}`);
    expect(deptRegen.status).toBe(403);

    // FRONT_DESK remains blocked (403) on existing staff complaint mutation routes
    const fdStatus = await request(app)
      .patch(`/api/v1/staff/complaints/${complaint.id}/status`)
      .set("Authorization", `Bearer ${frontDeskToken}`)
      .send({ status: "IN_PROGRESS" });
    expect(fdStatus.status).toBe(403);

    // FRONT_DESK receives 403 on revoke and regenerate (HTTP route level) with zero DB or audit side effects
    const fdRevoke = await request(app)
      .post(`/api/v1/staff/complaints/${complaint.id}/tracking-token/revoke`)
      .set("Authorization", `Bearer ${frontDeskToken}`)
      .set("X-Request-Id", "req-fd-revoke-denied");
    expect(fdRevoke.status).toBe(403);

    const fdRegen = await request(app)
      .post(`/api/v1/staff/complaints/${complaint.id}/tracking-token/regenerate`)
      .set("Authorization", `Bearer ${frontDeskToken}`)
      .set("X-Request-Id", "req-fd-regen-denied");
    expect(fdRegen.status).toBe(403);

    // Defense-in-depth: direct service calls from FRONT_DESK also reject with 403
    await expect(revokeComplaintTrackingToken(frontDesk, complaint.id)).rejects.toMatchObject({
      statusCode: 403,
    });
    await expect(regenerateComplaintTrackingToken(frontDesk, complaint.id)).rejects.toMatchObject({
      statusCode: 403,
    });

    // Confirm zero token mutations and zero TRACKING_TOKEN_* audit events from denied requests
    const afterDenied = await prisma.complaint.findUnique({ where: { id: complaint.id } });
    expect(afterDenied.trackingTokenHash).toBe(complaint.trackingTokenHash);
    expect(afterDenied.trackingTokenRevokedAt).toBeNull();
    expect(afterDenied.trackingTokenExpiresAt).toEqual(complaint.trackingTokenExpiresAt);
    expect(
      await prisma.auditEvent.count({
        where: {
          entityId: complaint.id,
          action: { in: ["TRACKING_TOKEN_REVOKED", "TRACKING_TOKEN_REGENERATED"] },
        },
      })
    ).toBe(0);

    // MANAGEMENT revokes active complaint token -> immediate 404 on tracking
    const mgmtRevoke = await request(app)
      .post(`/api/v1/staff/complaints/${complaint.id}/tracking-token/revoke`)
      .set("Authorization", `Bearer ${mgmtToken}`)
      .set("X-Request-Id", "req-revoke-1");
    expect(mgmtRevoke.status).toBe(200);
    expect(mgmtRevoke.body.data.trackingTokenRevokedAt).toBeTruthy();

    const revokedTrack = await request(app).get(`/api/v1/tracking/token/${trackingToken}`);
    expect(revokedTrack.status).toBe(404);

    // MANAGEMENT regenerates active complaint token -> invalidates old, clears revocation, sets NULL expiry
    const mgmtRegen = await request(app)
      .post(`/api/v1/staff/complaints/${complaint.id}/tracking-token/regenerate`)
      .set("Authorization", `Bearer ${mgmtToken}`)
      .set("X-Request-Id", "req-regen-1");
    expect(mgmtRegen.status).toBe(200);
    expect(mgmtRegen.body.data.trackingTokenExpiresAt).toBeNull();
    const newActiveToken = mgmtRegen.body.data.trackingToken;
    expect(newActiveToken).toBeTruthy();
    expect(newActiveToken).not.toBe(trackingToken);

    // Old token still 404; new token works and exposes ONLY GUEST_VISIBLE update
    expect((await request(app).get(`/api/v1/tracking/token/${trackingToken}`)).status).toBe(404);
    const newActiveTrack = await request(app).get(`/api/v1/tracking/token/${newActiveToken}`);
    expect(newActiveTrack.status).toBe(200);
    expect(newActiveTrack.body.data.updates).toHaveLength(1);
    expect(newActiveTrack.body.data.updates[0].message).toBe("Public guest update");

    // Regenerate on CLOSED complaint sets ~30-day expiry (MANAGEMENT only; FRONT_DESK rejected with 403)
    await prisma.complaint.update({
      where: { id: complaint.id },
      data: { status: "CLOSED", closedAt: new Date() },
    });
    expect(
      (
        await request(app)
          .post(`/api/v1/staff/complaints/${complaint.id}/tracking-token/regenerate`)
          .set("Authorization", `Bearer ${frontDeskToken}`)
      ).status
    ).toBe(403);
    const beforeTerminalRegen = Date.now();
    const terminalRegen = await request(app)
      .post(`/api/v1/staff/complaints/${complaint.id}/tracking-token/regenerate`)
      .set("Authorization", `Bearer ${mgmtToken}`);
    expect(terminalRegen.status).toBe(200);
    const terminalExpiry = new Date(terminalRegen.body.data.trackingTokenExpiresAt).getTime();
    const expectedMin = beforeTerminalRegen + TERMINAL_TRACKING_TOKEN_TTL_DAYS * DAY_MS - 5000;
    const expectedMax = Date.now() + TERMINAL_TRACKING_TOKEN_TTL_DAYS * DAY_MS + 5000;
    expect(terminalExpiry).toBeGreaterThanOrEqual(expectedMin);
    expect(terminalExpiry).toBeLessThanOrEqual(expectedMax);

    // Revoke terminal token -> immediately blocked
    await request(app)
      .post(`/api/v1/staff/complaints/${complaint.id}/tracking-token/revoke`)
      .set("Authorization", `Bearer ${mgmtToken}`);
    const revokedTerminalTrack = await request(app).get(
      `/api/v1/tracking/token/${terminalRegen.body.data.trackingToken}`
    );
    expect(revokedTerminalTrack.status).toBe(404);

    // Regenerate on REJECTED complaint also sets ~30-day expiry
    await prisma.complaint.update({
      where: { id: complaint.id },
      data: { status: "REJECTED", rejectedAt: new Date(), rejectionReason: "Invalid" },
    });
    const rejRegen = await request(app)
      .post(`/api/v1/staff/complaints/${complaint.id}/tracking-token/regenerate`)
      .set("Authorization", `Bearer ${mgmtToken}`);
    expect(rejRegen.status).toBe(200);
    expect(rejRegen.body.data.trackingTokenExpiresAt).toBeTruthy();

    // Verify AuditEvents recorded with correct actions, requestIds, and ZERO raw tokens/hashes/URLs
    const audits = await prisma.auditEvent.findMany({
      where: { entityType: "COMPLAINT" },
      orderBy: { createdAt: "asc" },
    });
    expect(audits.map((a) => a.action)).toEqual([
      "COMPLAINT_SUBMITTED",
      "TRACKING_TOKEN_REVOKED",
      "TRACKING_TOKEN_REGENERATED",
      "TRACKING_TOKEN_REGENERATED",
      "TRACKING_TOKEN_REVOKED",
      "TRACKING_TOKEN_REGENERATED",
    ]);
    expect(audits[1].actorRole).toBe("MANAGEMENT");
    expect(audits[1].requestId).toBe("req-revoke-1");
    expect(audits[2].actorRole).toBe("MANAGEMENT");
    expect(audits[2].requestId).toBe("req-regen-1");

    const serializedAudits = JSON.stringify(audits);
    expect(serializedAudits).not.toContain(trackingToken);
    expect(serializedAudits).not.toContain(newActiveToken);
    expect(serializedAudits).not.toContain(terminalRegen.body.data.trackingToken);
    expect(serializedAudits).not.toContain(rejRegen.body.data.trackingToken);
  });

  it("redacts /api/v1/tracking/token/:token in HTTP request logs without altering query strings or unrelated paths", async () => {
    expect(redactTrackingPath("/api/v1/tracking/token/secretToken123")).toBe(
      "/api/v1/tracking/token/[REDACTED]"
    );
    expect(redactTrackingPath("/api/v1/tracking/token/secretToken123?source=email")).toBe(
      "/api/v1/tracking/token/[REDACTED]?source=email"
    );
    expect(redactTrackingPath("/api/v1/complaints/categories")).toBe(
      "/api/v1/complaints/categories"
    );

    const spy = vi.spyOn(logger, "info");
    try {
      const secretToken = "SuperSecretTrackingTokenValue999";
      await request(app).get(`/api/v1/tracking/token/${secretToken}?ref=1`);

      const httpLogCall = spy.mock.calls.find(([event]) => event === "http_request");
      expect(httpLogCall).toBeTruthy();
      expect(httpLogCall[1].path).toBe("/api/v1/tracking/token/[REDACTED]?ref=1");
      expect(JSON.stringify(httpLogCall[1])).not.toContain(secretToken);
    } finally {
      spy.mockRestore();
    }
  });
});
